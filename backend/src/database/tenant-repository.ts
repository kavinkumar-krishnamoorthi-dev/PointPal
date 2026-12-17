import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ClientSession, QueryFilter, Model, PipelineStage, Types, UpdateQuery } from 'mongoose';
import { AuthenticatedContext, isAuthenticatedContext } from '../common/authorization-policy';

type Fields = Readonly<Record<string, unknown>>;
type Policy = Readonly<{
  scope: 'tenant' | 'outlet';
  filter: readonly string[];
  write: readonly string[];
  read: readonly string[];
  references?: Readonly<Record<string, { require(actor: AuthenticatedContext, id: string, session?: ClientSession): Promise<unknown> }>>;
}>;

const protectedFields = new Set(['_id', 'tenantId', 'outletId', '__proto__', 'constructor', 'prototype']);
const fieldName = /^[A-Za-z][A-Za-z0-9_]*$/;

function objectId(id: string) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw new BadRequestException();
  return new Types.ObjectId(id);
}

function plainFields(input: Fields) {
  if (!input || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) throw new BadRequestException();
  return Object.entries(input);
}

function scalar(value: unknown) {
  return value === null || ['string', 'boolean', 'bigint'].includes(typeof value)
    || (typeof value === 'number' && Number.isFinite(value))
    || (value instanceof Date && Number.isFinite(value.getTime()))
    || value instanceof Types.ObjectId || value instanceof Types.Decimal128;
}

export class TenantRepository<T extends object> {
  private readonly policy: Policy;

  constructor(private readonly model: Model<T>, policy: Policy) {
    if (!['tenant', 'outlet'].includes(policy.scope)) throw new Error('Invalid repository scope');
    for (const field of [...policy.filter, ...policy.write, ...policy.read]) {
      if (!fieldName.test(field) || protectedFields.has(field)) throw new Error('Invalid repository policy field');
    }
    if (Object.keys(policy.references ?? {}).some(field => !policy.write.includes(field))) throw new Error('Reference must be a writable field');
    this.policy = {
      scope: policy.scope, filter: [...policy.filter], write: [...policy.write], read: [...policy.read], references: { ...policy.references },
    };
  }

  async require(actor: AuthenticatedContext, id: string, session?: ClientSession) {
    const record = await this.model.findOne(this.scoped(actor, {}, id))
      .select(this.projection()).session(session ?? null).setOptions({ useBigInt64: true }).lean();
    if (!record) throw new NotFoundException();
    return record;
  }

  list(actor: AuthenticatedContext, filter: Fields = {}, limit = 25, session?: ClientSession) {
    return this.model.find(this.scoped(actor, filter)).select(this.projection())
      .sort({ _id: 1 }).limit(this.limit(limit)).session(session ?? null).setOptions({ useBigInt64: true }).lean();
  }

  count(actor: AuthenticatedContext, filter: Fields = {}, session?: ClientSession) {
    return this.model.countDocuments(this.scoped(actor, filter)).session(session ?? null);
  }

  async create(actor: AuthenticatedContext, fields: Fields, session?: ClientSession) {
    const scope = this.scope(actor);
    const values = this.writeFields(fields);
    await this.validateReferences(actor, values, session);
    const record = await new this.model({ ...values, ...scope }).save({ session });
    const stored = record.toObject();
    const projection = this.projection();
    return Object.fromEntries(Object.entries(stored).filter(([key]) => Object.hasOwn(projection, key)));
  }

  async update(actor: AuthenticatedContext, id: string, fields: Fields, session?: ClientSession) {
    const changes = this.writeFields(fields);
    if (!Object.keys(changes).length) throw new BadRequestException();
    const scope = this.scoped(actor, {}, id);
    await this.validateReferences(actor, changes, session);
    const record = await this.model.findOneAndUpdate(scope,
      { $set: changes } as UpdateQuery<T>, { session, returnDocument: 'after', runValidators: true, useBigInt64: true })
      .select(this.projection()).lean();
    if (!record) throw new NotFoundException();
    return record;
  }

  async bulkUpdate(actor: AuthenticatedContext, changes: readonly { id: string; fields: Fields }[], session: ClientSession) {
    if (!session?.inTransaction() || !Array.isArray(changes) || !changes.length || changes.length > 100) throw new BadRequestException();
    const records = [];
    for (const change of changes) {
      if (plainFields(change).some(([key]) => key !== 'id' && key !== 'fields')) throw new BadRequestException();
      records.push(await this.update(actor, change.id, change.fields, session));
    }
    return records;
  }

  countBy(actor: AuthenticatedContext, field: string, filter: Fields = {}, session?: ClientSession) {
    if (!this.policy.read.includes(field)) throw new BadRequestException();
    return this.aggregate([
      { $match: this.scoped(actor, filter) },
      { $group: { _id: '$' + field, count: { $sum: 1 } } },
    ], session);
  }

  listWithRelated<U extends object>(
    actor: AuthenticatedContext, localIdField: string, related: TenantRepository<U>, alias: string,
    filter: Fields = {}, limit = 25, session?: ClientSession,
  ) {
    if (!this.policy.read.includes(localIdField) || !fieldName.test(alias) || protectedFields.has(alias) || this.policy.read.includes(alias)) {
      throw new BadRequestException();
    }
    return this.aggregate([
      { $match: this.scoped(actor, filter) },
      { $sort: { _id: 1 } },
      { $limit: this.limit(limit) },
      { $lookup: {
        from: related.model.collection.name,
        let: { relatedId: '$' + localIdField },
        pipeline: [
          { $match: { ...related.scope(actor), $expr: { $eq: ['$_id', '$$relatedId'] } } },
          { $project: related.projection() },
        ],
        as: alias,
      } },
      { $project: { ...this.projection(), [alias]: 1 } },
    ], session);
  }

  private aggregate(stages: PipelineStage[], session?: ClientSession) {
    const result = this.model.aggregate(stages).option({ useBigInt64: true });
    if (session) result.session(session);
    return result.exec();
  }

  private projection() {
    return Object.fromEntries(['_id', ...this.policy.read].map(key => [key, 1]));
  }

  private limit(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new BadRequestException();
    return limit;
  }

  private scope(actor: AuthenticatedContext) {
    if (!isAuthenticatedContext(actor)) throw new ForbiddenException();
    const tenantId = objectId(actor.tenantId);
    return this.policy.scope === 'outlet' ? { tenantId, outletId: objectId(actor.outletId) } : { tenantId };
  }

  private scoped(actor: AuthenticatedContext, filter: Fields, id?: string): QueryFilter<T> {
    const entries = plainFields(filter);
    if (entries.some(([key, value]) => !this.policy.filter.includes(key) || !scalar(value))) throw new BadRequestException();
    return { ...Object.fromEntries(entries), ...this.scope(actor), ...(id === undefined ? {} : { _id: objectId(id) }) } as QueryFilter<T>;
  }

  private async validateReferences(actor: AuthenticatedContext, fields: Fields, session?: ClientSession) {
    for (const [field, repository] of Object.entries(this.policy.references ?? {})) {
      if (!Object.hasOwn(fields, field) || fields[field] === null) continue;
      if (!session?.inTransaction()) throw new BadRequestException();
      const related = fields[field];
      if (typeof related !== 'string' && !(related instanceof Types.ObjectId)) throw new BadRequestException();
      await repository.require(actor, String(related), session);
    }
  }

  private writeFields(fields: Fields) {
    const entries = plainFields(fields);
    if (entries.some(([key]) => !this.policy.write.includes(key))) throw new BadRequestException();
    return Object.fromEntries(entries);
  }
}
