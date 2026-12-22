import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { invoiceView } from './invoice.service';
import { PaymentService } from './payment.service';
import { safeAddress } from './profile.service';
import { ReceiptService } from './receipt.service';
import { Actor, Scope, SettingsRepository } from './settings.repository';

import { fiscalLocks } from './fiscal-use';
import { financialView } from './financial.service';

@Injectable()
export class SettingsQueryService {
  constructor(private readonly repo: SettingsRepository, private readonly receipts: ReceiptService,
    private readonly payments:PaymentService) {}

  get(actor: Actor, key?: string) {
    return this.repo.run(actor,false,async scope => {
      const { db, tenantId, session, seller:s, outlet:o } = scope;
      const payment = await this.payments.summary(scope);
      const has = async (purpose: 'logo' | 'signature', _id?: Types.ObjectId) => !!_id &&
        !!await db.collection('attachments').findOne({ _id, tenantId, purpose, status:'ready' },
          { session, projection:{ _id:1 } });
      const locked = await fiscalLocks(scope);
      const receipt = key && await this.receipts.lookup(scope,key);
      return {
        version:s.version, currency:'INR', timezone:'Asia/Kolkata',
        profile:{ legalName:s.legalName, tradeName:s.tradeName, constitution:s.constitution, website:s.website,
          phone:s.phone, email:s.email, address:safeAddress(s.address) },
        registrationType:s.registrationType, gstinPresent:s.gstinPresent, registrationLocked:locked.registration,
        outlet:{ version:o.version, name:o.name, phone:o.phone, email:o.email, address:safeAddress(o.address) },
        financial:financialView(s),
        invoiceSeries:{ prefix:s.invoiceSeries, ...s.invoiceFormat, locked:locked.invoice },
        creditSeries:{ prefix:s.creditSeries, ...s.creditFormat, locked:locked.credit },
        invoice:invoiceView(s), payment,
        hasLogo:await has('logo',s.logoId), hasSignature:await has('signature',s.signatureId),
        ...(receipt ? { receipt } : {}),
      };
    });
  }
}
