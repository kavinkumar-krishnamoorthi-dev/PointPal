import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { AuthApi, Profile } from './auth-api';
import { AuthSession } from './auth-session';
import { CookieCoordinator } from './cookie-coordinator';

@Injectable({ providedIn: 'root' })
export class AccountProfile {
  private readonly api = inject(AuthApi);
  private readonly session = inject(AuthSession);
  private readonly cookies = inject(CookieCoordinator);
  private readonly record = signal<{ scope: number; profile: Profile } | undefined>(undefined);
  readonly profile = computed(() => {
    const value = this.record();
    return value?.scope === this.session.onboardingScope() ? value?.profile : undefined;
  });
  private scope?: number;

  constructor() {
    inject(DestroyRef).onDestroy(this.cookies.observe(event => {
      if (event === 'profile') void this.load().catch(() => {});
    }));
    effect(() => {
      const scope = this.session.onboardingScope();
      if (this.scope === scope) return;
      this.scope = scope;
      if (this.record()?.scope !== scope) this.record.set(undefined);
      if (scope !== undefined) void this.load().catch(() => {});
    });
  }

  async load() {
    const scope = this.session.onboardingScope();
    const profile = await this.api.profile();
    this.apply(scope, profile);
    return this.session.isCurrentScope(scope) ? this.profile() : undefined;
  }

  async save(name: string, version: number) {
    const scope = this.session.onboardingScope();
    const profile = await this.api.updateProfile(name, version);
    if (!this.session.isCurrentScope(scope)) return undefined;
    this.apply(scope, profile);
    try { this.cookies.profileNotice(); } catch { /* Another tab can reload its profile on demand. */ }
    return this.profile();
  }

  private apply(scope: number | undefined, profile: Profile) {
    if (scope !== undefined && this.session.isCurrentScope(scope) && profile.version >= (this.profile()?.version ?? 0)) {
      this.record.set({ scope, profile });
    }
  }
}
