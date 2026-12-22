import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mongo, Types } from 'mongoose';
import { SettingsAuditService } from './audit.service';
import { businessRule, valid } from './settings.dto';
import { Actor, Scope, SettingsRepository } from './settings.repository';
import { CreateRate, percentage, RateFilter, RetireRate } from './tax-rate.dto';

const india = new Intl.DateTimeFormat('en-CA',{ timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' });
export function indiaDay(now = new Date()) {
  return india.format(now);
}

interface Interval { effectiveFrom: string; effectiveTo?: string }
export function lifecycle(row: Interval, date: string) {
  if (date < row.effectiveFrom) return 'scheduled';
  return row.effectiveTo && row.effectiveTo <= date ? 'inactive' : 'active';
}

function statusFilter(status: RateFilter['status'], date: string) {
  switch (status) {
    case 'scheduled': return { effectiveFrom:{ $gt:date } };
    case 'inactive': return { effectiveTo:{ $lte:date } };
    case 'active': return { effectiveFrom:{ $lte:date },
      $or:[{ effectiveTo:{ $exists:false } }, { effectiveTo:{ $gt:date } }] };
    default: return {};
  }
}

function signature(key: Buffer, body: Buffer) {
  return createHmac('sha256',key).update('settings.tax.timeline.v1').update(body).digest();
}

// Keep the original India date across midnight when the first request omitted asOf.
function anchor(filter: RateFilter, key: Buffer) {
  if (!filter.cursor) return;
  const raw = Buffer.from(filter.cursor,'base64url');
  valid(raw.length >= 64 && raw.toString('base64url') === filter.cursor);
  const body = raw.subarray(0,-32);
  valid(timingSafeEqual(signature(key,body),raw.subarray(-32)));
  const date = body.subarray(22,32).toString();
  valid((filter.asOf === undefined || filter.asOf === date) &&
    body.subarray(32).toString() === filterKey(filter));
  return { _id:new Types.ObjectId(body.subarray(0,12)), effectiveFrom:body.subarray(12,22).toString(), date };
}
const filterKey = (f: RateFilter) => (f.status ?? '') + '|' + (f.categoryId ?? '');

type RateRow = Interval & {
  _id: Types.ObjectId; tenantId: Types.ObjectId; version: number; categoryId: Types.ObjectId;
  categoryName: string; rate: Types.Decimal128; treatment: CreateRate['treatment']; sourceRef: string;
  createdAt: Date; updatedAt: Date;
};

@Injectable()
export class TaxRateService {
  constructor(private readonly repo: SettingsRepository, private readonly audit: SettingsAuditService) {}

  page(actor: Actor, filter: RateFilter) {
    return this.repo.run(actor,false,async ({ db, session, seller, tenantId, keys }) => {
      const rates = db.collection<RateRow>('taxRates');
      const from = anchor(filter,keys.cursor);
      const date = from?.date ?? filter.asOf ?? indiaDay();
      const match = { tenantId, ...statusFilter(filter.status,date),
        ...(filter.categoryId ? { categoryId:new Types.ObjectId(filter.categoryId) } : {}) };
      let query: mongo.Filter<RateRow> = match;
      if (from) {
        const { _id, effectiveFrom } = from;
        if (!await rates.findOne({ ...match, _id, effectiveFrom }, { session, projection:{ _id:1 } })) {
          throw new NotFoundException();
        }
        query = { $and:[match, { $or:[{ effectiveFrom:{ $lt:effectiveFrom } }, { effectiveFrom, _id:{ $lt:_id } }] }] };
      }
      const rows = await rates.find(query, { session, hint:'bs006_tax_timeline' })
        .sort({ effectiveFrom:-1, _id:-1 }).limit(filter.limit+1).toArray();
      const items = rows.slice(0,filter.limit).map(row => ({
        id:String(row._id), version:row.version, categoryId:String(row.categoryId), categoryName:row.categoryName,
        rate:percentage(row.rate.toString()), treatment:row.treatment, effectiveFrom:row.effectiveFrom,
        ...(row.effectiveTo ? { effectiveTo:row.effectiveTo } : {}), sourceRef:row.sourceRef, status:lifecycle(row,date),
      }));
      if (rows.length <= filter.limit) return { version:seller.version, items };
      const last = rows[filter.limit-1];
      const body = Buffer.concat([last._id.id, Buffer.from(last.effectiveFrom + date + filterKey(filter))]);
      return { version:seller.version, items,
        nextCursor:Buffer.concat([body,signature(keys.cursor,body)]).toString('base64url') };
    });
  }

  private async close({ db, session, tenantId }: Scope, command: Exclude<CreateRate,{ section:'newRate' }> | RetireRate,
    today: string) {
    const rates = db.collection<RateRow>('taxRates');
    const retire = command.section === 'retire';
    const target = retire ? { _id:new Types.ObjectId(command.id) } : { categoryId:new Types.ObjectId(command.categoryId) };
    const row = await rates.findOne({ tenantId, ...target }, { session, sort:{ effectiveFrom:-1 } });
    if (!row) throw new NotFoundException();
    if (row.effectiveTo || row.version !== command.rateVersion || row.version >= Number.MAX_SAFE_INTEGER) {
      throw new ConflictException();
    }
    const effectiveTo = retire ? command.effectiveTo : command.effectiveFrom;
    if (effectiveTo <= row.effectiveFrom) throw new ConflictException();
    businessRule(effectiveTo > today);
    const overlap = await rates.findOne({ tenantId, categoryId:row.categoryId, _id:{ $ne:row._id },
      $or:[{ effectiveTo:{ $exists:false } }, { effectiveTo:{ $gt:row.effectiveFrom } }] },
      { session, projection:{ _id:1 } });
    if (overlap) throw new ConflictException();
    const result = await rates.updateOne({ tenantId, _id:row._id, version:command.rateVersion, effectiveTo:{ $exists:false } },
      { $set:{ effectiveTo, updatedAt:new Date() }, $inc:{ version:1 } }, { session });
    if (result.matchedCount !== 1) throw new ConflictException();
    return row;
  }

  async apply(scope: Scope, command: CreateRate | RetireRate) {
    const { db, session, tenantId, seller } = scope;
    businessRule(seller.registrationType === 'regular');
    const today = indiaDay();
    // Serialize all category writes against the same Settings version.
    await this.repo.revise(scope,'settings',{});
    let resultId: Types.ObjectId, rateVersion: number, action: string, fields: string[];
    if (command.section === 'retire') {
      const row = await this.close(scope,command,today);
      resultId = row._id;
      rateVersion = row.version+1;
      action = 'settings.tax.retire';
      fields = ['effectiveTo'];
    } else {
      businessRule(command.effectiveFrom >= today);
      const category = command.section === 'newRate'
        ? { categoryId:new Types.ObjectId(), categoryName:command.categoryName }
        : await this.close(scope,command,today);
      const now = new Date();
      resultId = new Types.ObjectId();
      rateVersion = 1;
      await db.collection<RateRow>('taxRates').insertOne({
        _id:resultId, tenantId, categoryId:category.categoryId, categoryName:category.categoryName,
        treatment:command.treatment, rate:Types.Decimal128.fromString(command.rate), effectiveFrom:command.effectiveFrom,
        sourceRef:command.sourceRef, version:rateVersion, createdAt:now, updatedAt:now,
      }, { session });
      action = command.section === 'newRate' ? 'settings.tax.create' : 'settings.tax.supersede';
      fields = ['categoryId','treatment','rate','effectiveFrom','sourceRef'];
      if (command.section === 'successor') fields.push('effectiveTo');
    }
    await this.audit.append(scope,action,fields,resultId);
    await this.audit.append(scope,'settings.tax.update',fields);
    return { version:seller.version+1, changed:true, resultId:String(resultId), rateVersion };
  }
}
