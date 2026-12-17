import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthApi } from '../../core/auth/auth-api';
import { INITIAL_AUTH_LINK } from '../../core/auth/auth-link';
import { AuthSession } from '../../core/auth/auth-session';
import { authenticatedRoute, completedOnboarding, guestRoute } from '../../core/auth/auth-guards';
import { AuthFormPage } from './auth-form';

describe('reactive forms and navigation policy', () => {
  const request = jasmine.createSpy('request').and.resolveTo({ message: 'generic' });
  const mode = { data: { mode: 'signup' }, queryParamMap: convertToParamMap({}) };
  const state = signal({ phase: 'unauthenticated' });
  beforeEach(() => {
    request.calls.reset();
    mode.data.mode = 'signup';
    state.set({ phase: 'unauthenticated' });
    TestBed.configureTestingModule({ imports: [AuthFormPage], providers: [
      provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: mode } },
      { provide: INITIAL_AUTH_LINK, useValue: {} },
      { provide: AuthApi, useValue: { signup: request, forgot: request } },
      { provide: AuthSession, useValue: { state, passwordChangeNotice: () => undefined, ensure: () => Promise.resolve(state()) } },
    ] });
  });
  afterEach(() => TestBed.resetTestingModule());

  it('validates signup requirements and sends the documented DTO without confirmation', async () => {
    const page = TestBed.createComponent(AuthFormPage).componentInstance;
    expect(page.form.invalid).toBe(true);
    page.form.patchValue({ businessName:' Synthetic ', ownerName:' Owner ', email:' unit@example.test ',
      password:'  synthetic password  ', confirmation:'mismatch', termsAccepted:false });
    expect(page.form.hasError('mismatch')).toBe(true);
    expect(page.form.controls.termsAccepted.invalid).toBe(true);
    page.form.patchValue({ confirmation:'  synthetic password  ', termsAccepted:true });
    expect(page.form.valid).toBe(true);
    const route = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    await page.submit();
    expect(request).toHaveBeenCalledWith({ businessName:'Synthetic', ownerName:'Owner', email:'unit@example.test',
      password:'  synthetic password  ', termsAccepted:true });
    expect(route).toHaveBeenCalledWith('/auth/check-email');
  });

  it('validates login email and bounds the password without trimming it', () => {
    mode.data.mode = 'login';
    const page = TestBed.createComponent(AuthFormPage).componentInstance;
    page.form.patchValue({ email:'not-an-email', password:'  value  ' });
    expect(page.form.invalid).toBe(true);
    page.form.patchValue({ email:'unit@example.test' });
    expect(page.form.valid).toBe(true);
    expect(page.form.value.password === '  value  ').toBe(true);
    page.form.patchValue({ password:'x'.repeat(129) });
    expect(page.form.invalid).toBe(true);
  });

  it('shows the same generic acknowledgement after forgot-password', async () => {
    mode.data.mode = 'forgot';
    const fixture = TestBed.createComponent(AuthFormPage);
    fixture.componentInstance.form.patchValue({ email:'unit@example.test' });
    await fixture.componentInstance.submit();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('If an eligible account exists');
  });

  it('routes unauthenticated users safely and keeps the business gate distinct', async () => {
    const router = TestBed.inject(Router);
    const route = { queryParamMap: convertToParamMap({ return:'//unsafe.test' }) } as Parameters<typeof guestRoute>[0];
    const nav = { url:'/sales' } as Parameters<typeof guestRoute>[1];
    const authorized = await TestBed.runInInjectionContext(() => authenticatedRoute(route, nav));
    expect(router.serializeUrl(authorized as ReturnType<Router['parseUrl']>)).toBe('/auth/login?return=%2Fsales');
    state.set({ phase:'authenticated', session:{ onboardingStatus:'incomplete' } } as { phase:string });
    const waiting = await TestBed.runInInjectionContext(() => completedOnboarding(route, nav));
    expect(router.serializeUrl(waiting as ReturnType<Router['parseUrl']>)).toBe('/onboarding');
    state.set({ phase:'authenticated', session:{ onboardingStatus:'complete' } } as { phase:string });
    expect(await TestBed.runInInjectionContext(() => completedOnboarding(route, nav))).toBe(true);
    const guest = await TestBed.runInInjectionContext(() => guestRoute(route, nav));
    expect(router.serializeUrl(guest as ReturnType<Router['parseUrl']>)).toBe('/dashboard');
  });
});
