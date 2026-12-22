import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Types } from 'mongoose';
import { events } from '../../database/business-settings';
import { Actor, Scope, SettingsRepository } from './settings.repository';
import { AuditFilter, SettingsActivityPage, valid } from './settings.dto';

function signature(key: Buffer, body: Buffer) {
  return createHmac('sha256',key).update(body).digest();
}

// Fixed-size authenticated anchor. Resolve it again in the exact tenant and filter.
function cursor(scope: Scope, anchor: { _id: Types.ObjectId; occurredAt: Date }, action?: string) {
  const date = Buffer.alloc(8);
  date.writeBigInt64BE(BigInt(+anchor.occurredAt));
  const body = Buffer.concat([anchor._id.id, date, Buffer.from(action ?? '')]);
  return Buffer.concat([body, signature(scope.keys.cursor,body)]).toString('base64url');
}

@Injectable()
export class SettingsAuditService {
  constructor(private readonly repo: SettingsRepository) {}

  async append(scope: Scope, action: string, fields: string[], relatedId?: Types.ObjectId) {
    const { db, session, tenantId, actorId, seller, actor } = scope;
    const outlet = action === 'settings.outlet.update';
    if (!Object.hasOwn(events,action)) throw new BadRequestException();
    if (!fields.length || fields.some(k => !events[action].includes(k))) throw new BadRequestException();
    const now = new Date();
    await db.collection('auditLogs').insertOne({ tenantId, actorId, domain:'settings', action, changedFields:fields,
      targetType:relatedId ? (/^settings\.(logo|signature)\./.test(action) ? 'attachment' : 'taxRate')
        : outlet ? 'outlet' : 'settings', targetId:relatedId ?? (outlet ? scope.outlet._id : seller._id),
      ...(outlet ? { outletId:scope.outlet._id } : {}), correlationId:actor.correlationId,
      settingsVersion:seller.version+1, createdAt:now, occurredAt:now }, { session });
  }

  page(actor: Actor, filter: AuditFilter): Promise<SettingsActivityPage> {
    return this.repo.run(actor,false,async scope => {
      const { db, session, tenantId, seller } = scope;
      const collection = db.collection('auditLogs');
      const { action, limit } = filter;
      const match = { tenantId, domain:'settings', ...(action ? { action } : {}) };
      let seek = {};
      if (filter.cursor) {
        const raw = Buffer.from(filter.cursor,'base64url');
        valid(raw.length >= 52 && raw.toString('base64url') === filter.cursor);
        const body = raw.subarray(0,-32);
        valid(timingSafeEqual(signature(scope.keys.cursor,body),raw.subarray(-32)));
        valid(body.subarray(20).toString() === (action ?? ''));
        const _id = new Types.ObjectId(body.subarray(0,12));
        const occurredAt = new Date(Number(body.readBigInt64BE(12)));
        if (!await collection.findOne({ ...match, _id, occurredAt }, { session, projection:{ _id:1 } })) {
          throw new NotFoundException();
        }
        seek = { $or:[{ occurredAt:{ $lt:occurredAt } }, { occurredAt, _id:{ $lt:_id } }] };
      }
      const rows = await collection.find({ ...match, ...seek }, { session, hint:'bs006_activity',
        projection:{ action:1, actorId:1, outletId:1, occurredAt:1, changedFields:1, settingsVersion:1 } })
        .sort({ occurredAt:-1, _id:-1 }).limit(limit+1).toArray();
      const items = rows.slice(0,limit).map(row => {
        if (!Object.hasOwn(events,row.action) || !row.changedFields.every((k:string) => events[row.action].includes(k))) {
          throw new Error('Invalid audit summary');
        }
        return { action:row.action, actorId:String(row.actorId), occurredAt:row.occurredAt.toISOString(),
          ...(row.outletId ? { outletId:String(row.outletId) } : {}), version:row.settingsVersion, changedFields:row.changedFields };
      });
      const last = rows[limit-1];
      return { version:seller.version, items, ...(rows.length > limit ? {
        nextCursor:cursor(scope,{ _id:last._id, occurredAt:last.occurredAt },action) } : {}) };
    });
  }
}
