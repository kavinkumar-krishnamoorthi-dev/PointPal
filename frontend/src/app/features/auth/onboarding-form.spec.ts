import { syntheticGstin } from '../../../../../test-support/gstin.cjs';
﻿import { FormBuilder } from '@angular/forms';
import { completionPayload, setupForm } from './onboarding-form';

describe('business onboarding form', () => {
  const states = [{ code: '33', name: 'Tamil Nadu' }, { code: '07', name: 'Delhi' }];
  const address = { line1: 'Synthetic road', line2: '', city: 'Synthetic city', postalCode: '600001', stateCode: '33' };
  let form: ReturnType<typeof setupForm>;
  beforeEach(() => { form = setupForm(new FormBuilder(), () => states); });

  it('requires the legal name, state, address and PIN, with phone optional', () => {
    const business = form.controls.business;
    expect(business.valid).toBeFalse();
    business.patchValue({ legalName: '  புள்ளி பால் ', address });
    expect(business.valid).toBeTrue();
    const fields = business.controls.address.controls;
    fields.postalCode.setValue('');
    expect(fields.postalCode.hasError('required')).toBeTrue();
    fields.postalCode.setValue('060001');
    expect(fields.postalCode.hasError('pattern')).toBeTrue();
    fields.postalCode.setValue('600001');
    fields.stateCode.setValue('99');
    expect(fields.stateCode.invalid).toBeTrue();
    business.controls.phone.setValue('letters');
    expect(business.controls.phone.invalid).toBeTrue();
  });

  it('validates GSTIN conditional on state and registration and omits stale data', () => {
    const gst = form.controls.gst;
    expect(gst.invalid).toBeTrue();
    form.controls.business.controls.address.patchValue(address);
    gst.patchValue({ registrationType: 'regular', gstin: syntheticGstin('07').toLowerCase() });
    expect(gst.hasError('gstinState')).toBeTrue();
    gst.controls.gstin.setValue(syntheticGstin('33').toLowerCase());
    expect(gst.valid).toBeTrue();
    expect(completionPayload(form, 2).gstin === syntheticGstin('33')).toBeTrue();
    gst.controls.registrationType.setValue('unregistered');
    expect(gst.valid).toBeTrue();
    expect(Object.hasOwn(completionPayload(form, 2), 'gstin')).toBeFalse();
  });

  it('keeps the established payload, including version, separate addresses and fixed template', () => {
    form.controls.business.patchValue({ legalName: ' Synthetic name ', address });
    form.controls.gst.controls.registrationType.setValue('unregistered');
    const outlet = form.controls.outlet;
    outlet.patchValue({ invoiceSeries: '   ', creditSeries: ' CR ', defaultPriceTier: 'wholesale', address: { ...address, line1: 'Outlet' } });
    expect(outlet.controls.invoiceSeries.invalid).toBeTrue();
    outlet.controls.invoiceSeries.setValue(' SI ');
    expect(outlet.valid).toBeTrue();
    expect(completionPayload(form, 9)).toEqual({
      version: 9, legalName: 'Synthetic name', address: {
        line1: 'Synthetic road', city: 'Synthetic city', postalCode: '600001', stateCode: '33', country: 'IN',
      }, outletAddress: { line1: 'Outlet', city: 'Synthetic city', postalCode: '600001', stateCode: '33', country: 'IN' },
      stateCode: '33', registrationType: 'unregistered', invoiceSeries: 'SI', creditSeries: 'CR',
      defaultPriceTier: 'wholesale', template: { templateId: 'standard-a4', version: '1', paper: 'A4' },
    });
    outlet.controls.sameAddress.setValue(true);
    const copied = completionPayload(form, 9);
    expect(copied.outletAddress).toEqual(copied.address);
    expect(outlet.controls.address.controls.line1.value).toBe('Outlet');
  });
});
