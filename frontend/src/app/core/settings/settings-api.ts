import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../auth/auth-contract';
import { ApiProblem, apiProblem } from '../auth/auth-api';
import { Address, PriceTier, Registration } from '../auth/onboarding-contract';

interface Contact { address: Address; phone?: string; email?: string }
export interface BusinessProfile extends Contact {
  legalName: string; tradeName?: string; constitution?: string; website?: string;
}
export interface Outlet extends Contact { name: string; version: number }
export interface FinancialPreferences {
  defaultPriceTier: PriceTier; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  indianGrouping: boolean; priceMode?: 'inclusive' | 'exclusive';
}
interface RegistrationSummary {
  registrationType: Registration; gstinPresent: boolean; registrationLocked: boolean;
}
export interface SeriesView {
  prefix: string; separator?: '' | '-' | '/'; year?: 'none' | 'YYZZ'; padding?: number; locked: boolean;
}
export interface SettingsReceipt {
  version: number; changed: boolean; outletVersion?: number; rateVersion?: number; resultId?: string;
}
export interface Settings extends RegistrationSummary {
  version: number; profile: BusinessProfile; outlet: Outlet; financial: FinancialPreferences;
  currency: 'INR'; timezone: 'Asia/Kolkata'; invoiceSeries: SeriesView; creditSeries: SeriesView;
  invoice: {
    template: 'standard-a4' | 'thermal-80'; showLogo: boolean; showContact: boolean;
    showSignature: boolean; amountInWords: boolean; terms?: string; footer?: string;
  };
  payment: {
    bankPresent: boolean; upiPresent: boolean; instructionsPresent: boolean;
    bankHint?: string; upiHint?: '****@****'; showBank: boolean; showUpi: boolean;
  };
  hasLogo: boolean; hasSignature: boolean; receipt?: SettingsReceipt;
}

type ContactChanges = { address?: Address; phone?: string | null; email?: string | null };
export type ProfileChanges = ContactChanges & {
  legalName?: string; tradeName?: string | null; constitution?: string | null; website?: string | null;
};
export type OutletChanges = ContactChanges & { name?: string };
export type Series = Required<Omit<SeriesView, 'locked'>>;
export type Purpose = 'registration' | 'numbering' | 'payment' | 'signatureWrite' | 'signatureRead';
export type Proof = { grant: string; expiresAt: string };
export type Treatment = 'taxable' | 'exempt' | 'nil' | 'nonGST';
export type RateStatus = 'scheduled' | 'active' | 'inactive';
export type RateFilter = { limit: number; cursor?: string; status?: RateStatus; asOf?: string; categoryId?: string };
interface RateDetails { treatment: Treatment; rate: string; effectiveFrom: string; sourceRef: string }
export interface TaxRate extends RateDetails {
  id: string; version: number; categoryId: string; categoryName: string; effectiveTo?: string; status: RateStatus;
}
export type RatePage = { version: number; items: TaxRate[]; nextCursor?: string };
type RegistrationChanges = { address: Address; outletAddress: Address } & (
  { registrationType: 'regular'; gstin: string } | { registrationType: 'unregistered'; gstin?: never }
);
export type AssetKind = 'logo' | 'signature';
export type AssetChange = { section: 'asset'; purpose: AssetKind; version: number; file?: File };
export type Bank = { holder: string; bankName: string; branch?: string; accountNumber: string; ifsc: string };
export type PaymentEdit =
  | { action: 'replaceBank'; bank: Bank }
  | { action: 'replaceUpi'; upiId: string }
  | { action: 'replaceInstructions'; instructions: string }
  | { action: 'removeBank' | 'removeUpi' | 'removeInstructions' }
  | { action: 'visibility'; showBank: boolean; showUpi: boolean };
export type InvoiceEdit = Partial<Omit<Settings['invoice'], 'terms' | 'footer'>> & {
  terms?: string | null; footer?: string | null;
};
export type Activity = { action: string; actorId: string; outletId?: string; occurredAt: string; version: number; changedFields: string[] };
export type ActivityPageData = { version: number; items: Activity[]; nextCursor?: string };
export type SettingsChange =
  | AssetChange
  | { section: 'payment'; changes: PaymentEdit; version: number }
  | { section: 'invoice'; changes: InvoiceEdit; version: number }
  | { section: 'registration'; version: number; outletVersion: number; changes: RegistrationChanges }
  | { section: 'financial'; version: number; changes: Partial<FinancialPreferences> }
  | { section: 'numbering'; version: number; invoice: Series; credit: Series }
  | ({ section: 'newRate'; version: number; categoryName: string } & RateDetails)
  | ({ section: 'successor'; version: number; categoryId: string; rateVersion: number } & RateDetails)
  | { section: 'retire'; id: string; version: number; rateVersion: number; effectiveTo: string }
  | { section: 'profile'; version: number; changes: ProfileChanges }
  | { section: 'outlet'; version: number; outletVersion: number; changes: OutletChanges };

export function writePurpose(command: SettingsChange): Exclude<Purpose, 'signatureRead'> | undefined {
  switch (command.section) {
    case 'payment': case 'registration': case 'numbering': return command.section;
    case 'invoice': return command.changes.showSignature !== undefined ? 'signatureWrite' : undefined;
    case 'asset': return command.purpose === 'signature' ? 'signatureWrite' : undefined;
    default: return undefined;
  }
}

// The shared auth parser only accepts alphabetic fields. Addresses can include paths and digits.
export function mutationProblem(error: unknown, section: SettingsChange['section']): ApiProblem {
  const problem = apiProblem(error);
  const fields: string[] = [];
  if (error instanceof HttpErrorResponse && Array.isArray(error.error?.fieldErrors)) {
    for (const item of error.error.fieldErrors) {
      if (typeof item?.field !== 'string') continue;
      const field: string = item.field.replace(/^changes\./, '');
      if (section === 'invoice' && /^(template|showSignature|showContact|showLogo|terms|footer|amountInWords)$/.test(field)) {
        fields.push(field);
        continue;
      }
      if (section === 'payment' && /^(bank\.(holder|bankName|branch|accountNumber|ifsc)|upiId|instructions|showBank|showUpi)$/.test(field)) {
        fields.push(field.replace(/^bank\./, ''));
        continue;
      }
      if (section !== 'profile' && section !== 'outlet') {
        if (/^(?:registrationType|gstin|(?:address|outletAddress)\.(?:line1|line2|city|postalCode|stateCode)|defaultPriceTier|dateFormat|indianGrouping|priceMode|(?:invoice|credit)\.(?:prefix|separator|year|padding)|categoryName|sourceRef|treatment|rate|effectiveFrom|effectiveTo)$/.test(field)) fields.push(field);
        continue;
      }
      if (/^(address\.)?(line1|line2|city|postalCode)$/.test(field)) fields.push(field.replace(/^address\./, ''));
      else if (['email', 'phone'].includes(field) || (section === 'outlet' ? field === 'name'
        : ['legalName', 'tradeName', 'constitution', 'website'].includes(field))) fields.push(field);
    }
  }
  return { ...problem, fields };
}

@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly http = inject(HttpClient);
  private readonly url = API_BASE + '/settings';
  private readonly channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pointpal-settings-views') : undefined;
  readonly viewRevision = signal(0);

  constructor() {
    if (this.channel) this.channel.onmessage = event => {
      if (event.data === 'close') this.viewRevision.update(v => v + 1);
    };
    inject(DestroyRef).onDestroy(() => this.channel?.close());
  }

  read(key?: string) {
    const headers = key ? { 'Settings-Receipt-Key': key } : undefined;
    return firstValueFrom(this.http.get<Settings>(this.url, { headers, timeout: 12000 }));
  }

  verify(purpose: Purpose, version: number, currentPassword: string) {
    return firstValueFrom(this.http.post<Proof>(this.url + '/verify-password',
      { purpose, version, currentPassword }, { timeout: 12000 })).then(proof => {
        // A successful verification replaces the sole grant in this session family.
        this.channel?.postMessage('close');
        return proof;
      });
  }

  rates(params: RateFilter) {
    return firstValueFrom(this.http.get<RatePage>(this.url + '/tax-rates', { params, timeout: 12000 }));
  }

  activity(params: { action?: string; cursor?: string; limit: number }) {
    return firstValueFrom(this.http.get<ActivityPageData>(this.url + '/audit', { params, timeout: 12000 }));
  }

  image(kind: AssetKind, grant?: string) {
    if ((kind === 'signature') !== !!grant) throw new Error('Invalid read verification');
    const headers = grant ? { 'Settings-Grant': grant } : undefined;
    return firstValueFrom(this.http.get(this.url + '/assets/' + kind, { headers, responseType: 'blob', timeout: 15000 }));
  }

  save(command: SettingsChange, key: string, grant?: string) {
    const headers: Record<string, string> = { 'Idempotency-Key': key };
    const protectedWrite = !!writePurpose(command);
    if (protectedWrite !== !!grant) throw new Error('Invalid verification context');
    if (grant) headers['Settings-Grant'] = grant;
    const options = { headers, timeout: 12000 };
    switch (command.section) {
      case 'asset': {
        const endpoint = this.url + '/assets/' + command.purpose;
        headers['Settings-Version'] = String(command.version);
        if (!command.file) return firstValueFrom(this.http.delete<SettingsReceipt>(endpoint, options));
        const body = new FormData();
        body.append('file', command.file, command.file.type === 'image/png' ? 'image.png' : 'image.jpg');
        return firstValueFrom(this.http.put<SettingsReceipt>(endpoint, body, { headers, timeout: 30000 }));
      }
      case 'newRate': case 'successor': {
        const { section, ...body } = command;
        return firstValueFrom(this.http.post<SettingsReceipt>(this.url + '/tax-rates', body, options));
      }
      case 'retire': {
        const { section, id, ...body } = command;
        if (!/^[a-f0-9]{24}$/.test(id)) throw new Error('Invalid rate reference');
        return firstValueFrom(this.http.patch<SettingsReceipt>(this.url + '/tax-rates/' + id, body, options));
      }
      case 'numbering': {
        const { section, ...body } = command;
        return firstValueFrom(this.http.patch<SettingsReceipt>(this.url + '/numbering', body, options));
      }
      default: return firstValueFrom(this.http.patch<SettingsReceipt>(this.url, command, options));
    }
  }
}
