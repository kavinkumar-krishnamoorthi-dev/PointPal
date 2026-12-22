import { signal } from '@angular/core';
import { provideHttpClient, withXhr, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthSession } from '../../core/auth/auth-session';
import { mutationProblem, Settings, SettingsApi, SettingsChange } from '../../core/settings/settings-api';
import { SettingsStore } from '../../core/settings/settings-store';
import { commandFor, populate, settingsForm } from './settings-form';
import { SettingsEditor } from './settings-editor';
import { settingsRoutes } from './settings.routes';

const address = { line1: 'Market', city: 'City', country: 'IN', stateCode: '33', postalCode: '600001' } as const;
const data: Settings = {
  version: 9, registrationType: 'regular', gstinPresent: true, registrationLocked: true,
  profile: { legalName: 'Synthetic', tradeName: 'Trade', address },
  outlet: { version: 3, name: 'Main', phone: '123456', address: { ...address, line1: 'Outlet', line2: 'Block' } },
  financial: { dateFormat: 'DD/MM/YYYY', defaultPriceTier: 'retail', indianGrouping: true },
  currency: 'INR', timezone: 'Asia/Kolkata', invoiceSeries: { prefix: 'INV', locked: false },
  creditSeries: { prefix: 'CN', locked: false }, hasLogo: false, hasSignature: false,
  invoice: { template: 'standard-a4', showLogo: true, showContact: true, showSignature: false, amountInWords: true },
  payment: { bankPresent: false, upiPresent: false, instructionsPresent: false, showBank: false, showUpi: false },
};
const edit: SettingsChange = { section: 'profile', version: 9, changes: { legalName: 'New' } };
const next = { ...data, version: 10, profile: { ...data.profile, legalName: 'New' } };
const loggedIn = { phase: 'authenticated', session: {
  userId: 'owner', tenantId: 'business', familyId: 'family', onboardingStatus: 'complete',
} };
const auth = { state: signal(loggedIn), onboardingScope: () => 1 };
const session = { provide: AuthSession, useValue: auth };
const failure = (status: number, field?: string) => new HttpErrorResponse({
  status, error: { message: 'private', fieldErrors: [{ field }] },
});

describe('Settings routes', () => {
  it('selects the approved default, supports compact navigation, preserves account and excludes unavailable links', async () => {
    const read = jasmine.createSpy().and.resolveTo(data);
    TestBed.configureTestingModule({ providers: [
      provideRouter([{ path: 'settings', children: settingsRoutes }]),
      { provide: AuthSession, useValue: { state: signal(loggedIn), onboardingScope: () => 1 } },
      { provide: SettingsApi, useValue: { read } },
    ] });
    const harness = await RouterTestingHarness.create('/settings');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/settings/business');
    const root = harness.routeNativeElement!;
    const toggle = root.querySelector('button.toggle')!;
    toggle.dispatchEvent(new MouseEvent('click'));
    harness.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('a[aria-current]')?.textContent).toContain('Business Profile');
    expect(root.querySelector('a[href="/settings/account"]')).toBeTruthy();
    expect(root.querySelectorAll('nav a').length).toBe(9);
    expect(root.querySelectorAll('.later[aria-disabled=true]').length).toBe(0);
    for (const path of ['tax', 'financial', 'numbering', 'templates', 'payment', 'history']) {
      expect(root.querySelector('a[href="/settings/' + path + '"]')).toBeTruthy();
    }
    await harness.navigateByUrl('/settings/outlet');
    harness.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('a[aria-current]')?.textContent).toContain('Outlet');
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('Settings transport and revisions', () => {
  let http: HttpTestingController;
  let store: SettingsStore;
  const url = '/api/v1/settings';
  beforeEach(() => {
    auth.state.set(loggedIn);
    TestBed.configureTestingModule({ providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), session, SettingsStore] });
    store = TestBed.inject(SettingsStore);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });
  afterEach(() => http.verify());

  it('deduplicates reads and rejects a late response after a scope switch', async () => {
    const pending = store.reload();
    await store.reload();
    auth.state.set({ ...loggedIn, session: { ...loggedIn.session, tenantId: 'other' } });
    http.expectOne(url).flush(data);
    await pending;
    expect(store.snapshot()).toBeUndefined();
  });

  it('supports safe read failure and retry', async () => {
    const failed = store.reload();
    http.expectOne(url).flush('private', { status: 503, statusText: 'Unavailable' });
    await failed;
    expect(store.message()).toContain('unavailable');
    expect(store.message()).not.toContain('private');
    const read = store.reload();
    http.expectOne(url).flush(data);
    await read;
    expect(store.snapshot()).toEqual(data);
    expect(store.message()).toBe('');
  });

  it('sends one keyed PATCH and reloads canonical values before clearing the draft', async () => {
    store.dirty.set(true);
    const result = store.save(edit);
    await store.save(edit);
    const patch = http.expectOne(url);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.headers.get('Idempotency-Key')).toMatch(/^[A-Za-z0-9_-]{22,64}$/);
    expect(patch.request.body).toEqual(edit);
    patch.flush({ changed: true, version: 10 });
    await Promise.resolve();
    expect(store.dirty()).toBeTrue();
    http.expectOne(url).flush(next);
    await result;
    expect(store.snapshot()?.version).toBe(10);
    expect(store.dirty()).toBeFalse();
  });

  it('retains the same key and command only for explicit unresolved retry', async () => {
    store.dirty.set(true);
    const result = store.save(edit);
    const patch = http.expectOne(url);
    const key = patch.request.headers.get('Idempotency-Key');
    patch.error(new ProgressEvent('error'));
    await Promise.resolve();
    const read = http.expectOne(url);
    expect(read.request.headers.get('Settings-Receipt-Key')).toBe(key);
    read.flush({}, { status: 429, statusText: 'Limited' });
    await result;
    expect(store.phase()).toBe('unresolved');
    await store.save(edit);
    const retry = store.retryIdentical();
    const again = http.expectOne(url);
    expect(again.request.headers.get('Idempotency-Key')).toBe(key);
    expect(again.request.body).toEqual(edit);
    again.flush({}, { status: 409, statusText: 'Conflict' });
    await retry;
    expect(store.phase()).toBe('conflict');
    expect(store.dirty()).toBeTrue();
  });
});

describe('Settings forms', () => {
  it('accepts only safe field paths in the current section', () => {
    expect(mutationProblem(failure(422, 'changes.address.line1'), 'profile').fields).toEqual(['line1']);
    expect(mutationProblem(failure(422, 'legalName'), 'outlet').fields).toEqual([]);
    expect(mutationProblem(failure(400, 'tenantId'), 'profile').fields).toEqual([]);
  });
  const profile = () => settingsForm(new FormBuilder(), false);
  it('enforces required and optional Unicode lengths after NFC, controls and PIN rules', () => {
    const form = profile();
    populate(form, data, false);
    const { legalName, tradeName, address: group } = form.controls;
    expect(form.valid).toBeTrue();
    legalName.setValue('   ');
    expect(legalName.invalid).toBeTrue();
    legalName.setValue('e\u0301'.repeat(200));
    expect(legalName.valid).toBeTrue();
    tradeName.setValue('😀'.repeat(201));
    expect(tradeName.invalid).toBeTrue();
    tradeName.setValue('A\nB');
    expect(tradeName.invalid).toBeTrue();
    tradeName.setValue('');
    expect(tradeName.valid).toBeTrue();
    for (const pin of ['000001', '10000', 'ABCDE1', '6000001']) {
      group.controls.postalCode.setValue(pin);
      expect(group.invalid).toBeTrue();
    }
    group.patchValue({ postalCode: '600001', city: ' ' });
    expect(group.invalid).toBeTrue();
  });
  it('rejects invalid contacts and credential-bearing or non-HTTPS sites', () => {
    const { website, email, phone } = profile().controls;
    for (const url of ['http://example.test', 'https://name@example.test', 'https:///', 'https://bad host']) {
      website.setValue(url);
      expect(website.invalid).toBeTrue();
    }
    website.setValue('https://example.test');
    expect(website.valid).toBeTrue();
    email.setValue('invalid');
    phone.setValue('123');
    expect(email.invalid && phone.invalid).toBeTrue();
  });
  it('builds allowlisted profile deltas and clears explicitly without overriding registration', () => {
    const form = profile();
    populate(form, data, false);
    form.patchValue({ legalName: ' Synthetic ', tradeName: '', email: 'Name@EXAMPLE.TEST' });
    expect(commandFor(form, data, false)).toEqual({ version: 9, section: 'profile', changes: { tradeName: null, email: 'Name@example.test' } });
    expect(form.controls.address.get('stateCode')).toBeNull();
  });
});

describe('Settings editor', () => {
  let api: jasmine.SpyObj<SettingsApi>;
  let answer: boolean;
  let path: string;
  beforeEach(() => {
    auth.state.set(loggedIn);
    answer = false;
    api = jasmine.createSpyObj('api', ['read', 'save']);
    api.read.and.resolveTo(data);
    TestBed.configureTestingModule({ providers: [
      session, SettingsStore, { provide: SettingsApi, useValue: api },
      { provide: ActivatedRoute, useFactory: () => ({ snapshot: { routeConfig: { path } } }) },
      { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(answer) }) } },
    ] });
  });
  async function render(route = 'business') {
    path = route;
    const fixture = TestBed.createComponent(SettingsEditor);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.componentInstance;
  }
  it('loads the profile and prevents normalized no-ops', async () => {
    const page = await render();
    expect(page.fields.legalName.value).toBe('Synthetic');
    page.fields.legalName.setValue(' Synthetic ');
    await page.save();
    expect(api.save).not.toHaveBeenCalled();
    expect(page.canLeave()).toBeTrue();
  });
  it('guards navigation, discards only after confirmation and never prevents mandatory logout', async () => {
    const page = await render();
    page.fields.legalName.setValue('Draft');
    expect(await page.canLeave()).toBeFalse();
    await page.cancel();
    expect(page.fields.legalName.value).toBe('Draft');
    answer = true;
    expect(await page.canLeave()).toBeTrue();
    await page.cancel();
    expect(page.fields.legalName.value).toBe('Synthetic');
    page.fields.legalName.setValue('New draft');
    auth.state.set({ ...loggedIn, phase: 'unauthenticated' });
    expect(page.canLeave()).toBeTrue();
    TestBed.tick();
    expect(page.store.snapshot()).toBeUndefined();
    expect(page.fields.legalName.value).toBe('');
  });
  it('maps field failures, keeps input and rejects stale edits until explicit reload', async () => {
    const page = await render();
    page.fields.legalName.setValue('New');
    api.save.and.rejectWith(failure(422, 'legalName'));
    await page.save();
    expect(page.fields.legalName.hasError('server')).toBeTrue();
    page.fields.legalName.setValue('Revised');
    api.save.and.rejectWith(failure(409));
    await page.save();
    expect(page.fields.legalName.value).toBe('Revised');
    expect(page.locked).toBeTrue();
    expect(api.save.calls.argsFor(0)[1]).not.toBe(api.save.calls.argsFor(1)[1]);
    answer = true;
    api.read.and.resolveTo(next);
    await page.reload();
    TestBed.tick();
    expect(page.fields.legalName.value).toBe('New');
  });
  it('copies only on confirmation, keeps contacts and submits separate outlet and Settings versions', async () => {
    const page = await render('outlet');
    await page.copy();
    expect(page.fields.address.controls.line1.value).toBe('Outlet');
    answer = true;
    await page.copy();
    expect(page.fields.phone.value).toBe('123456');
    expect(page.fields.address.controls.line2.value).toBe('');
    api.save.and.rejectWith(failure(409));
    await page.save();
    expect(api.save).toHaveBeenCalledWith({ section: 'outlet', version: 9, outletVersion: 3, changes: { address } }, jasmine.any(String));
    expect(page.store.phase()).toBe('conflict');
    expect(page.fields.address.controls.line1.value).toBe('Market');
  });
  it('validates, cancels and applies the canonical outlet after save', async () => {
    const page = await render('outlet');
    page.fields.name.setValue('X'.repeat(121));
    expect(page.form.invalid).toBeTrue();
    answer = true;
    await page.cancel();
    expect(page.fields.name.value).toBe('Main');
    page.fields.name.setValue(' New ');
    api.save.and.resolveTo({ version: 10, outletVersion: 4, changed: true });
    api.read.and.resolveTo({ ...next, outlet: { ...data.outlet, version: 4, name: 'New' } });
    await page.save();
    TestBed.tick();
    expect(page.fields.name.value).toBe('New');
    expect(page.store.snapshot()?.outlet.version).toBe(4);
    expect(page.form.pristine).toBeTrue();
    expect(page.canLeave()).toBeTrue();
  });
});
