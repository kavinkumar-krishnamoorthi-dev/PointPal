import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Completion, SetupStatus } from './onboarding-contract';
import { AuthPost, authPath, COOKIE_POSTS, ONBOARDING_API, OnboardingStatus, SignupRequest, TokenResponse } from './auth-contract';

export type Profile = { id: string; name: string; email: string; version: number; role: string;
  emailVerified: boolean; businessName: string; status: string; createdAt?: string };
export type ActivityPage = { items: { id: string; action: string; description: string; occurredAt: string }[]; nextCursor?: string };
export const CHANGE_PASSWORD_API = '/api/v1/auth/change-password';

type Ack = { message: string };
export type ApiProblem = { status: number; code?: string; reference?: string; fields: readonly string[] };

export function apiProblem(error: unknown): ApiProblem {
  if (!(error instanceof HttpErrorResponse)) return { status: 0, fields: [] };
  const body = error.error;
  const code = typeof body?.code === 'string' && /^[A-Z0-9_]{1,60}$/.test(body.code) ? body.code : undefined;
  const reference = [body?.correlationId, error.headers.get('X-Correlation-Id')]
    .find(value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value));
  const fields = Array.isArray(body?.fieldErrors) ? body.fieldErrors
    .map((item: { field?: unknown } | null) => item?.field)
    .filter((value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z]{1,40}$/.test(value)) : [];
  return { status: error.status, code, reference, fields };
}

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  signup(input: SignupRequest) { return this.post<Ack>('signup', input); }
  verify(token: string) { return this.post<Ack>('verify-email', { token }); }
  resend(email: string) { return this.post<Ack>('resend-verification', { email }); }
  forgot(email: string) { return this.post<Ack>('forgot-password', { email }); }
  reset(token: string, newPassword: string) { return this.post<Ack>('reset-password', { token, newPassword }); }
  login(email: string, password: string) { return this.post<TokenResponse>('login', { email, password }); }
  refresh() { return this.post<TokenResponse>('refresh', null); }
  logout() { return this.post<Ack>('logout', null); }

  profile() { return firstValueFrom(this.http.get<Profile>('/api/v1/auth/profile', { timeout: 12000 })); }

  updateProfile(name: string, version: number) {
    return firstValueFrom(this.http.patch<Profile>('/api/v1/auth/profile', { name, version }, { timeout: 12000 }));
  }

  changePassword(currentPassword: string, newPassword: string) {
    return firstValueFrom(this.http.post<Ack>(CHANGE_PASSWORD_API, { currentPassword, newPassword }, { timeout: 12000 }));
  }

  activity(cursor?: string) {
    return firstValueFrom(this.http.get<ActivityPage>('/api/v1/audit', { params: cursor ? { cursor } : {}, timeout: 12000 }));
  }

  onboarding() {
    return firstValueFrom(this.http.get<SetupStatus>(ONBOARDING_API, { timeout: 12000 }));
  }

  completeOnboarding(input: Completion) {
    return firstValueFrom(this.http.post<SetupStatus>(ONBOARDING_API + '/complete', input, { timeout: 12000 }));
  }

  checkSession(accessToken: string) {
    return firstValueFrom(this.http.get<{ onboardingStatus: OnboardingStatus; version: number }>(ONBOARDING_API, {
      headers: { Authorization: 'Bearer ' + accessToken }, context: new HttpContext().set(SKIP_SESSION_RETRY, true),
      credentials: 'omit', timeout: 12000,
    }));
  }

  private post<T>(operation: AuthPost, body: object | null) {
    const url = authPath(operation);
    return firstValueFrom(this.http.post<T>(url, body, {
      credentials: COOKIE_POSTS.has(url) ? 'same-origin' : 'omit', timeout: 12000,
    }));
  }
}
export const SKIP_SESSION_RETRY = new HttpContextToken(() => false);
