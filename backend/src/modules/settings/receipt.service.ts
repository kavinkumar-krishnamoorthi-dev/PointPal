import { Types } from 'mongoose';
import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { SettingsError } from '../../common/http';
import { SettingsChange, SettingsReceipt } from './settings.dto';
import { Scope } from './settings.repository';

import type { CreateRate, RetireRate } from './tax-rate.dto';
import type { Numbering } from './numbering';

export type Mutation = SettingsChange | Numbering | CreateRate | RetireRate;

export type AssetCommand = { section:'asset'; kind:'logo'|'signature'; version:number; original?:string };

export function fingerprint(key: Buffer, actor: string, tenant: string, command: Mutation | AssetCommand, purpose?: string) {
  const create = command.section === 'newRate' || command.section === 'successor';
  const resource = command.section === 'asset' ? '/assets/' + command.kind
    : command.section === 'numbering' ? '/numbering' : create ? '/tax-rates'
    : command.section === 'retire' ? '/tax-rates/' + command.id : '';
  const path = '/api/v1/settings' + resource;
  const method = command.section === 'asset' ? (command.original ? 'PUT' : 'DELETE') : create ? 'POST' : 'PATCH';
  const intent = { actor, tenant, method, path, command, purpose };
  const canonical = JSON.stringify(intent, (_,value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k,value[k]])) : value);
  return createHmac('sha256', key).update(canonical,'utf8').digest('hex');
}

@Injectable()
export class ReceiptService {
  async lookup(scope: Scope, key: string, hash?: string): Promise<SettingsReceipt | undefined> {
    const { db, session, tenantId, actorId, keys } = scope;
    const row = await db.collection('idempotencyKeys').findOne({ tenantId, operation:'settings.v1', key }, { session });
    if (!row) return;
    if (!actorId.equals(row.actorId) || (hash && (keys.kid !== row.digestKeyId ||
      !timingSafeEqual(Buffer.from(hash,'hex'), Buffer.from(row.requestHash,'hex'))))) {
      throw new SettingsError('IDEMPOTENCY_CONFLICT');
    }
    return { version:row.settingsVersion, changed:row.changed,
      ...(row.outletVersion ? { outletVersion:row.outletVersion } : {}),
      ...(row.rateVersion ? { rateVersion:row.rateVersion, resultId:String(row.resultId) } : {}) };
  }

  async record(scope: Scope, key: string, requestHash: string, result: SettingsReceipt, responseCode = 200) {
    const { db, session, tenantId, actorId, seller, keys } = scope;
    await db.collection('idempotencyKeys').insertOne({ tenantId, actorId, operation:'settings.v1', key, requestHash,
      digestKeyId:keys.kid, createdAt:new Date(), resultId:result.resultId ? new Types.ObjectId(result.resultId) : seller._id, responseCode,
      ...(result.rateVersion ? { rateVersion:result.rateVersion } : {}),
      settingsVersion:result.version, changed:result.changed,
      ...(result.outletVersion ? { outletVersion:result.outletVersion } : {}) }, { session });
  }
}
