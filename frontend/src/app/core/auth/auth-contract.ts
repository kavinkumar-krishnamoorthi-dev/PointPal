export const API_BASE = '/api/v1';
export const ONBOARDING_API = API_BASE + '/auth/onboarding';
export const AUTH_POSTS = ['signup', 'verify-email', 'resend-verification', 'login', 'refresh', 'logout', 'forgot-password', 'reset-password'] as const;
export type AuthPost = typeof AUTH_POSTS[number];
export type OnboardingStatus = 'incomplete' | 'complete';
export type TokenResponse = { accessToken: string; expiresIn: 600; onboardingStatus: OnboardingStatus };
export type SignupRequest = { businessName: string; ownerName: string; email: string; password: string; termsAccepted: true };

export const authPath = (operation: AuthPost) => API_BASE + '/auth/' + operation;
export const COOKIE_POSTS = new Set<string>([authPath('login'), authPath('refresh'), authPath('logout')]);
export const PUBLIC_POSTS = new Set<string>(AUTH_POSTS.map(authPath));

export const businessPaths = ['dashboard', 'customers', 'suppliers', 'products', 'sales', 'purchases', 'inventory', 'expenses', 'reports', 'settings'] as const;
export function safeReturn(path: string | null | undefined) {
  if (path && ['/settings/business', '/settings/profile', '/settings/outlet', '/settings/account',
    '/settings/account/security', '/settings/account/activity', '/settings/tax', '/settings/financial',
    '/settings/numbering', '/settings/templates', '/settings/payment', '/settings/history'].includes(path)) return path;
  return businessPaths.some(name => path === '/' + name) ? path! : '/dashboard';
}

export function passwordLength(value: string) {
  const length = Array.from(value).length;
  return length >= 12 && length <= 128;
}

export function isLocalApi(url: string) {
  return /^\/api\/v1\//.test(url) && !/[\\#]/.test(url) &&
    !url.split('?')[0].split('/').some(segment => segment === '..' || segment === '.' || /%/i.test(segment));
}

export type CapturedLink = { kind: 'verify' | 'reset'; token?: string };
export function captureAuthLink(location: Pick<Location, 'pathname' | 'search' | 'hash'>, history: Pick<History, 'replaceState' | 'state'>): CapturedLink | undefined {
  const kind = /^\/(auth\/)?verify-email\/?$/.test(location.pathname) ? 'verify'
    : /^\/(auth\/)?reset-password\/?$/.test(location.pathname) ? 'reset' : undefined;
  if (!kind || !location.hash) return undefined;
  const values = new URLSearchParams(location.hash.slice(1)).getAll('token');
  history.replaceState(history.state, '', location.pathname + location.search);
  return { kind, token: values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : undefined };
}

export function accessMetadata(response: TokenResponse) {
  try {
    if (response.expiresIn !== 600 || !['complete', 'incomplete'].includes(response.onboardingStatus)) return null;
    if (typeof response.accessToken !== 'string' || response.accessToken.length > 4096) return null;
    const segments = response.accessToken.split('.');
    if (segments.length !== 3) return null;
    const claim = JSON.parse(atob(segments[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (![claim.sub, claim.tenant, claim.session].every(id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))
      || !Number.isSafeInteger(claim.exp) || claim.exp * 1000 <= Date.now()) return null;
    return { userId: claim.sub as string, tenantId: claim.tenant as string, familyId: claim.session as string,
      expiresAt: claim.exp * 1000, onboardingStatus: response.onboardingStatus };
  } catch { return null; }
}
