import { FormBuilder, FormControl, ValidatorFn, Validators } from '@angular/forms';
import { Address, PHONE, PIN } from '../../core/auth/onboarding-contract';
import { OutletChanges, ProfileChanges, Settings, SettingsChange } from '../../core/settings/settings-api';

const clean = (s: string) => s.normalize('NFC').trim();

export function text(limit: number, required = false, format?: (value: string) => boolean): ValidatorFn {
  return control => {
    const value = clean(control.value);
    if (/\p{Cc}/u.test(control.value)) return { controlCharacter: true };
    if (!value) return required ? { required: true } : null;
    if (Array.from(value).length > limit) return { limit };
    return format && !format(value) ? { format: true } : null;
  };
}

function website(value: string) {
  if (!/^https:\/\/[^/?#@\s\\]+(?:[/?#]|$)/.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

function email(value: string) {
  return !Validators.email(new FormControl(value)) && value.slice(value.lastIndexOf('@')).includes('.');
}

export function addressForm(builder: FormBuilder) {
  return builder.nonNullable.group({
    line1: ['', text(200, true)], line2: ['', text(200)], city: ['', text(100, true)],
    postalCode: ['', text(6, true, value => PIN.test(value))],
  });
}

export function settingsForm(builder: FormBuilder, outlet: boolean) {
  const fb = builder.nonNullable;
  return fb.group({
    legalName: ['', text(200, !outlet)], tradeName: ['', text(200)],
    constitution: ['', text(80)], website: ['', text(2048, false, website)],
    name: ['', text(120, outlet)],
    phone: ['', text(25, false, value => PHONE.test(value))], email: ['', text(254, false, email)],
    address: addressForm(builder),
  });
}

export type EditorForm = ReturnType<typeof settingsForm>;

export function addressFields(address: Address) {
  return { line1: address.line1, line2: address.line2 ?? '', city: address.city, postalCode: address.postalCode };
}

export function populate(form: EditorForm, data: Settings, outlet: boolean) {
  const contact = outlet ? data.outlet : data.profile;
  form.reset({
    ...(outlet ? { name: data.outlet.name } : {
      legalName: data.profile.legalName, tradeName: data.profile.tradeName ?? '',
      constitution: data.profile.constitution ?? '', website: data.profile.website ?? '',
    }),
    phone: contact.phone ?? '', email: contact.email ?? '', address: addressFields(contact.address),
  }, { emitEvent: false });
}

export function canonicalAddress(value: ReturnType<typeof addressFields>, stateCode: string): Address {
  const line2 = clean(value.line2);
  return {
    line1: clean(value.line1), ...(line2 ? { line2 } : {}), city: clean(value.city),
    postalCode: clean(value.postalCode), country: 'IN', stateCode,
  };
}

function mailbox(value: string) {
  const at = value.lastIndexOf('@');
  return value.slice(0, at + 1) + value.slice(at + 1).toLowerCase();
}

export function commandFor(form: EditorForm, data: Settings, outlet: boolean): Extract<SettingsChange, { section: 'profile' | 'outlet' }> {
  const v = form.getRawValue();
  const before = outlet ? data.outlet : data.profile;
  const changes: OutletChanges = {};
  const address = canonicalAddress(v.address, before.address.stateCode);
  const previous = canonicalAddress(addressFields(before.address), before.address.stateCode);
  if (JSON.stringify(previous) !== JSON.stringify(address)) changes.address = address;
  const email = mailbox(clean(v.email));
  if (email !== (before.email ?? '')) changes.email = email || null;
  if (clean(v.phone) !== (before.phone ?? '')) changes.phone = clean(v.phone) || null;
  if (outlet) {
    if (clean(v.name) !== data.outlet.name) changes.name = clean(v.name);
    return { section: 'outlet', version: data.version, outletVersion: data.outlet.version, changes };
  }
  const profile: ProfileChanges = changes;
  if (clean(v.legalName) !== data.profile.legalName) profile.legalName = clean(v.legalName);
  for (const field of ['tradeName', 'website', 'constitution'] as const) {
    if (clean(v[field]) !== (data.profile[field] ?? '')) profile[field] = clean(v[field]) || null;
  }
  return { section: 'profile', version: data.version, changes: profile };
}
