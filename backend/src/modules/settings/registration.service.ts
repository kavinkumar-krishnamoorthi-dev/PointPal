import { ConflictException, Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { GSTIN } from '../auth/onboarding-rules';
import { SettingsAuditService } from './audit.service';
import { fiscalLocks } from './fiscal-use';
import { safeAddress } from './profile.service';
import { RegistrationChange } from './settings.dto';
import { Scope, SettingsRepository } from './settings.repository';

@Injectable()
export class RegistrationService {
  constructor(private readonly repo: SettingsRepository, private readonly audit: SettingsAuditService) {}

  async apply(scope: Scope, { changes }: RegistrationChange) {
    const { seller, outlet, db, tenantId, session } = scope;
    const { registrationType, address, outletAddress, gstin } = changes;
    // Only this protected comparison needs the current GSTIN. Never include it in the owner view.
    const prior = await db.collection('settings').findOne({ tenantId, _id:seller._id, version:seller.version },
      { session, projection:{ gstin:1 } });
    if (!prior || seller.stateCode !== seller.address.stateCode ||
        (seller.registrationType === 'regular'
          ? typeof prior.gstin !== 'string' || !GSTIN.test(prior.gstin) || !prior.gstin.startsWith(seller.stateCode)
          : seller.registrationType !== 'unregistered' || prior.gstin !== undefined)) throw new ConflictException();

    // A change to the embedded entity identifier requires manual review.
    if (prior.gstin && gstin && prior.gstin.slice(2,12) !== gstin.slice(2,12)) throw new ConflictException();
    const delta: Record<string, unknown> = {};
    if (registrationType !== seller.registrationType) delta.registrationType = registrationType;
    if (prior.gstin !== gstin) delta.gstin = gstin ?? null;
    if (address.stateCode !== seller.stateCode) delta.stateCode = address.stateCode;
    const protectedChange = Object.keys(delta).length > 0 || outlet.address.stateCode !== outletAddress.stateCode;
    if (!isDeepStrictEqual(safeAddress(seller.address),address)) delta.address = address;
    const outletChanged = !isDeepStrictEqual(safeAddress(outlet.address),outletAddress);
    const fields = Object.keys(delta);
    const clearMode = registrationType === 'unregistered' && seller.priceMode !== undefined;
    const changed = !!fields.length || outletChanged || clearMode;
    if (protectedChange) {
      const revision = seller.registrationRevision ?? 1;
      if (revision >= Number.MAX_SAFE_INTEGER || (await fiscalLocks(scope)).registration) throw new ConflictException();
      delta.registrationRevision = revision + 1;
    }
    if (clearMode) delta.priceMode = null;
    if (changed) {
      await this.repo.revise(scope,'settings',delta,'registration');
      if (outletChanged) await this.repo.revise(scope,'outlets',{ address:outletAddress });
      if (fields.length || protectedChange) {
        await this.audit.append(scope,'settings.registration.change',fields.length ? fields : ['address']);
      }
      if (outletChanged) await this.audit.append(scope,'settings.outlet.update',['address']);
      if (clearMode) await this.audit.append(scope,'settings.financial.update',['priceMode']);
    }
    return { changed, version:seller.version + Number(changed), outletVersion:outlet.version + Number(outletChanged) };
  }
}
