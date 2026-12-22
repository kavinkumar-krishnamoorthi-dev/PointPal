import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi, apiProblem } from './auth-api';
import { accessMetadata, captureAuthLink, isLocalApi, passwordLength, safeReturn, TokenResponse } from './auth-contract';
import { CookieCoordinator, CookieMarker } from './cookie-coordinator';
import { AuthSession } from './auth-session';
import { authInterceptor } from './auth-interceptor';

const mock = (implementation?: (...args: any[]) => any) => {
  const spy = jasmine.createSpy('synthetic');
  return implementation ? spy.and.callFake(implementation) : spy;
};

const authResponse = (state: 'complete' | 'incomplete' = 'incomplete'): TokenResponse => ({
  accessToken: 'fixture.' + btoa(JSON.stringify({ sub: 'a'.repeat(24), tenant: 'b'.repeat(24), session: 'c'.repeat(24), exp: 2_000_000_000 })) + '.synthetic',
  expiresIn: 600,
  onboardingStatus: state,
});

function controlled<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('auth input and link helpers', () => {
  for (const pathname of ['/verify-email', '/auth/verify-email', '/reset-password', '/auth/reset-password']) it('captures and removes a fragment from ' + pathname, () => {
    const replaceState = mock();
    const token = 'a'.repeat(43);
    const link = captureAuthLink({ pathname, search: '', hash: '#token=' + token }, { replaceState, state: null });
    expect(link?.token === token).toBe(true);
    expect(replaceState).toHaveBeenCalledWith(null, '', pathname);
  });

  it('discards duplicate or invalid tokens and strips the fragment', () => {
    const replaceState = mock();
    expect(captureAuthLink({ pathname:'/reset-password', search:'', hash:'#token=a&token=b' }, { replaceState, state:null })?.token).toBeUndefined();
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it('uses an internal route allowlist and counts Unicode password characters', () => {
    expect(safeReturn('/inventory')).toBe('/inventory');
    expect(safeReturn('/settings/outlet')).toBe('/settings/outlet');
    expect(safeReturn('/settings/outlet?tenant=other')).toBe('/dashboard');
    for (const value of ['//other.test', 'https://other.test', '/dashboard?next=//other.test', '/%2f%2fother.test']) {
      expect(safeReturn(value)).toBe('/dashboard');
    }
    expect(passwordLength('🧪'.repeat(128))).toBe(true);
    expect(passwordLength('🧪'.repeat(129))).toBe(false);
  });

  it('restricts relative API destinations and validates response metadata shape', () => {
    expect(isLocalApi('/api/v1/auth/onboarding')).toBe(true);
    for (const value of ['https://other.test/api/v1/auth/onboarding', '//other.test/api/v1/x', '/api/v1/../external', '/api/v1/%2E%2E/external']) {
      expect(isLocalApi(value)).toBe(false);
    }
    expect(accessMetadata(authResponse())?.onboardingStatus).toBe('incomplete');
    expect(accessMetadata({ ...authResponse(), accessToken: 'invalid' })).toBeNull();
  });

  it('copies only safe error metadata and omits exception detail', () => {
    const error = new HttpErrorResponse({ status: 500, error: { message: 'private server error', code: 'INTERNAL_ERROR', extra: 'sensitive' } });
    const parsed = apiProblem(error);
    expect(parsed.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(parsed).includes('private')).toBe(false);
    expect(JSON.stringify(parsed).includes('sensitive')).toBe(false);
  });
});

describe('HTTP auth integration', () => {
  const session = { token: mock(() => 'synthetic'), state: mock(() => ({ phase:'authenticated', session:{ familyId:'synthetic-family' } })), refresh: mock(), setOnboarding: mock(), invalidate: mock() };
  const router = { navigateByUrl: mock().and.resolveTo(true) };
  let http: HttpTestingController;
  beforeEach(() => {
    for (const spy of [...Object.values(session), ...Object.values(router)]) spy.calls.reset();
    TestBed.configureTestingModule({ providers: [provideHttpClient(withXhr(), withInterceptors([authInterceptor])), provideHttpClientTesting(),
      { provide: AuthSession, useValue: session }, { provide: Router, useValue: router }] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); TestBed.resetTestingModule(); });

  it('sends exact signup, login and reset payloads and applies the cookie and CSRF boundary', async () => {
    const api = TestBed.inject(AuthApi);
    const signup = api.signup({ businessName:'Test', ownerName:'Owner', email:'unit@example.test', password:' synthetic ', termsAccepted:true });
    const posted = http.expectOne('/api/v1/auth/signup');
    expect(posted.request.body).toEqual({ businessName:'Test', ownerName:'Owner', email:'unit@example.test', password:' synthetic ', termsAccepted:true });
    expect(posted.request.credentials).toBe('omit');
    expect(posted.request.headers.has('X-PointPal-CSRF')).toBe(false);
    posted.flush({ message:'generic' });
    await signup;
    const login = api.login('unit@example.test', ' synthetic ');
    const signedIn = http.expectOne('/api/v1/auth/login');
    expect(signedIn.request.body.password === ' synthetic ').toBe(true);
    expect(signedIn.request.headers.get('X-PointPal-CSRF')).toBe('1');
    expect(signedIn.request.headers.has('Origin')).toBe(false);
    expect(signedIn.request.credentials).toBe('same-origin');
    signedIn.flush(authResponse());
    await login;
    const resetting = api.reset('synthetic', '  replacement  ');
    const reset = http.expectOne('/api/v1/auth/reset-password');
    expect(reset.request.credentials).toBe('omit');
    expect(reset.request.body.newPassword === '  replacement  ').toBe(true);
    reset.flush({ message:'done' });
    await resetting;
  });

  it('attaches Bearer only to the approved relative API destination', async () => {
    const client = TestBed.inject(HttpClient);
    const local = firstValueFrom(client.get('/api/v1/auth/onboarding'));
    const approved = http.expectOne('/api/v1/auth/onboarding');
    expect(approved.request.headers.has('Authorization')).toBe(true);
    approved.flush({ onboardingStatus:'incomplete', version:1 });
    await local;
    const thirdParty = firstValueFrom(client.get('https://other.test/api/v1/auth/onboarding'));
    const outside = http.expectOne('https://other.test/api/v1/auth/onboarding');
    expect(outside.request.headers.has('Authorization')).toBe(false);
    outside.flush({});
    await thirdParty;
  });

  it('does not refresh for onboarding-required or a rejected mutation', async () => {
    const client = TestBed.inject(HttpClient);
    const protectedRead = firstValueFrom(client.get('/api/v1/dashboard')).catch(error => error);
    http.expectOne('/api/v1/dashboard').flush({ code:'ONBOARDING_REQUIRED' }, { status:403, statusText:'Forbidden' });
    await protectedRead;
    expect(router.navigateByUrl).toHaveBeenCalledWith('/onboarding');
    const mutation = firstValueFrom(client.post('/api/v1/customers', {})).catch(error => error);
    http.expectOne('/api/v1/customers').flush({}, { status:401, statusText:'Unauthorized' });
    await mutation;
    expect(session.refresh).not.toHaveBeenCalled();
  });
});

describe('session state', () => {
  let marker: CookieMarker | null;
  let fence: string | null;
  let coordinator: { [key: string]: ReturnType<typeof mock> };
  let api: { [key: string]: ReturnType<typeof mock> };
  let changed: (event: 'marker' | 'logout' | 'reset') => void;
  beforeEach(() => {
    marker = null; fence = null;
    let tail: Promise<unknown> = Promise.resolve();
    coordinator = {
      run: mock((work: () => Promise<unknown>) => {
        const head = tail.then(work);
        tail = head.catch(() => undefined);
        return head;
      }),
      read: mock(() => marker), write: mock((value: CookieMarker) => { marker = value; }),
      observe: mock(listener => { changed = listener; return () => undefined; }),
      logoutFence: mock(() => fence), logoutIntent: mock(() => { fence = 'logout'; return fence; }),
      finishLogin: mock(before => { if (fence !== before) return false; fence = null; return true; }),
      resetNotice: mock(),
    };
    api = { login: mock(), logout: mock(), refresh: mock(), checkSession: mock() };
    TestBed.configureTestingModule({ providers: [{ provide: AuthApi, useValue: api }, { provide: CookieCoordinator, useValue: coordinator }] });
  });
  afterEach(() => TestBed.resetTestingModule());

  it('shares one refresh and keeps credentials out of the public state', async () => {
    api.refresh.and.resolveTo(authResponse());
    const service = TestBed.inject(AuthSession);
    const first = service.refresh();
    expect(service.refresh()).toBe(first);
    expect(await first).toBe(true);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(service.state().phase).toBe('authenticated');
    expect(JSON.stringify(service.state()).includes(authResponse().accessToken)).toBe(false);
  });

  it('does not retry a possibly consumed cookie after a lost response', async () => {
    api.refresh.and.rejectWith(new HttpErrorResponse({ status: 0 }));
    const service = TestBed.inject(AuthSession);
    await service.ensure();
    await service.ensure();
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(marker?.phase).toBe('uncertain');
    expect(service.state().phase).toBe('unavailable');
  });

  it('rejects a persistent pending marker from a closed tab without sending a refresh', async () => {
    marker = { epoch: 'fixture', phase: 'pending' };
    const state = await TestBed.inject(AuthSession).ensure();
    expect(api.refresh).not.toHaveBeenCalled();
    expect(state.phase).toBe('unavailable');
  });

  it('waits for a prior lock holder to publish its active marker before refreshing', async () => {
    marker = { epoch: 'fixture', phase: 'pending' };
    api.refresh.and.resolveTo(authResponse());
    const service = TestBed.inject(AuthSession);
    const restoration = service.refresh();
    await Promise.resolve();
    expect(api.refresh).not.toHaveBeenCalled();
    marker = { epoch: 'fixture', phase: 'active' };
    expect(await restoration).toBe(true);
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it('logout prevents a late refresh from installing access and then revokes under the lock', async () => {
    const entered = controlled<void>(), httpResponse = controlled<TokenResponse>();
    api.refresh.and.callFake(() => { entered.resolve(); return httpResponse.promise; });
    api.logout.and.resolveTo({ message:'done' });
    const service = TestBed.inject(AuthSession);
    const pending = service.refresh();
    await entered.promise;
    const signedOut = service.logout();
    httpResponse.resolve(authResponse());
    expect(await pending).toBe(false);
    expect(await signedOut).toBe(true);
    expect(service.token()).toBeUndefined();
    expect(service.state().phase).toBe('unauthenticated');
  });

  it('invalidates local memory on an external logout notification', async () => {
    api.login.and.resolveTo(authResponse());
    const service = TestBed.inject(AuthSession);
    expect(await service.login('unit@example.test', 'synthetic')).toBe(true);
    changed('logout');
    expect(service.token()).toBeUndefined();
    expect(service.state().phase).toBe('unauthenticated');
  });

  it('retains an unrelated session on reset and clears a session rejected by the backend', async () => {
    api.login.and.resolveTo(authResponse());
    api.checkSession.and.resolveTo({ onboardingStatus:'incomplete' });
    const service = TestBed.inject(AuthSession);
    await service.login('unit@example.test', 'synthetic');
    await service.passwordWasReset();
    expect(service.state().phase).toBe('authenticated');
    api.checkSession.and.rejectWith(new HttpErrorResponse({ status: 401 }));
    await service.passwordWasReset();
    expect(service.state().phase).toBe('unauthenticated');
  });

  it('fails closed when cross-tab coordination is unavailable', async () => {
    coordinator['run'].and.rejectWith(new Error('unsupported'));
    const service = TestBed.inject(AuthSession);
    await service.ensure();
    expect(api.refresh).not.toHaveBeenCalled();
    expect(service.state()).toEqual({ phase:'unavailable', reason:'coordination' });
  });
});
