import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { FormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { AuthSession } from '../../core/auth/auth-session';
import { Activity, Proof, Settings, SettingsApi, writePurpose } from '../../core/settings/settings-api';
import { SettingsStore } from '../../core/settings/settings-store';
import { AssetEditor, imageProblem } from './asset-editor';
import { ActivityPage, activityLabel, activityLabels, localInstant } from './activity-page';
import { InvoicePage } from './invoice-page';
import { amountWords, printableWidth, sampleInvoice } from './invoice-preview';
import { PaymentPage } from './payment-page';
import { plain } from './preferences';

const address = { line1: 'Example', city: 'City', country: 'IN', stateCode: '33', postalCode: '600001' } as const;
const data: Settings = {
  version: 4, registrationType: 'regular', gstinPresent: true, registrationLocked: false,
  profile: { legalName: 'Example', address }, outlet: { name: 'Main', version: 1, address },
  invoiceSeries: { prefix: 'INV', locked: false }, creditSeries: { prefix: 'CN', locked: false },
  currency: 'INR', timezone: 'Asia/Kolkata', financial: { defaultPriceTier: 'retail', dateFormat: 'DD/MM/YYYY', indianGrouping: true },
  hasLogo: false, hasSignature: false,
  invoice: { template: 'standard-a4', showLogo: false, showSignature: false, showContact: true, amountInWords: false },
  payment: { bankPresent: false, upiPresent: false, instructionsPresent: false, showBank: false, showUpi: false },
};
const session = { phase: 'authenticated', session: { userId: 'owner', tenantId: 'shop', familyId: 'test', onboardingStatus: 'complete' } };
const valid = (seconds = 60): Proof => ({ grant: 'a'.repeat(43), expiresAt: new Date(Date.now() + seconds * 1000).toISOString() });
const failure = (status: number) => new HttpErrorResponse({ status, error: { message: 'sensitive exception' } });
const png = () => new File([Uint8Array.from(atob(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
), c => c.charCodeAt(0))], 'test.png', { type: 'image/png' });

describe('Private images and invoice output', () => {
  it('accepts a small PNG and rejects wrong content or MIME', async () => {
    expect(await imageProblem(png(), 'logo')).toBe('');
    expect(await imageProblem(new Blob([png()], { type: 'image/svg+xml' }), 'logo')).toBeTruthy();
    expect(await imageProblem(new Blob([new Uint8Array(32)], { type: 'image/png' }), 'signature')).toBeTruthy();
  });
  it('enforces separate encoded limits and rejects oversized pixels before decoding', async () => {
    for (const kind of ['logo', 'signature'] as const) {
      const size = (kind === 'logo' ? 2 : 1) * 1048576;
      expect(await imageProblem(new Blob([new Uint8Array(size + 1)]), kind)).toContain('MiB');
      const bytes = await png().arrayBuffer();
      new DataView(bytes).setUint32(20, kind === 'logo' ? 2049 : 801);
      expect(await imageProblem(new Blob([bytes], { type: 'image/png' }), kind)).toContain('dimensions');
    }
  });
  it('selects signatureWrite only for protected media and signature visibility', () => {
    expect(writePurpose({ section: 'asset', purpose: 'logo', version: 2 })).toBeUndefined();
    expect(writePurpose({ section: 'asset', purpose: 'signature', file: png(), version: 2 })).toBe('signatureWrite');
    expect(writePurpose({ section: 'invoice', changes: { showSignature: false }, version: 2 })).toBe('signatureWrite');
    expect(writePurpose({ section: 'invoice', changes: { showLogo: true }, version: 2 })).toBeUndefined();
  });
  it('screens public content and preserves separate encrypted instructions', () => {
    const check = (value: string) => plain(240, 3, true)(new FormControl(value));
    for (const value of ['<script>', '{{value}}', 'https://example.test', '1 2-3456', 'a@b', 'x'.repeat(241), 'a\nb\nc\nd'])
      expect(check(value)).toBeTruthy();
    expect(check('x'.repeat(240))).toBeNull();
    expect(plain(500, 8)(new FormControl('1 2-3456'))).toBeNull();
  });
  it('keeps a single non-GST line separate from the two GST scenarios', () => {
    expect(sampleInvoice('none', false).taxes).toEqual([]);
    expect(sampleInvoice('intra', false).taxes.length).toBe(2);
    expect(sampleInvoice('inter', false).taxes[0][0]).toContain('IGST');
    expect(printableWidth).toEqual({ 'standard-a4': 186, 'thermal-80': 72, 'thermal-58': 48 });
  });
  it('preserves extreme fixed sample data and exact Indian rupee and paise words', () => {
    const sample = sampleInvoice('inter', true);
    expect(sample.lines.length).toBe(200);
    expect(sample.lines[0].label.length).toBe(200);
    expect(sample.total.replace('.', '').length).toBe(18);
    expect(amountWords('123456789')).toBe('Rupees twelve lakh thirty four thousand five hundred sixty seven and eighty nine paise only');
    expect(amountWords('999999999999999999')).toContain('ninety nine paise only');
    expect(() => amountWords('1e4')).toThrow();
  });
});

describe('Settings media transport', () => {
  let api: SettingsApi;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withXhr()), provideHttpClientTesting()] });
    api = TestBed.inject(SettingsApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('requires explicit protected reads and keeps proof off the image URL', async () => {
    expect(() => api.image('signature')).toThrow();
    expect(() => api.image('logo', valid().grant)).toThrow();
    const proof = valid();
    const result = api.image('signature', proof.grant);
    const request = http.expectOne('/api/v1/settings/assets/signature');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.headers.get('Settings-Grant') === proof.grant).toBeTrue();
    request.flush(png());
    await result;
  });
  it('uses one sanitized multipart file for uploads and replacements and no body for removal', async () => {
    for (const file of [png(), new File([png()], 'private.png', { type: 'image/png' }), undefined]) {
      const result = api.save({ section: 'asset', version: 9, purpose: 'logo', file }, 'reference');
      const request = http.expectOne('/api/v1/settings/assets/logo');
      const req = request.request;
      expect(req.method).toBe(file ? 'PUT' : 'DELETE');
      expect(req.headers.get('Settings-Version')).toBe('9');
      expect(req.headers.get('Idempotency-Key')).toBe('reference');
      if (file) {
        expect(req.body.getAll('file').length).toBe(1);
        expect(req.body.get('file').name).toBe('image.png');
      } else expect(req.body).toBeNull();
      request.flush({ version: 10, changed: true });
      await result;
    }
  });
});

describe('Business Preferences editors', () => {
  let api: jasmine.SpyObj<SettingsApi>;
  let store: SettingsStore;
  let open: jasmine.Spy;
  const state = signal(session);
  const revision = signal(0);
  beforeEach(() => {
    state.set(session);
    api = jasmine.createSpyObj<SettingsApi>('api', ['save', 'read', 'image', 'activity'], { viewRevision: revision });
    api.read.and.resolveTo(data);
    api.image.and.resolveTo(png());
    api.activity.and.resolveTo({ items: [], version: 4 });
    api.save.and.resolveTo({ version: 4, changed: true });
    open = jasmine.createSpy().and.callFake(() => ({ afterClosed: () => of(valid()), close: () => {} }));
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), SettingsStore, { provide: SettingsApi, useValue: api },
      { provide: AuthSession, useValue: { state, onboardingScope: () => 1 } },
      { provide: MatDialog, useValue: { open } },
    ] });
    store = TestBed.inject(SettingsStore);
  });
  async function render<T>(type: Type<T>) {
    const fixture = TestBed.createComponent(type);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  async function mark() {
    api.read.and.resolveTo({ ...data, hasSignature: true });
    const fixture = await render(InvoicePage);
    const editor: AssetEditor = fixture.debugElement.query(By.directive(AssetEditor)).componentInstance;
    return { fixture, editor };
  }
  it('keeps saved signatures hidden until verified and revokes the URL on session loss', async () => {
    const { fixture, editor } = await mark();
    const revoke = spyOn(URL, 'revokeObjectURL').and.callThrough();
    expect(api.image).not.toHaveBeenCalled();
    await editor.load();
    expect(open.calls.first().args[1].data.purpose).toBe('signatureRead');
    const url = editor.image();
    expect(url.startsWith('blob:')).toBeTrue();
    state.set({ ...session, phase: 'unauthenticated' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(revoke).toHaveBeenCalledWith(url);
    expect(editor.image()).toBe('');
  });
  it('refuses expired read grants and never fetches bytes', async () => {
    const { editor } = await mark();
    open.and.returnValue({ afterClosed: () => of(valid(-1)) });
    await editor.load();
    expect(api.image).not.toHaveBeenCalled();
    expect(editor.image()).toBe('');
  });
  it('clears the visible image at authorization expiry', async () => {
    const { editor } = await mark();
    const timer = spyOn(window, 'setTimeout').and.callThrough();
    await editor.load();
    const close = timer.calls.allArgs().find(([, delay]) => delay && delay <= 60000 && delay > 50000);
    expect(!!close).toBeTrue();
    (close![0] as () => void)();
    expect(editor.image()).toBe('');
  });
  it('discards an in-flight signature after verification in a second tab', async () => {
    const { fixture, editor } = await mark();
    let complete!: (image: Blob) => void;
    api.image.and.returnValue(new Promise(resolve => complete = resolve));
    const loading = editor.load();
    await Promise.resolve();
    revision.update(v => v + 1);
    fixture.detectChanges();
    complete(png());
    await loading;
    expect(editor.image()).toBe('');
  });
  it('releases a selected file on cancel and a new object URL on destroy', async () => {
    const { fixture, editor } = await mark();
    const revoke = spyOn(URL, 'revokeObjectURL').and.callThrough();
    for (let i = 0; i < 2; i++) {
      await editor.select({ files: [png()], value: '' } as unknown as HTMLInputElement);
      fixture.detectChanges();
      const url = editor.image();
      expect(url.startsWith('blob:')).toBeTrue();
      if (i) fixture.destroy();
      else { fixture.componentInstance.stage(); fixture.detectChanges(); }
      expect(revoke).toHaveBeenCalledWith(url);
    }
    expect(api.save).not.toHaveBeenCalled();
  });
  it('requires an active mark and excludes mandatory fields and disabled 58 mm', async () => {
    const page = (await render(InvoicePage)).componentInstance;
    expect(page.f.showSignature.disabled && page.f.showLogo.disabled).toBeTrue();
    expect(page.f.template.value).toBe('standard-a4');
    page.f.template.setValue('thermal-58' as 'thermal-80');
    expect(page.form.invalid).toBeTrue();
    page.f.template.setValue('thermal-80');
    await page.save();
    expect(api.save.calls.first().args[0]).toEqual({ section: 'invoice', version: 4, changes: { template: 'thermal-80' } });
  });
  it('limits public text and prevents invalid text entering the preview', async () => {
    const page = (await render(InvoicePage)).componentInstance;
    page.f.terms.setValue('x'.repeat(1500));
    expect(page.f.terms.valid).toBeTrue();
    page.f.terms.setValue('x'.repeat(1501));
    page.f.footer.setValue('<test>');
    expect(page.sample.terms).toBe('');
    expect(page.sample.footer).toBe('');
    await page.save();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('reconfirms signature visibility and keeps edits on version conflict', async () => {
    const page = (await mark()).fixture.componentInstance;
    api.save.and.rejectWith(failure(409));
    page.f.showSignature.setValue(true);
    await page.save();
    expect(open.calls.first().args[1].data.purpose).toBe('signatureWrite');
    expect(page.f.showSignature.value).toBeTrue();
    expect(store.phase()).toBe('conflict');
  });
  it('preserves legacy terms on omission and uses explicit null on clear', async () => {
    api.read.and.resolveTo({ ...data, invoice: { ...data.invoice, terms: 'Legacy', footer: 'Keep' } });
    const page = (await render(InvoicePage)).componentInstance;
    page.f.terms.setValue('  ');
    await page.save();
    expect(api.save.calls.first().args[0]).toEqual({ section: 'invoice', version: 4, changes: { terms: null } });
  });

  const account = '0'.repeat(8) + '1';
  const bank = { holder: 'Example', bankName: 'Sample', accountNumber: account, confirm: account, ifsc: 'TEST' + '0'.repeat(7) };
  function configured() {
    return { ...data.payment, bankPresent: true, bankHint: '****' + account.slice(-4), upiPresent: true, upiHint: '****@****' as const };
  }
  it('never prefills masked values and rejects masks, incomplete fields and invalid routing', async () => {
    api.read.and.resolveTo({ ...data, payment: configured() });
    const page = (await render(PaymentPage)).componentInstance;
    page.edit('replaceBank', configured());
    expect(page.f.accountNumber.value === '').toBeTrue();
    expect(page.form.invalid).toBeTrue();
    page.form.patchValue({ ...bank, accountNumber: configured().bankHint, ifsc: 'wrong' });
    expect(page.f.accountNumber.invalid && page.f.ifsc.invalid && page.f.confirm.invalid).toBeTrue();
    await page.save();
    expect(open).not.toHaveBeenCalled();
  });
  it('preserves leading zeroes, verifies payment, omits confirmation and clears after success', async () => {
    const fixture = await render(PaymentPage);
    const page = fixture.componentInstance;
    page.edit('replaceBank', data.payment);
    page.form.patchValue(bank);
    await page.save();
    fixture.detectChanges();
    const command = api.save.calls.first().args[0];
    expect(open.calls.first().args[1].data.purpose).toBe('payment');
    expect(command.section === 'payment' && command.changes.action === 'replaceBank' &&
      command.changes.bank.accountNumber === account && !('confirm' in command.changes.bank)).toBeTrue();
    expect(page.f.accountNumber.value === '' && page.f.confirm.value === '').toBeTrue();
  });
  it('rejects malformed or masked UPI and preserves handle case', async () => {
    const page = (await render(PaymentPage)).componentInstance;
    page.edit('replaceUpi', data.payment);
    for (const input of ['****@****', 'a@...', 'a@@b', '_@b', 'a@a_b', 'a'.repeat(127) + '@b']) {
      page.f.upiId.setValue(input);
      expect(page.form.invalid).toBeTrue();
    }
    const value = 'Synthetic_1' + '@' + 'Example';
    page.f.upiId.setValue(value);
    await page.save();
    const command = api.save.calls.first().args[0];
    expect(command.section === 'payment' && command.changes.action === 'replaceUpi' && command.changes.upiId === value).toBeTrue();
  });
  for (const action of ['removeBank', 'removeUpi', 'removeInstructions'] as const) {
    it('verifies one independent action ' + action, async () => {
      const page = (await render(PaymentPage)).componentInstance;
      page.edit(action, configured());
      await page.save();
      expect(api.save.calls.first().args[0]).toEqual({ section: 'payment', version: 4, changes: { action } });
    });
  }
  it('requires both visibility flags and refuses an unavailable method', async () => {
    api.read.and.resolveTo({ ...data, payment: { ...data.payment, upiPresent: true } });
    const page = (await render(PaymentPage)).componentInstance;
    page.edit('visibility', store.snapshot()!.payment);
    expect(page.f.showBank.disabled).toBeTrue();
    page.f.showUpi.setValue(true);
    await page.save();
    expect(api.save.calls.first().args[0]).toEqual({ section: 'payment', version: 4,
      changes: { action: 'visibility', showBank: false, showUpi: true } });
  });
  it('keeps full payment data outside shared intent even on uncertain response and retries with identical key', async () => {
    const page = (await render(PaymentPage)).componentInstance;
    page.edit('replaceBank', data.payment);
    page.form.patchValue(bank);
    api.save.and.rejectWith(failure(0));
    api.read.and.rejectWith(failure(429));
    await page.save();
    expect(store.phase()).toBe('unresolved');
    expect(store.retryCommand()).toBeUndefined();
    expect(JSON.stringify(store['intent']).includes(account)).toBeFalse();
    const key = api.save.calls.first().args[1];
    api.save.and.resolveTo({ version: 4, changed: true });
    api.read.and.resolveTo(data);
    await page.retry();
    expect(api.save.calls.count()).toBe(2);
    expect(api.save.calls.mostRecent().args[1] === key).toBeTrue();
  });
  it('preserves drafts on rejected discard and clears sensitive fields on session loss', async () => {
    const fixture = await render(PaymentPage);
    const page = fixture.componentInstance;
    page.edit('replaceBank', data.payment);
    page.form.patchValue(bank);
    open.and.returnValue({ afterClosed: () => of(false) });
    expect(await page.canLeave()).toBeFalse();
    expect(page.f.accountNumber.value === account).toBeTrue();
    state.set({ ...session, phase: 'unauthenticated' });
    fixture.detectChanges();
    expect(page.f.accountNumber.value === '').toBeTrue();
    expect(store.dirty()).toBeFalse();
  });

  const event: Activity = { actorId: 'a'.repeat(24), action: 'settings.invoice.update',
    occurredAt: '2026-12-20T20:07:03.000Z', version: 4, changedFields: ['template'] };
  it('labels all 24 actions and uses a safe fallback for unknown codes', () => {
    expect(Object.keys(activityLabels).length).toBe(24);
    expect(activityLabel('settings.payment.upi.remove')).toBe('UPI removed');
    expect(activityLabel('__proto__')).toBe('Business settings changed');
  });
  it('renders the India day and configured date layout', () => {
    expect(localInstant(event.occurredAt, true)).toBe('2026-12-21 · 01:37:03 IST');
    expect(localInstant(event.occurredAt, false)).toBe('21/12/2026 · 01:37:03 IST');
  });
  it('supports empty results, safe errors and first-page retry', async () => {
    const fixture = await render(ActivityPage);
    expect(fixture.nativeElement.textContent).toContain('No business changes');
    api.activity.and.rejectWith(failure(503));
    await fixture.componentInstance.load();
    expect(fixture.componentInstance.failure()).not.toContain('sensitive');
    api.activity.and.resolveTo({ version: 4, items: [event] });
    await fixture.componentInstance.load();
    expect(fixture.componentInstance.failure()).toBe('');
    expect(fixture.componentInstance.rows()).toEqual([event]);
  });
  it('preserves cursor ordering and resets on filter change', async () => {
    api.activity.and.resolveTo({ version: 4, items: [event], nextCursor: 'continuation' });
    const page = (await render(ActivityPage)).componentInstance;
    api.activity.and.resolveTo({ version: 4, items: [{ ...event, version: 3 }] });
    await page.load(page.cursor);
    expect(page.rows().map(x => x.version)).toEqual([4, 3]);
    expect(api.activity.calls.mostRecent().args[0]).toEqual({ limit: 25, cursor: 'continuation' });
    page.change('settings.invoice.update');
    expect(api.activity.calls.mostRecent().args[0]).toEqual({ limit: 25, action: event.action });
    await Promise.resolve();
    expect(page.rows().length).toBe(1);
  });
  it('restarts the current history filter when another tab advances the shared revision', async () => {
    const fixture = await render(ActivityPage);
    fixture.componentInstance.change(event.action);
    await fixture.whenStable();
    api.activity.and.resolveTo({ version: 5, items: [{ ...event, version: 5 }] });
    store.snapshot.set({ ...data, version: 5 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.rows().map(row => row.version)).toEqual([5]);
    expect(api.activity.calls.mostRecent().args[0]).toEqual({ limit: 25, action: event.action });
  });
  it('never renders raw documents, unexpected action text or arbitrary values', async () => {
    const raw = { ...event, action: 'unknown-private', payload: 'sensitive exception' };
    api.activity.and.resolveTo({ version: 4, items: [raw] });
    const fixture = await render(ActivityPage);
    const rendered = fixture.nativeElement.textContent;
    expect(rendered).not.toContain(raw.action);
    expect(rendered).not.toContain(raw.payload);
    expect(rendered).toContain(event.actorId);
  });
});
