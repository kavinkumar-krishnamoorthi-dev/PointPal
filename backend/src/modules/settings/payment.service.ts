import { ConflictException, Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { SettingsAuditService } from './audit.service';
import { businessRule } from './settings.validation';
import { Group, PaymentEdit, PaymentValues } from './preferences.dto';
import { contextOf, Envelope, PaymentContext, PaymentCrypto, paymentUnavailable } from './payment-crypto.service';
import { Scope, SettingsRepository } from './settings.repository';

export type StoredPayment = Partial<Record<Group,Envelope>> & { showBank:boolean; showUpi:boolean };
type Prepared = { context:PaymentContext; group:Group; envelope:Envelope };
const groups = ['bank','upi','instructions'] as const;
const empty:StoredPayment = {showBank:false,showUpi:false};

function groupEdit(edit:Exclude<PaymentEdit,{action:'visibility'}>):{group:Group;value?:PaymentValues[Group]} {
  switch (edit.action) {
    case 'replaceBank': return {group:'bank',value:edit.bank};
    case 'replaceUpi': return {group:'upi',value:edit.upiId};
    case 'replaceInstructions': return {group:'instructions',value:edit.instructions};
    case 'removeBank': return {group:'bank'};
    case 'removeUpi': return {group:'upi'};
    case 'removeInstructions': return {group:'instructions'};
  }
}

export function paymentSummary(values:Partial<PaymentValues>, flags:StoredPayment) {
  const account = values.bank?.accountNumber;
  return {
    bankPresent:!!values.bank, upiPresent:!!values.upi, instructionsPresent:!!values.instructions,
    ...(account && account.length > 4 && {bankHint:'****'+account.slice(-4)}),
    ...(values.upi && {upiHint:'****@****'}),
    showBank:flags.showBank, showUpi:flags.showUpi,
  };
}

@Injectable()
export class PaymentService {
  constructor(private readonly repo:SettingsRepository, private readonly audit:SettingsAuditService,
    private readonly crypto:PaymentCrypto) {}

  // This runs once after the authorized receipt check, outside transaction retries.
  prepare(context:PaymentContext, edit:PaymentEdit):Prepared|undefined {
    this.crypto.active();
    if (edit.action === 'visibility') return;
    const {group,value} = groupEdit(edit);
    if (value !== undefined) return {context,group,envelope:this.crypto.seal(context,group,value)};
  }

  private async read(scope:Scope) {
    const stored = scope.seller.sealed ? await this.repo.payment(scope) : empty;
    if (!stored || typeof stored.showBank !== 'boolean' || typeof stored.showUpi !== 'boolean' ||
        Object.keys(stored).some(k=>!['showBank','showUpi',...groups].includes(k))) throw paymentUnavailable();
    const values:Partial<PaymentValues> = {};
    // Verify all present groups before revealing a hint or replacing any envelope.
    for (const group of groups) {
      if (Object.hasOwn(stored,group)) {
        const value = this.crypto.open(contextOf(scope),group,stored[group]!);
        Object.assign(values,{[group]:value});
      }
    }
    if ((stored.showBank && !values.bank) || (stored.showUpi && !values.upi)) throw paymentUnavailable();
    return {stored,values};
  }

  async summary(scope:Scope) {
    const {stored,values} = await this.read(scope);
    return paymentSummary(values,stored);
  }

  async apply(scope:Scope, edit:PaymentEdit, prepared?:Prepared) {
    const {stored,values} = await this.read(scope);
    const next:StoredPayment = {...stored};
    let event:string|undefined;
    let field:Group|undefined;
    if (edit.action === 'visibility') {
      businessRule((!edit.showBank || values.bank) && (!edit.showUpi || values.upi));
      next.showBank = edit.showBank;
      next.showUpi = edit.showUpi;
    } else {
      const {group,value} = groupEdit(edit);
      const replacing = value !== undefined;
      if (!isDeepStrictEqual(values[group],value)) {
        if (replacing) {
          if (!prepared || prepared.group !== group || !isDeepStrictEqual(prepared.context,contextOf(scope))) {
            throw new ConflictException();
          }
          next[group] = prepared.envelope;
        } else delete next[group];
        if (group === 'bank') next.showBank = false;
        if (group === 'upi') next.showUpi = false;
        event = 'settings.payment.' + group + (replacing ? '.replace' : '.remove');
        field = group;
      }
    }
    const flags = (['showBank','showUpi'] as const).filter(k=>next[k] !== stored[k]);
    const changed = !!event || flags.length > 0;
    if (changed) {
      await this.repo.revise(scope,'settings',{payment:groups.some(g=>next[g]) ? next : null},'payment');
      if (event && field) await this.audit.append(scope,event,[field]);
      if (flags.length) await this.audit.append(scope,'settings.payment.visibility',flags);
    }
    return {version:scope.seller.version+Number(changed),changed};
  }
}
