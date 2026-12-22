import { ConflictException, Injectable } from '@nestjs/common';
import { AssetRepository } from './asset.repository';
import { SettingsAuditService } from './audit.service';
import { InvoiceChange } from './preferences.dto';
import { plainText } from '../../common/invoice-text';
import { businessRule } from './settings.validation';
import { Scope, Seller, SettingsRepository } from './settings.repository';

const presets = {
  'standard-a4':{templateId:'standard-a4',version:'1',paper:'A4'},
  'thermal-80':{templateId:'thermal-80',version:'1',paper:'thermal'},
} as const;

export function invoiceView(seller:Seller) {
  const t = seller.template;
  const terms = seller.terms ?? t?.terms;
  if (seller.terms !== undefined && t?.terms !== undefined && t.terms !== seller.terms) throw new ConflictException();
  // Screen legacy text without silently shortening or rewriting existing values.
  try {
    for (const value of [terms,t?.footer]) {
      if (value !== undefined) plainText(value,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,true);
    }
  } catch { throw new ConflictException(); }
  return {
    template:t?.templateId ?? 'standard-a4',showLogo:t?.showLogo ?? false,showContact:t?.showContact ?? false,
    showSignature:t?.showSignature ?? false,amountInWords:t?.amountInWords ?? false,terms,footer:t?.footer,
  };
}

@Injectable()
export class InvoiceService {
  constructor(private readonly repo:SettingsRepository, private readonly audit:SettingsAuditService,
    private readonly assets:AssetRepository) {}

  async apply(scope:Scope, {changes}:InvoiceChange) {
    const before = invoiceView(scope.seller);
    const template = {...(scope.seller.template ?? presets['standard-a4'])};
    const delta:Record<string,unknown> = {};
    const fields:string[] = [];
    if (changes.template && changes.template !== before.template) {
      Object.assign(template,presets[changes.template]);
      fields.push('template');
    }
    for (const flag of ['showLogo','showSignature','showContact','amountInWords'] as const) {
      const value = changes[flag];
      if (value === undefined) continue;
      if (value && (flag === 'showLogo' || flag === 'showSignature')) {
        businessRule(await this.assets.current(scope,flag === 'showLogo' ? 'logo' : 'signature'));
      }
      if (before[flag] !== value) {
        template[flag] = value;
        fields.push(flag);
      }
    }
    if (changes.footer !== undefined && changes.footer !== (before.footer ?? null)) {
      if (changes.footer === null) delete template.footer;
      else template.footer = changes.footer;
      fields.push('footer');
    }
    if (changes.terms !== undefined && changes.terms !== (before.terms ?? null)) {
      delete template.terms;
      delta.terms = changes.terms;
      fields.push('terms');
    }
    const changed = fields.length > 0;
    if (changed) {
      delta.template = template;
      await this.repo.revise(scope,'settings',delta,'invoice');
      await this.audit.append(scope,'settings.invoice.update',fields);
      if (fields.includes('template')) await this.audit.append(scope,'settings.template.change',['template']);
    }
    return {version:scope.seller.version+Number(changed),changed};
  }
}
