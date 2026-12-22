import { ConflictException, Injectable } from '@nestjs/common';
import { mongo } from 'mongoose';
import { Permission, requirePermissions } from '../../common/authorization-policy';
import { contextOf } from './payment-crypto.service';
import { PaymentService } from './payment.service';
import { InvoiceService } from './invoice.service';
import { Protection, SettingsVerificationService } from '../auth/settings-verification.service';
import { SettingsAuditService } from './audit.service';
import { OutletService } from './outlet.service';
import { ProfileService } from './profile.service';
import { FinancialService } from './financial.service';
import type { Numbering } from './numbering';
import { NumberingService } from './numbering.service';
import { RegistrationService } from './registration.service';
import { TaxRateService } from './tax-rate.service';
import { CreateRate, RetireRate } from './tax-rate.dto';
import { fingerprint, Mutation, ReceiptService } from './receipt.service';
import { parseChange, receiptKey, SettingsReceipt } from './settings.dto';
import { Actor, Scope, SettingsRepository } from './settings.repository';

@Injectable()
export class SettingsMutationService {
  constructor(private readonly repo: SettingsRepository, private readonly profiles: ProfileService,
    private readonly outlets: OutletService, private readonly audit: SettingsAuditService,
    private readonly financial: FinancialService, private readonly registration: RegistrationService,
    private readonly numbering: NumberingService,
    private readonly invoices:InvoiceService, private readonly payments:PaymentService,
    private readonly rates: TaxRateService, private readonly receipts: ReceiptService, private readonly verification: SettingsVerificationService) {}

  execute(actor: Actor, rawKey: unknown, body: unknown, proof?: Protection|string) {
    const command = parseChange(body);
    // Purpose is bound by the handler. A prior committed intent can be reconciled without the proof.
    const signature = command.section === 'invoice' && command.changes.showSignature !== undefined;
    if (signature) requirePermissions(actor,{scope:'business',required:[Permission.SignatureWrite]});
    const purpose = signature ? 'signatureWrite' : command.section === 'registration' || command.section === 'payment'
      ? command.section : undefined;
    const protection = purpose ? {purpose,grant:typeof proof === 'string' ? proof : proof?.grant ?? ''}
      : typeof proof === 'object' ? proof : undefined;
    return this.commit(actor,receiptKey(rawKey),command,protection);
  }

  configureNumbering(actor: Actor, rawKey: unknown, command: Numbering, grant: string) {
    return this.commit(actor,receiptKey(rawKey),command,{ purpose:'numbering', grant });
  }

  rate(actor: Actor, rawKey: unknown, command: CreateRate | RetireRate) {
    return this.commit(actor,receiptKey(rawKey),command);
  }

  private async apply(scope: Scope, command: Mutation, prepared?:ReturnType<PaymentService['prepare']>): Promise<SettingsReceipt> {
    if (command.section === 'invoice') return this.invoices.apply(scope,command);
    if (command.section === 'payment') return this.payments.apply(scope,command.changes,prepared);
    if (command.section === 'numbering') return this.numbering.apply(scope,command);
    if (command.section === 'registration') return this.registration.apply(scope,command);
    if (command.section === 'newRate' || command.section === 'successor' || command.section === 'retire') {
      return this.rates.apply(scope,command);
    }
    const editOutlet = command.section === 'outlet';
    const delta = editOutlet ? this.outlets.changes(scope,command) : command.section === 'financial'
      ? this.financial.changes(scope.seller,command) : this.profiles.changes(scope,command);
    const fields = Object.keys(delta);
    const changed = fields.length > 0;
    if (changed) {
      await this.repo.revise(scope,'settings',editOutlet ? {} : delta,editOutlet ? 'profile' : command.section);
      if (editOutlet) await this.repo.revise(scope,'outlets',delta);
      await this.audit.append(scope,'settings.' + command.section + '.update',fields);
    }
    return { version:scope.seller.version+Number(changed), changed,
      ...(editOutlet ? { outletVersion:scope.outlet.version+Number(changed) } : {}) };
  }

  private async commit(actor: Actor, key: string, command: Mutation, protection?: Protection): Promise<SettingsReceipt> {
    const hash = (scope: Scope) => fingerprint(scope.keys.receipt,actor.userId,actor.tenantId,command,protection?.purpose);
    const replay = () => this.repo.run(actor,false,scope => this.receipts.lookup(scope,key,hash(scope)));
    const initial = await this.repo.run(actor,false,async scope => {
      const prior = await this.receipts.lookup(scope,key,hash(scope));
      if (!prior && command.section === 'payment') {
        if (scope.seller.version !== command.version) throw new ConflictException();
        await this.verification.check(scope,protection!);
      }
      return { prior,context:contextOf(scope) };
    });
    if (initial.prior) return initial.prior;
    const prepared = command.section === 'payment' ? this.payments.prepare(initial.context,command.changes) : undefined;
    try {
      return await this.repo.run(actor,true,async scope => {
        const digest = hash(scope);
        const previous = await this.receipts.lookup(scope,key,digest);
        if (previous) return previous;
        const { seller, outlet } = scope;
        if (seller.version !== command.version || ('outletVersion' in command && outlet.version !== command.outletVersion)) {
          throw new ConflictException();
        }
        if (protection) await this.verification.consume(scope,protection);
        const result = await this.apply(scope,command,prepared);
        const created = command.section === 'newRate' || command.section === 'successor';
        await this.receipts.record(scope,key,digest,result,created ? 201 : 200);
        return result;
      });
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        const winner = await replay();
        if (winner) return winner;
        throw new ConflictException();
      }
      throw error;
    }
  }
}
