import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { apiProblem, AuthApi } from './auth-api';
import { accessMetadata, OnboardingStatus, TokenResponse } from './auth-contract';
import { CookieCoordinator } from './cookie-coordinator';

type Session = NonNullable<ReturnType<typeof accessMetadata>>;
type AuthState =
  | { phase: 'initializing' | 'unauthenticated' }
  | { phase: 'unavailable'; reason: 'coordination' | 'network' | 'logout' }
  | { phase: 'authenticated'; session: Session };

@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly api = inject(AuthApi);
  private readonly cookies = inject(CookieCoordinator);
  private readonly internal = signal<AuthState>({ phase: 'initializing' });
  readonly state = this.internal.asReadonly();
  private access?: string;
  private epoch?: string;
  private generation = 0;
  private refreshing?: Promise<boolean>;

  constructor() {
    const cleanup = this.cookies.observe(event => {
      if (event === 'onboarding' || event === 'profile') return;
      if (event === 'reset') { void this.revalidateAfterReset(); return; }
      try {
        const marker = this.cookies.read();
        if (event === 'logout' || marker?.phase === 'signed-out') {
          this.clear({ phase: 'unauthenticated' });
        } else if (marker?.phase === 'logout-unconfirmed') {
          this.clear({ phase: 'unavailable', reason: 'logout' });
        } else if (marker?.phase === 'uncertain') {
          this.clear({ phase: 'unavailable', reason: 'network' });
        } else if (this.epoch && marker && this.epoch !== marker.epoch) {
          this.clear({ phase: 'unauthenticated' });
        }
      } catch { this.clear({ phase: 'unavailable', reason: 'coordination' }); }
    });
    inject(DestroyRef).onDestroy(cleanup);
  }

  token() { return this.access; }

  async ensure() {
    const state = this.state();
    if (state.phase === 'initializing' || (state.phase === 'authenticated' && state.session.expiresAt <= Date.now())) {
      await this.refresh();
    }
    return this.state();
  }

  refresh(previous?: string): Promise<boolean> {
    if (this.access && previous && this.access !== previous) return Promise.resolve(true);
    if (this.refreshing) return this.refreshing;
    if (this.state().phase === 'unauthenticated' || this.state().phase === 'unavailable') return Promise.resolve(false);

    const generation = this.generation;
    const operation = this.cookies.run(async () => {
      if (generation !== this.generation) return false;
      let before = this.cookies.read();
      if (before?.phase === 'pending') {
        // The lock can transfer before another document observes the final storage write.
        // Keep the lock and require the marker to settle before attempting any cookie rotation.
        await new Promise<void>(resolve => setTimeout(resolve, 200));
        if (generation !== this.generation) return false;
        before = this.cookies.read();
      }
      if (this.epoch && before?.epoch !== this.epoch) {
        this.clear({ phase: 'unauthenticated' });
        return false;
      }
      if (before?.phase === 'logout-unconfirmed') {
        this.clear({ phase: 'unavailable', reason: 'logout' });
        return false;
      }
      if (this.cookies.logoutFence() || before?.phase === 'signed-out') {
        this.clear({ phase: 'unauthenticated' });
        return false;
      }
      if (before?.phase === 'pending' || before?.phase === 'uncertain') {
        this.cookies.write({ epoch: before.epoch, phase: 'uncertain' });
        this.clear({ phase: 'unavailable', reason: 'network' });
        return false;
      }
      // The lock is held through the browser's cookie replacement. Read its current generation here.
      const epoch = before?.epoch ?? crypto.randomUUID();
      this.cookies.write({ epoch, phase: 'pending' });
      try {
        const response = await this.api.refresh();
        if (this.cookies.logoutFence()) {
          this.cookies.write({ epoch, phase: 'signed-out' });
          if (generation === this.generation) this.clear({ phase: 'unauthenticated' });
          return false;
        }
        if (!accessMetadata(response)) throw new Error('Invalid session response');
        this.cookies.write({ epoch, phase: 'active' });
        if (generation !== this.generation) return false;
        return this.install(response, epoch);
      } catch (error) {
        const rejected = apiProblem(error).status === 401;
        this.cookies.write({ epoch, phase: rejected ? 'signed-out' : 'uncertain' });
        if (generation === this.generation) this.clear(rejected ? { phase: 'unauthenticated' } : { phase: 'unavailable', reason: 'network' });
        return false;
      }
    }).catch(() => {
      if (generation === this.generation) this.clear({ phase: 'unavailable', reason: 'coordination' });
      return false;
    });
    this.refreshing = operation;
    void operation.finally(() => { if (this.refreshing === operation) this.refreshing = undefined; });
    return operation;
  }

  async login(email: string, password: string) {
    this.passwordChangeNotice.set(undefined);
    this.clear({ phase: 'unauthenticated' });
    const generation = this.generation;
    let entered = false;
    try {
      return await this.cookies.run(async () => {
        if (generation !== this.generation) return false;
        const before = this.cookies.read();
        const fence = this.cookies.logoutFence();
        const epoch = crypto.randomUUID();
        this.cookies.write({ epoch, phase: 'pending' });
        entered = true;
        try {
          const response = await this.api.login(email, password);
          if (!accessMetadata(response)) throw new Error('Invalid session response');
          if (!this.cookies.finishLogin(fence)) {
            this.cookies.write({ epoch, phase: 'signed-out' });
            return false;
          }
          this.cookies.write({ epoch, phase: 'active' });
          return generation === this.generation && this.install(response, epoch);
        } catch (error) {
          const status = apiProblem(error).status;
          const definitive = status >= 400 && status < 500;
          this.cookies.write(definitive
            ? (before?.phase === 'active' && !fence ? before : { epoch, phase: 'signed-out' })
            : { epoch, phase: 'uncertain' });
          if (!definitive && generation === this.generation) this.clear({ phase: 'unavailable', reason: 'network' });
          throw error;
        }
      });
    } catch (error) {
      if (!entered && generation === this.generation) this.clear({ phase: 'unavailable', reason: 'coordination' });
      throw error;
    }
  }

  async logout() {
    this.clear({ phase: 'unauthenticated' });
    const generation = this.generation;
    try {
      const intent = this.cookies.logoutIntent();
      return await this.cookies.run(async () => {
        if (this.cookies.logoutFence() !== intent) return false;
        const epoch = crypto.randomUUID();
        this.cookies.write({ epoch, phase: 'signed-out' });
        try { await this.api.logout(); }
        catch (error) {
          if (apiProblem(error).status !== 401) {
            this.cookies.write({ epoch, phase: 'logout-unconfirmed' });
            throw error;
          }
        }
        return true;
      });
    } catch {
      if (generation === this.generation) this.clear({ phase: 'unavailable', reason: 'logout' });
      return false;
    }
  }

  readonly passwordChangeNotice = signal<'changed' | 'uncertain' | undefined>(undefined);

  async changePassword(currentPassword: string, newPassword: string) {
    const scope = this.onboardingScope();
    if (!await this.ensure().then(state => state.phase === 'authenticated')) return;
    let entered = false;
    try {
      await this.cookies.run(async () => {
        if (!this.isCurrentScope(scope)) return;
        entered = true;
        try {
          await this.api.changePassword(currentPassword, newPassword);
          this.endAfterPasswordChange(scope, 'changed');
        } catch (error) {
          const { status } = apiProblem(error);
          if (status === 0 || status === 408 || status >= 500) this.endAfterPasswordChange(scope, 'uncertain');
          else throw error;
        }
      });
    } catch (error) {
      if (!entered && scope === this.onboardingScope()) this.clear({ phase: 'unavailable', reason: 'coordination' });
      else throw error;
    }
  }

  private endAfterPasswordChange(scope: number | undefined, result: 'changed' | 'uncertain') {
    if (scope !== this.onboardingScope()) return;
    this.passwordChangeNotice.set(result);
    this.clear({ phase: 'unauthenticated' });
    try {
      this.cookies.logoutIntent();
      this.cookies.write({ epoch: crypto.randomUUID(), phase: 'signed-out' });
    } catch { this.clear({ phase: 'unavailable', reason: 'coordination' }); }
  }

  isCurrentScope(scope: number | undefined) {
    if (scope === undefined || scope !== this.onboardingScope() || !this.access) return false;
    try {
      const marker = this.cookies.read();
      return !this.cookies.logoutFence() && !!marker && marker.epoch === this.epoch
        && (marker.phase === 'active' || marker.phase === 'pending');
    } catch { return false; }
  }

  onboardingScope() {
    return this.state().phase === 'authenticated' ? this.generation : undefined;
  }

  confirmsOnboarding(scope: number | undefined, status: OnboardingStatus) {
    if (!this.isCurrentScope(scope)) return false;
    this.setOnboarding(status, this.access);
    return true;
  }

  setOnboarding(status: OnboardingStatus, accessToken: string | undefined) {
    const state = this.state();
    if (state.phase === 'authenticated' && accessToken && this.access === accessToken && ['complete', 'incomplete'].includes(status)) {
      this.internal.set({ phase: 'authenticated', session: { ...state.session, onboardingStatus: status } });
    }
  }

  invalidate(accessToken: string) {
    if (this.access === accessToken) this.clear({ phase: 'unauthenticated' });
  }

  async passwordWasReset() {
    try { this.cookies.resetNotice(); } catch { /* An unsupported coordination context has no restorable session. */ }
    await this.revalidateAfterReset();
  }

  private async revalidateAfterReset() {
    if (this.refreshing) await this.refreshing;
    const access = this.access;
    const epoch = this.epoch;
    const state = this.state();
    if (!access || state.phase !== 'authenticated') return;
    try { await this.api.checkSession(access); }
    catch (error) {
      const current = this.state();
      if (apiProblem(error).status === 401 && this.epoch === epoch && current.phase === 'authenticated'
        && current.session.familyId === state.session.familyId) this.clear({ phase: 'unauthenticated' });
    }
  }

  private install(response: TokenResponse, epoch: string) {
    const session = accessMetadata(response);
    if (!session) return false;
    this.epoch = epoch;
    this.access = response.accessToken;
    this.internal.set({ phase: 'authenticated', session });
    return true;
  }

  private clear(state: AuthState) {
    this.generation++;
    this.epoch = undefined;
    this.access = undefined;
    this.internal.set(state);
  }
}
