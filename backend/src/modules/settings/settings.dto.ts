import { UnprocessableEntityException } from '@nestjs/common';
import { businessRule, closed, text, valid } from './settings.validation';
import { invoiceFields, InvoiceChange, paymentFields, PaymentChange } from './preferences.dto';
export { businessRule, closed, text, valid } from './settings.validation';
import { isEmail } from 'class-validator';
import { GSTIN, INDIAN_STATES, PIN } from '../auth/onboarding-rules';
import { events, keyPattern, purposes } from '../../database/business-settings';

export interface Address {
  line1: string; line2?: string; city: string; stateCode: string; postalCode: string; country: 'IN';
}
type Contact = { phone?: string | null; email?: string | null; address?: Address };
type Profile = Contact & { legalName?: string; tradeName?: string | null; constitution?: string | null; website?: string | null };
export type ProfileChange = { version: number; section: 'profile'; changes: Profile };
export type OutletChange = { version: number; outletVersion: number; section: 'outlet'; changes: Contact & { name?: string } };
export type FinancialPreferences = {
  defaultPriceTier: 'retail' | 'wholesale'; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  indianGrouping: boolean; priceMode?: 'inclusive' | 'exclusive';
};
export type FinancialChange = { section: 'financial'; version: number; changes: Partial<FinancialPreferences> };
export type RegistrationChange = {
  section: 'registration'; version: number; outletVersion: number;
  changes: { address: Address; outletAddress: Address } & (
    { registrationType: 'regular'; gstin: string } | { registrationType: 'unregistered'; gstin?: never }
  );
};
export type SettingsChange = ProfileChange | OutletChange | RegistrationChange | FinancialChange | InvoiceChange | PaymentChange;
export type SettingsReceipt = { version: number; changed: boolean; outletVersion?: number; resultId?: string; rateVersion?: number };
export type SettingsVerification = { currentPassword: string; purpose: string; version: number };
export type AuditFilter = { limit: number; cursor?: string; action?: string };
export type Activity = { action: string; actorId: string; occurredAt: string; changedFields: string[]; version: number; outletId?: string };
export type SettingsActivityPage = { items: Activity[]; version: number; nextCursor?: string };

export function receiptKey(value: unknown) {
  valid(typeof value === 'string' && keyPattern.test(value));
  return value;
}

export function version(n: unknown) {
  valid(typeof n === 'number' && Number.isSafeInteger(n) && n > 0);
  return n;
}

function address(input: unknown): Address {
  closed(input, ['line1','line2','city','stateCode','postalCode','country']);
  const stateCode = text(input.stateCode, 2);
  const postalCode = text(input.postalCode, 6);
  valid(Object.hasOwn(INDIAN_STATES, stateCode) && PIN.test(postalCode) && input.country === 'IN');
  return { line1: text(input.line1, 200), city: text(input.city, 100), stateCode, postalCode, country: 'IN',
    ...(Object.hasOwn(input,'line2') ? { line2: text(input.line2, 200) } : {}) };
}

function contact(input: Record<string, unknown>) {
  const fields: Contact = {};
  if (Object.hasOwn(input, 'address')) fields.address = address(input.address);
  if (Object.hasOwn(input, 'phone')) {
    fields.phone = input.phone === null ? null : text(input.phone, 25);
    valid(fields.phone === null || /^\+?[0-9][0-9 ().-]{5,23}$/.test(fields.phone));
  }
  if (Object.hasOwn(input,'email')) {
    if (input.email === null) fields.email = null;
    else {
      const value = text(input.email, 254, 3);
      valid(isEmail(value));
      const at = value.lastIndexOf('@');
      fields.email = value.slice(0,at) + value.slice(at).toLowerCase();
    }
  }
  return fields;
}

function registration(input: unknown): RegistrationChange['changes'] {
  closed(input, ['registrationType','address','outletAddress','gstin']);
  businessRule(Object.keys(input).length);
  const addresses = { address: address(input.address), outletAddress: address(input.outletAddress) };
  const state = addresses.address.stateCode;
  businessRule(state === addresses.outletAddress.stateCode);
  const { registrationType } = input;
  if (registrationType === 'unregistered') {
    businessRule(!Object.hasOwn(input, 'gstin'));
    return { ...addresses, registrationType };
  }
  valid(registrationType === 'regular');
  businessRule(typeof input.gstin === 'string');
  const gstin = text(input.gstin, 15, 15);
  businessRule(GSTIN.test(gstin) && gstin.startsWith(state));
  return { ...addresses, registrationType, gstin };
}

function financial(input: unknown): Partial<FinancialPreferences> {
  closed(input, events['settings.financial.update']);
  businessRule(Object.keys(input).length);
  const { defaultPriceTier, dateFormat, indianGrouping, priceMode } = input;
  valid(defaultPriceTier === undefined || defaultPriceTier === 'retail' || defaultPriceTier === 'wholesale');
  valid(dateFormat === undefined || dateFormat === 'DD/MM/YYYY' || dateFormat === 'YYYY-MM-DD');
  valid(indianGrouping === undefined || typeof indianGrouping === 'boolean');
  valid(priceMode === undefined || priceMode === 'inclusive' || priceMode === 'exclusive');
  return { ...input };
}

export function parseChange(input: unknown): SettingsChange {
  closed(input, ['section','version','changes','outletVersion']);
  const { section, changes } = input;
  const expected = version(input.version);
  valid(typeof section === 'string');
  if (section === 'registration') {
    return { section, version:expected, changes:registration(changes), outletVersion:version(input.outletVersion) };
  }
  if (section === 'financial') {
    valid(!Object.hasOwn(input,'outletVersion'));
    return { section, version:expected, changes:financial(changes) };
  }
  if (section === 'invoice' || section === 'payment') {
    valid(!Object.hasOwn(input,'outletVersion'));
    return section === 'invoice' ? { section,version:expected,changes:invoiceFields(changes) }
      : { section,version:expected,changes:paymentFields(changes) };
  }
  valid(section === 'profile' || section === 'outlet');
  closed(changes, events['settings.' + section + '.update']);
  if (!Object.keys(changes).length) throw new UnprocessableEntityException();
  if (section === 'outlet') {
    return { section, version: expected, outletVersion: version(input.outletVersion),
      changes: { ...contact(changes), ...(Object.hasOwn(changes,'name') ? { name: text(changes.name,120) } : {}) } };
  }
  valid(!Object.hasOwn(input,'outletVersion'));
  const normalized: Profile = contact(changes);
  if (Object.hasOwn(changes,'legalName')) normalized.legalName = text(changes.legalName,200);
  for (const k of ['tradeName','constitution','website'] as const) {
    if (!Object.hasOwn(changes,k)) continue;
    normalized[k] = changes[k] === null ? null : text(changes[k], { tradeName:200, constitution:80, website:2048 }[k]);
  }
  const site = normalized.website;
  if (site) {
    valid(/^https:\/\/[^/?#@\s\\]+(?:[/?#]|$)/.test(site) && !/[\s\\]/.test(site) && URL.canParse(site));
    const parsed = new URL(site);
    valid(parsed.hostname && !parsed.username && !parsed.password);
  }
  return { version: expected, section, changes: normalized };
}

export function parseVerification(input: unknown): SettingsVerification {
  closed(input, ['version','purpose','currentPassword']);
  const { purpose, currentPassword } = input;
  valid(typeof purpose === 'string' && purposes.includes(purpose));
  valid(typeof currentPassword === 'string' && currentPassword.length && Array.from(currentPassword).length <= 128);
  return { version: version(input.version), purpose, currentPassword };
}

export function parseAudit(query: unknown): AuditFilter {
  closed(query, ['cursor','action','limit']);
  const { cursor, action, limit = '25' } = query;
  valid(typeof limit === 'string' && /^(?:[1-9][0-9]?|100)$/.test(limit));
  valid(cursor === undefined || (typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 256));
  valid(action === undefined || (typeof action === 'string' && Object.hasOwn(events, action)));
  return { limit: Number(limit), action, cursor };
}
