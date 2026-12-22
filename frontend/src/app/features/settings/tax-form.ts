import { FormBuilder, Validators } from '@angular/forms';
import { GSTIN, Registration } from '../../core/auth/onboarding-contract';
import { Settings, SettingsChange, TaxRate, Treatment } from '../../core/settings/settings-api';
import { INDIAN_STATES } from '../../core/settings/states';
import { addressFields, addressForm, canonicalAddress, text } from './settings-form';

export function registrationForm(builder: FormBuilder) {
  const fb = builder.nonNullable;
  const form = fb.group({
    registrationType: fb.control<Registration>('unregistered', Validators.pattern(/^(regular|unregistered)$/)),
    stateCode: fb.control('', c => Object.hasOwn(INDIAN_STATES, c.value) ? null : { state: true }),
    gstin: '', address: addressForm(builder), outletAddress: addressForm(builder),
  });
  form.controls.gstin.addValidators(control => {
    const raw: string = control.value;
    if (form.controls.registrationType.value === 'unregistered') return raw ? { forbidden: true } : null;
    const value = raw.trim();
    if (!value) return { required: true };
    if (!/^[a-zA-Z0-9]+$/.test(value) || !GSTIN.test(value.toUpperCase())) {
      return { hint: 'Enter a structurally valid 15-character GSTIN.' };
    }
    return value.startsWith(form.controls.stateCode.value) ? null : { hint: 'GSTIN must start with the selected state code.' };
  });
  return form;
}

export function registrationDraft(data: Settings) {
  return { registrationType: data.registrationType, stateCode: data.profile.address.stateCode, gstin: '',
    address: addressFields(data.profile.address), outletAddress: addressFields(data.outlet.address) };
}

export function registrationChange(form: ReturnType<typeof registrationForm>, data: Settings): SettingsChange | undefined {
  if (form.invalid || data.registrationLocked) return;
  const { registrationType, stateCode, gstin, address, outletAddress } = form.getRawValue();
  const addresses = { address: canonicalAddress(address, stateCode), outletAddress: canonicalAddress(outletAddress, stateCode) };
  return { section: 'registration', version: data.version, outletVersion: data.outlet.version,
    changes: registrationType === 'regular'
      ? { ...addresses, registrationType, gstin: gstin.trim().toUpperCase() }
      : { ...addresses, registrationType } };
}

const day = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata' });
export function indiaToday(date = new Date()) {
  const parts = day.formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
}
export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

export function percentage(value: string, treatment: Treatment) {
  if (!/^(?:100(?:\.0{1,6})?|(?:0|[1-9][0-9]?)(?:\.[0-9]{1,6})?)$/.test(value)) return;
  const rate = value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
  return (treatment === 'taxable') === (rate !== '0') ? rate : undefined;
}

export type RateMode = 'newRate' | 'successor' | 'retire';
export const treatments = { taxable: 'Taxable', exempt: 'Exempt', nil: 'Nil-rated', nonGST: 'Non-GST' };

export function rateForm(builder: FormBuilder) {
  const fb = builder.nonNullable;
  const form = fb.group({
    categoryName: ['', text(100, true)], treatment: fb.control<Treatment | ''>('', Validators.required),
    rate: '', sourceRef: ['', text(120, true)], effectiveFrom: '', effectiveTo: '',
  });
  const fields = form.controls;
  fields.rate.addValidators(c => {
    const treatment = fields.treatment.value;
    if (!treatment || percentage(c.value, treatment) !== undefined) return null;
    return { hint: treatment === 'taxable' ? 'Enter a percentage above 0 and up to 100 with at most six decimal places.'
      : 'Use 0 for this classification.' };
  });
  return form;
}

export function prepareRate(form: ReturnType<typeof rateForm>, mode: RateMode, row?: TaxRate) {
  form.reset(undefined, { emitEvent: false });
  const c = form.controls;
  for (const field of Object.values(c)) field.enable({ emitEvent: false });
  if (mode !== 'newRate') c.categoryName.disable({ emitEvent: false });
  if (mode === 'retire') {
    for (const field of [c.treatment, c.rate, c.sourceRef, c.effectiveFrom]) field.disable({ emitEvent: false });
  } else c.effectiveTo.disable({ emitEvent: false });
  const date = mode === 'retire' ? c.effectiveTo : c.effectiveFrom;
  date.setValidators(control => {
    if (!validDate(control.value)) return { hint: 'Enter a valid date in YYYY-MM-DD format.' };
    const today = indiaToday();
    if (row) return control.value > today && control.value > row.effectiveFrom ? null :
      { hint: 'Choose a date after today in India and after the current start date.' };
    return control.value >= today ? null : { hint: 'Choose today in India or a later date.' };
  });
  date.updateValueAndValidity({ emitEvent: false });
}

export function rateChange(form: ReturnType<typeof rateForm>, mode: RateMode, data: Settings, row?: TaxRate): SettingsChange | undefined {
  if (data.registrationType !== 'regular' || row?.effectiveTo) return;
  const date = mode === 'retire' ? form.controls.effectiveTo : form.controls.effectiveFrom;
  date.updateValueAndValidity({ emitEvent: false });
  if (form.invalid) return;
  const { version } = data;
  const v = form.getRawValue();
  if (mode === 'retire') return row && { section: mode, version, id: row.id, rateVersion: row.version, effectiveTo: v.effectiveTo };
  const treatment = v.treatment;
  if (!treatment) return;
  const rate = percentage(v.rate, treatment);
  if (rate === undefined) return;
  const common = { version, treatment, rate, sourceRef: v.sourceRef.normalize('NFC').trim(), effectiveFrom: v.effectiveFrom };
  if (mode === 'newRate') return { ...common, section: mode, categoryName: v.categoryName.normalize('NFC').trim() };
  return row && { ...common, section: mode, categoryId: row.categoryId, rateVersion: row.version };
}
