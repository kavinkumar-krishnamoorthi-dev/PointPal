import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthApi } from '../../core/auth/auth-api';
import { AuthSession } from '../../core/auth/auth-session';
import { CookieCoordinator } from '../../core/auth/cookie-coordinator';
import { SetupStatus } from '../../core/auth/onboarding-contract';
import { OnboardingLanding } from './onboarding-landing';

describe('business onboarding coordination', () => {
  const setup: SetupStatus = { onboardingStatus: 'incomplete', version: 1, setup: {
    legalName: 'Synthetic business', owner: { name: 'Synthetic owner', email: 'synthetic@example.test' },
    outletName: 'Main Outlet', invoiceSeries: 'INV', creditSeries: 'CN', states: [{ code: '33', name: 'Tamil Nadu' }],
  } };
  const complete: SetupStatus = { onboardingStatus: 'complete', version: 2 };
  let api: jasmine.SpyObj<AuthApi>;
  let session: jasmine.SpyObj<AuthSession>;
  let notice: jasmine.Spy;
  let listener: (event: 'onboarding') => void;
  let navigate: jasmine.Spy;

  async function create() {
    const fixture = TestBed.createComponent(OnboardingLanding);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    api = jasmine.createSpyObj<AuthApi>('AuthApi', ['onboarding', 'completeOnboarding']);
    api.onboarding.and.resolveTo(setup);
    session = jasmine.createSpyObj<AuthSession>('AuthSession', ['onboardingScope', 'confirmsOnboarding', 'logout']);
    session.onboardingScope.and.returnValue(1);
    session.confirmsOnboarding.and.returnValue(true);
    notice = jasmine.createSpy('onboardingNotice');
    TestBed.configureTestingModule({ imports: [OnboardingLanding], providers: [
      provideRouter([]), { provide: AuthApi, useValue: api }, { provide: AuthSession, useValue: session },
      { provide: CookieCoordinator, useValue: { observe: (fn: typeof listener) => { listener = fn; return () => {}; }, onboardingNotice: notice } },
    ] });
    navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
  });

  function fill(wizard: OnboardingLanding) {
    wizard.form.controls.business.controls.address.patchValue({
      line1: 'Synthetic road', city: 'Synthetic city', stateCode: '33', postalCode: '600001',
    });
    wizard.form.controls.gst.controls.registrationType.setValue('unregistered');
    wizard.form.controls.outlet.patchValue({ sameAddress: true, defaultPriceTier: 'retail' });
  }

  it('prefills from status, blocks incomplete navigation and retains edits when going back', async () => {
    const wizard = await create();
    expect(wizard.form.controls.business.controls.legalName.value).toBe('Synthetic business');
    wizard.advance();
    expect(wizard.step()).toBe(0);
    fill(wizard);
    wizard.advance();
    expect(wizard.step()).toBe(1);
    wizard.go(0);
    expect(wizard.form.controls.business.controls.address.controls.postalCode.value).toBe('600001');
  });

  it('prevents duplicate submissions and applies only confirmed completion', async () => {
    const wizard = await create();
    fill(wizard);
    let resolve!: (status: SetupStatus) => void;
    api.completeOnboarding.and.returnValue(new Promise(done => { resolve = done; }));
    const first = wizard.submit();
    await wizard.submit();
    expect(api.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(api.completeOnboarding.calls.first().args[0].version).toBe(1);
    expect(notice).not.toHaveBeenCalled();
    resolve(complete);
    await first;
    expect(notice).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/dashboard', jasmine.objectContaining({ replaceUrl: true }));
  });

  it('retrieves the current version on conflict and requires explicit retry', async () => {
    const wizard = await create();
    fill(wizard);
    api.completeOnboarding.and.rejectWith(new HttpErrorResponse({ status: 409 }));
    api.onboarding.and.resolveTo({ ...setup, version: 2 });
    await wizard.submit();
    expect(api.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(wizard.review().version).toBe(2);
    expect(wizard.problem()).toContain('Review');
  });

  it('reconciles a lost result without replay and reads the server after a cross-tab hint', async () => {
    const wizard = await create();
    fill(wizard);
    listener('onboarding');
    await Promise.resolve();
    expect(api.onboarding).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    api.completeOnboarding.and.rejectWith(new HttpErrorResponse({ status: 0 }));
    api.onboarding.and.resolveTo(complete);
    await wizard.submit();
    expect(api.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalled();
  });

  it('ignores a completion response when the session changes', async () => {
    const wizard = await create();
    fill(wizard);
    let resolve!: (status: SetupStatus) => void;
    api.completeOnboarding.and.returnValue(new Promise(done => { resolve = done; }));
    const pending = wizard.submit();
    wizard.signOut();
    session.onboardingScope.and.returnValue(undefined);
    resolve(complete);
    await pending;
    expect(session.logout).toHaveBeenCalled();
    expect(wizard.form.controls.business.controls.legalName.value).toBe('');
    expect(notice).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
