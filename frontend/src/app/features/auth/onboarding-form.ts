import { AbstractControl, FormBuilder, ValidatorFn, Validators } from '@angular/forms';
import { Address, Completion, Setup, STANDARD_A4 } from '../../core/auth/onboarding-contract';

const PIN = /^[1-9][0-9]{5}$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PHONE = /^\+?[0-9][0-9 ().-]{5,23}$/;

function text(required: boolean, pattern?: RegExp, max?: number): ValidatorFn {
  return control => {
    const value = String(control.value).trim();
    if (!value) return required ? { required: true } : null;
    if (max && Array.from(value).length > max) return { maxlength: true };
    return pattern && !pattern.test(value) ? { pattern: true } : null;
  };
}

export function setupForm(builder: FormBuilder, states: () => Setup['states']) {
  const form = builder.nonNullable;
  const state: ValidatorFn = control => states().some(option => option.code === control.value) ? null : { required: true };
  const address = () => form.group({
    line1: ['', text(true)], line2: [''], city: ['', text(true)], stateCode: ['', state], postalCode: ['', text(true, PIN)],
  });
  const business = form.group({
    legalName: ['', text(true, undefined, 200)], phone: ['', text(false, PHONE)], address: address(),
  });
  return form.group({
    business,
    gst: form.group({
      registrationType: ['', Validators.required], gstin: [''],
    }, { validators: (control: AbstractControl) => {
      const { registrationType, gstin } = control.value;
      if (registrationType !== 'regular') return null;
      const value = gstin.trim().toUpperCase();
      if (!GSTIN.test(value)) return { gstinFormat: true };
      return value.startsWith(business.controls.address.controls.stateCode.value) ? null : { gstinState: true };
    } }),
    outlet: form.group({
      sameAddress: [false], address: address(), invoiceSeries: ['', text(true)], creditSeries: ['', text(true)],
      defaultPriceTier: ['', Validators.required],
    }),
  });
}

export function completionPayload(form: ReturnType<typeof setupForm>, version: number): Completion {
  const { business, gst, outlet } = form.getRawValue();
  const asAddress = (source: typeof business.address): Address => ({
    line1: source.line1.trim(), ...(source.line2.trim() ? { line2: source.line2.trim() } : {}),
    city: source.city.trim(), stateCode: source.stateCode, postalCode: source.postalCode.trim(), country: 'IN',
  });
  const address = asAddress(business.address);
  return {
    version, legalName: business.legalName.trim(), ...(business.phone.trim() ? { phone: business.phone.trim() } : {}),
    address, outletAddress: outlet.sameAddress ? address : asAddress(outlet.address), stateCode: address.stateCode,
    registrationType: gst.registrationType === 'regular' ? 'regular' : 'unregistered',
    ...(gst.registrationType === 'regular' ? { gstin: gst.gstin.trim().toUpperCase() } : {}),
    invoiceSeries: outlet.invoiceSeries.trim(), creditSeries: outlet.creditSeries.trim(),
    defaultPriceTier: outlet.defaultPriceTier === 'wholesale' ? 'wholesale' : 'retail', template: STANDARD_A4,
  };
}
