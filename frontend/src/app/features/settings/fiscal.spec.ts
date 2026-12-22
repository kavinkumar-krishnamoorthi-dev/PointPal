import { signal, Type } from '@angular/core';
import { HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { AuthSession } from '../../core/auth/auth-session';
import { Proof, Series, Settings, SettingsApi, TaxRate } from '../../core/settings/settings-api';
import { SettingsStore } from '../../core/settings/settings-store';
import { PasswordDialog, VerificationResult, validProof } from './password-dialog';
import { FinancialPage } from './financial-page';
import { TaxPage } from './tax-page';
import { RateList } from './rate-list';
import { NumberingPage } from './numbering-page';
import { configured, sampleNumber, seriesForm } from './numbering';
import { indiaToday, percentage, prepareRate, rateChange, rateForm, registrationChange, registrationDraft,
  registrationForm, validDate } from './tax-form';

const address = { line1: 'Test', city: 'City', country: 'IN', stateCode: '33', postalCode: '600001' } as const;
const invoice: Series = { prefix: 'INV', year: 'YYZZ', separator: '-', padding: 6 };
const credit: Series = { prefix: 'CN', year: 'none', separator: '', padding: 4 };
const data: Settings = {
  version: 5, registrationType: 'regular', gstinPresent: true, registrationLocked: false,
  profile: { legalName: 'Synthetic', address }, outlet: { version: 2, name: 'Main', address },
  financial: { dateFormat: 'DD/MM/YYYY', defaultPriceTier: 'retail', indianGrouping: true },
  currency: 'INR', timezone: 'Asia/Kolkata', invoiceSeries: { ...invoice, locked: false },
  creditSeries: { ...credit, locked: false }, hasLogo: false, hasSignature: false,
  invoice: { template: 'standard-a4', showLogo: true, showContact: true, showSignature: false, amountInWords: true },
  payment: { bankPresent: false, upiPresent: false, instructionsPresent: false, showBank: false, showUpi: false },
};
const row: TaxRate = { id: '1'.repeat(24), version: 3, categoryId: '2'.repeat(24), categoryName: 'Test',
  status: 'scheduled', treatment: 'taxable', rate: '5.123456', effectiveFrom: '2090-01-01', sourceRef: 'Synthetic' };
const authenticated = { phase: 'authenticated', session: {
  userId: 'owner', tenantId: 'tenant', familyId: 'family', onboardingStatus: 'complete',
} };
const state = signal(authenticated);
const session = { provide: AuthSession, useValue: { state, onboardingScope: () => 1 } };
const error = (status: number, code?: string) => new HttpErrorResponse({ status, error: { code, message: 'internal' } });
const proof = (): Proof => ({ grant: 'a'.repeat(43), expiresAt: new Date(Date.now() + 300000).toISOString() });
const builder = new FormBuilder();

describe('Fiscal form rules', () => {
  it('preserves six fractional digits and canonicalizes decimal strings without rounding', () => {
    for (const [raw, expected] of [['0.000001','0.000001'], ['18.123456','18.123456'], ['100.000000','100'], ['12.300','12.3']]) {
      expect(percentage(raw, 'taxable')).toBe(expected);
    }
  });

  it('rejects exponent, signs, precision loss, leading zeros, invalid ranges and malformed rates', () => {
    for (const value of ['', '-1', '+1', '1e1', '0', '01', ' 1', '100.000001', '101', '.5', '1.', '1.1234567']) {
      expect(percentage(value, 'taxable')).toBeUndefined();
    }
  });

  it('keeps all three zero classifications distinct and rejects positive rates on each', () => {
    for (const treatment of ['exempt', 'nil', 'nonGST'] as const) {
      expect(percentage('0.00', treatment)).toBe('0');
      expect(percentage('1', treatment)).toBeUndefined();
    }
  });

  it('preserves India day boundaries and rejects invalid calendar days', () => {
    expect(indiaToday(new Date('2026-03-31T18:30:00Z'))).toBe('2026-04-01');
    expect(validDate('2024-02-29')).toBeTrue();
    expect(validDate('2025-02-29')).toBeFalse();
    expect(validDate('2026-04-31')).toBeFalse();
  });

  it('creates a named category with an exact percentage and no IDs', () => {
    const form = rateForm(builder);
    prepareRate(form, 'newRate');
    form.patchValue({ categoryName: ' Example ', treatment: 'taxable', rate: '1.200', effectiveFrom: '2090-01-01', sourceRef: ' Fixture ' });
    expect(rateChange(form, 'newRate', data)).toEqual({ section: 'newRate', version: 5, treatment: 'taxable',
      rate: '1.2', categoryName: 'Example', sourceRef: 'Fixture', effectiveFrom: '2090-01-01' });
    expect(rateChange(form, 'newRate', { ...data, registrationType: 'unregistered' })).toBeUndefined();
  });

  it('selects one predecessor for atomic succession and refuses closed intervals', () => {
    const form = rateForm(builder);
    prepareRate(form, 'successor', row);
    form.patchValue({ treatment: 'nil', rate: '0', effectiveFrom: '2090-01-02', sourceRef: 'Fixture' });
    expect(rateChange(form, 'successor', data, row)).toEqual({ section: 'successor', version: 5,
      categoryId: row.categoryId, rateVersion: 3, treatment: 'nil', rate: '0', effectiveFrom: '2090-01-02', sourceRef: 'Fixture' });
    expect(rateChange(form, 'successor', data, { ...row, effectiveTo: '2090-01-02' })).toBeUndefined();
  });

  it('requires retirement after the start and carries the rate revision', () => {
    const form = rateForm(builder);
    prepareRate(form, 'retire', row);
    form.controls.effectiveTo.setValue('2090-01-01');
    expect(rateChange(form, 'retire', data, row)).toBeUndefined();
    form.controls.effectiveTo.setValue('2090-01-02');
    expect(rateChange(form, 'retire', data, row)).toEqual({ section: 'retire', id: row.id,
      version: 5, rateVersion: 3, effectiveTo: '2090-01-02' });
  });

  it('requires the full GSTIN for regular, checks state and forbids GSTIN for non-GST', () => {
    const form = registrationForm(builder);
    form.reset(registrationDraft(data));
    expect(form.invalid).toBeTrue();
    form.controls.gstin.setValue('07' + 'X'.repeat(5) + '0000X1Z0');
    expect(form.invalid).toBeTrue();
    form.controls.gstin.setValue('33' + 'x'.repeat(5) + '0000x1z0');
    expect(form.valid).toBeTrue();
    expect(registrationChange(form, { ...data, registrationLocked: true })).toBeUndefined();
    form.patchValue({ registrationType: 'unregistered', gstin: 'forbidden' });
    expect(form.invalid).toBeTrue();
    form.controls.gstin.reset();
    expect(registrationChange(form, data)).toEqual({ section: 'registration', version: 5, outletVersion: 2,
      changes: { address, outletAddress: address, registrationType: 'unregistered' } });
  });

  it('rejects unsupported prefix, sequence width, separator and year options', () => {
    const form = seriesForm(builder);
    for (const prefix of ['PR', 'pr', 'A1', 'A/B', 'XXYYZZZ', 'ß', 'A\n']) {
      form.patchValue({ ...credit, padding: '4', prefix });
      expect(configured(form)).toBeUndefined();
    }
    form.patchValue({ ...invoice, prefix: ' inv ', padding: '6' });
    expect(configured(form)).toEqual(invoice);
    for (const padding of ['0', '11', '1.2', '1e1']) {
      form.controls.padding.setValue(padding);
      expect(form.invalid).toBeTrue();
    }
    form.patchValue({ padding: '4', separator: 'choose', year: '' });
    expect(form.invalid).toBeTrue();
  });

  it('matches Prompt 019 April and century rollover contract examples', () => {
    expect(sampleNumber(invoice, new Date('2026-03-31T18:29:59.999Z'))?.sample).toBe('INV-2526-000001');
    expect(sampleNumber(invoice, new Date('2026-03-31T18:30:00Z'))?.sample).toBe('INV-2627-000001');
    expect(sampleNumber({ ...invoice, separator: '/' }, new Date('2099-04-01T00:00Z'), 42)?.sample).toBe('INV/9900/000042');
    expect(sampleNumber(credit)).toEqual({ sample: 'CN0001', capacity: 9999, maximumLength: 6 });
  });

  it('enforces maximum width and never wraps exhausted sequences', () => {
    expect(sampleNumber({ ...invoice, padding: 7 })?.maximumLength).toBe(16);
    expect(sampleNumber({ ...invoice, padding: 8 })).toBeUndefined();
    expect(sampleNumber(credit, new Date(), 10000)).toBeUndefined();
    expect(sampleNumber({ ...credit, padding: 10 })?.capacity).toBe(9999999999);
  });
});

describe('Recent password verification', () => {
  let api: jasmine.SpyObj<SettingsApi>;
  let page: PasswordDialog;
  let close: jasmine.Spy;
  let closing: Subject<void>;
  beforeEach(() => {
    api = jasmine.createSpyObj('api', ['verify']);
    close = jasmine.createSpy();
    closing = new Subject();
    TestBed.configureTestingModule({ providers: [
      { provide: MAT_DIALOG_DATA, useValue: { purpose: 'registration', version: 5, explanation: 'Review' } },
      { provide: MatDialogRef, useValue: { close, beforeClosed: () => closing } },
      { provide: SettingsApi, useValue: api },
    ] });
    page = TestBed.createComponent(PasswordDialog).componentInstance;
  });

  it('requires a current password and preserves the entered characters', async () => {
    await page.verify();
    expect(api.verify).not.toHaveBeenCalled();
    const result = proof();
    api.verify.and.resolveTo(result);
    page.password.setValue(' x ');
    await page.verify();
    expect(api.verify).toHaveBeenCalledOnceWith('registration', 5, ' x ');
    expect(page.password.value).toBe('');
    expect(close).toHaveBeenCalledWith(result);
  });

  it('ignores duplicates, clears the input and discards a late answer after cancellation', async () => {
    let resolve!: (value: Proof) => void;
    api.verify.and.returnValue(new Promise<Proof>(r => resolve = r));
    page.password.setValue('x');
    const pending = page.verify();
    await page.verify();
    expect(api.verify).toHaveBeenCalledTimes(1);
    expect(page.password.value).toBe('');
    closing.next();
    resolve(proof());
    await pending;
    expect(close).not.toHaveBeenCalled();
  });

  it('displays a safe incorrect-password error and allows another attempt', async () => {
    api.verify.and.rejectWith(error(403, 'PASSWORD_VERIFICATION_FAILED'));
    page.password.setValue('x');
    await page.verify();
    expect(page.error()).toContain('Incorrect');
    expect(page.error()).not.toContain('internal');
    expect(page.limited()).toBeFalse();
    expect(page.password.value).toBe('');
  });

  it('stops repeat verification on rate limit', async () => {
    api.verify.and.rejectWith(error(429));
    page.password.setValue('x');
    await page.verify();
    page.password.setValue('y');
    await page.verify();
    expect(page.limited()).toBeTrue();
    expect(api.verify).toHaveBeenCalledTimes(1);
  });

  it('rejects expired and malformed proof', async () => {
    expect(validProof({ ...proof(), grant: 'short' })).toBeFalse();
    api.verify.and.resolveTo({ ...proof(), expiresAt: new Date(0).toISOString() });
    page.password.setValue('x');
    await page.verify();
    expect(close).not.toHaveBeenCalled();
    expect(page.error()).toContain('expired');
  });

  it('reports stale verification separately from network outage', async () => {
    api.verify.and.rejectWith(error(503));
    page.password.setValue('x');
    await page.verify();
    expect(page.error()).toContain('unavailable');
    api.verify.and.rejectWith(error(409));
    page.password.setValue('x');
    await page.verify();
    expect(close).toHaveBeenCalledWith('stale');
  });
});

describe('Fiscal editors', () => {
  let api: jasmine.SpyObj<SettingsApi>;
  let store: SettingsStore;
  let answer: Subject<VerificationResult | boolean | undefined>;
  let open: jasmine.Spy;
  beforeEach(() => {
    state.set(authenticated);
    api = jasmine.createSpyObj('api', ['read', 'save', 'rates']);
    api.read.and.resolveTo(data);
    api.rates.and.resolveTo({ version: data.version, items: [] });
    answer = new Subject();
    open = jasmine.createSpy().and.returnValue({ afterClosed: () => answer, close: () => answer.next(undefined) });
    TestBed.configureTestingModule({ providers: [session, SettingsStore,
      { provide: SettingsApi, useValue: api }, { provide: MatDialog, useValue: { open } }] });
    store = TestBed.inject(SettingsStore);
  });

  async function render<T>(type: Type<T>) {
    const fixture = TestBed.createComponent(type);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('sends only changed preferences and applies the canonical shared revision without proof', async () => {
    const page = await render(FinancialPage);
    expect(page.fields.defaultPriceTier.value).toBe('retail');
    expect(page.fields.priceMode.value).toBe('');
    await page.save();
    expect(api.save).not.toHaveBeenCalled();
    page.fields.grouping.setValue('western');
    api.save.and.resolveTo({ version: 6, changed: true });
    api.read.and.resolveTo({ ...data, version: 6, financial: { ...data.financial, indianGrouping: false } });
    await page.save();
    TestBed.tick();
    expect(api.save).toHaveBeenCalledWith({ section: 'financial', version: 5, changes: { indianGrouping: false } }, jasmine.any(String));
    expect(store.snapshot()?.version).toBe(6);
    expect(store.dirty()).toBeFalse();
    expect(open).not.toHaveBeenCalled();
  });

  it('omits GST price mode for non-GST and restores on confirmed cancel', async () => {
    api.read.and.resolveTo({ ...data, registrationType: 'unregistered' });
    const page = await render(FinancialPage);
    page.fields.priceMode.setValue('inclusive');
    expect(store.dirty()).toBeFalse();
    page.fields.dateFormat.setValue('YYYY-MM-DD');
    const pending = page.cancel();
    answer.next(true);
    await pending;
    expect(page.fields.dateFormat.value).toBe('DD/MM/YYYY');
    expect(store.dirty()).toBeFalse();
  });

  it('preserves stale financial edits and blocks further saves', async () => {
    const page = await render(FinancialPage);
    page.fields.defaultPriceTier.setValue('wholesale');
    api.save.and.rejectWith(error(409));
    await page.save();
    await page.save();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(page.fields.defaultPriceTier.value).toBe('wholesale');
    expect(store.phase()).toBe('conflict');
  });

  it('uses registration purpose and V/O, shows history restriction and clears proof', async () => {
    const page = await render(TaxPage);
    page.edit('registration');
    page.fields.registrationType.setValue('unregistered');
    api.save.and.rejectWith(error(409));
    const pending = page.save();
    const result = proof();
    expect(open.calls.mostRecent().args[1].data.purpose).toBe('registration');
    answer.next(result);
    await pending;
    expect(api.save.calls.first().args[0]).toEqual({ version: 5, outletVersion: 2, section: 'registration',
      changes: { registrationType: 'unregistered', address, outletAddress: address } });
    expect(result.grant).toBe('');
    expect(store.message()).toContain('fiscal history');
  });

  it('rejects a changed draft during verification', async () => {
    const page = await render(NumberingPage);
    page.form.controls.invoice.controls.prefix.setValue('A');
    const pending = page.save();
    page.form.controls.invoice.controls.prefix.setValue('B');
    answer.next(proof());
    await pending;
    expect(api.save).not.toHaveBeenCalled();
    expect(store.dirty()).toBeTrue();
  });

  it('does not accept a proof for a different version or a revoked session', async () => {
    const page = await render(NumberingPage);
    page.form.controls.invoice.controls.prefix.setValue('A');
    const pending = page.save();
    store.snapshot.set({ ...data, version: 6 });
    answer.next(proof());
    await pending;
    expect(api.save).not.toHaveBeenCalled();
    TestBed.tick();
    page.form.controls.invoice.controls.prefix.setValue('B');
    const second = page.save();
    state.set({ ...authenticated, phase: 'unauthenticated' });
    TestBed.tick();
    answer.next(proof());
    await second;
    expect(store.snapshot()).toBeUndefined();
    expect(api.save).not.toHaveBeenCalled();
    expect(page.canLeave()).toBeTrue();
  });

  it('refuses expired grants and does not replay after wrong-purpose or replaced proof', async () => {
    const page = await render(NumberingPage);
    page.form.controls.credit.controls.prefix.setValue('CR');
    const expired = page.save();
    answer.next({ ...proof(), expiresAt: new Date(0).toISOString() });
    await expired;
    expect(api.save).not.toHaveBeenCalled();
    api.save.and.rejectWith(error(403, 'RECENT_PASSWORD_REQUIRED'));
    const pending = page.save();
    answer.next(proof());
    await pending;
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(store.message()).toContain('Verification expired');
    expect(store.dirty()).toBeTrue();
    expect(store.snapshot()).toBe(data);
  });

  it('reports consumed numbers and requires a distinct prefix before verification', async () => {
    const page = await render(NumberingPage);
    page.form.controls.invoice.controls.prefix.setValue('cn');
    await page.save();
    expect(open).not.toHaveBeenCalled();
    page.form.controls.invoice.controls.prefix.setValue('SELL');
    api.save.and.rejectWith(error(409));
    const pending = page.save();
    expect(open.calls.mostRecent().args[1].data.purpose).toBe('numbering');
    answer.next(proof());
    await pending;
    expect(store.message()).toContain('consumed counter');
  });

  it('retains the key on response loss and checks receipts without resubmitting proof', async () => {
    const page = await render(NumberingPage);
    page.form.controls.credit.controls.prefix.setValue('CR');
    api.save.and.rejectWith(error(0));
    api.read.and.resolveTo({ ...data, version: 6, receipt: { changed: true, version: 6 } });
    const pending = page.save();
    answer.next(proof());
    await pending;
    expect(open).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.read.calls.mostRecent().args[0]).toBe(api.save.calls.first().args[1]);
    expect(store.snapshot()?.version).toBe(6);
  });

  it('keeps rate drafts on overlapping interval conflicts', async () => {
    const page = await render(TaxPage);
    page.edit('newRate');
    page.rate.patchValue({ categoryName: 'Test', treatment: 'taxable', rate: '1', effectiveFrom: '2090-01-01', sourceRef: 'Test' });
    api.save.and.rejectWith(error(409));
    await page.save();
    expect(store.message()).toContain('overlapping');
    expect(page.rates.categoryName.value).toBe('Test');
  });

  it('uses opaque cursors, preserves server lifecycle and resets filters', async () => {
    TestBed.tick();
    store.snapshot.set(data);
    const list = TestBed.createComponent(RateList);
    list.componentRef.setInput('data', data);
    list.detectChanges();
    await list.whenStable();
    const page = list.componentInstance;
    expect(page.rows()).toEqual([]);
    api.rates.and.resolveTo({ version: 5, items: [row], nextCursor: 'next' });
    page.apply();
    await list.whenStable();
    expect(page.rows()[0].status).toBe('scheduled');
    api.rates.and.resolveTo({ version: 5, items: [] });
    await page.load(page.cursor);
    expect(api.rates.calls.mostRecent().args[0]).toEqual({ limit: 25, cursor: 'next' });
    page.status.setValue('active');
    page.asOf.setValue('2026-04-01');
    page.apply();
    expect(page.cursor).toBeUndefined();
    expect(api.rates.calls.mostRecent().args[0]).toEqual({ limit: 25, status: 'active', asOf: '2026-04-01' });
  });
});

describe('Fiscal wire contracts', () => {
  it('sends the purpose and version to verification and proof only on the intended mutation', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withXhr()), provideHttpClientTesting()] });
    const api = TestBed.inject(SettingsApi);
    const http = TestBed.inject(HttpTestingController);
    const result = api.verify('numbering', 5, 'x');
    const check = http.expectOne('/api/v1/settings/verify-password');
    expect(check.request.body).toEqual({ purpose: 'numbering', version: 5, currentPassword: 'x' });
    check.flush(proof());
    const response = api.save({ section: 'numbering', version: 5, invoice, credit }, 'key', (await result).grant);
    const patch = http.expectOne('/api/v1/settings/numbering');
    expect(patch.request.body).toEqual({ version: 5, invoice, credit });
    expect(patch.request.headers.has('Settings-Grant')).toBeTrue();
    patch.flush({ changed: true, version: 6 });
    await response;
    http.verify();
  });
});
