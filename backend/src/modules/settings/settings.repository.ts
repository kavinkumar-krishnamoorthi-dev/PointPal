import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ConfigType } from '@nestjs/config';
import { ClientSession, Connection, Model, mongo, Types } from 'mongoose';
import { AuthenticatedContext, Permission, requireBusinessOnboarding, requirePermissions } from '../../common/authorization-policy';
import { DatabaseUnavailable } from '../../common/failure-diagnostics';
import { pointpalConfig } from '../../config/provider';
import { events } from '../../database/business-settings';
import { Transactions } from '../../database/database.module';
import { inspect, book, migrationId } from '../../database/migrations/incremental/manifest';
import { TenantRepository } from '../../database/tenant-repository';
import { SessionService } from '../auth/session.service';
import { fiscalMatch } from './fiscal-use';
import { Address, FinancialPreferences } from './settings.dto';
import type { Format } from './numbering';
import type { StoredPayment } from './payment.service';

export type Actor = AuthenticatedContext;
export type Seller = Partial<FinancialPreferences> & {
  _id: Types.ObjectId; version: number; legalName: string; tradeName?: string; phone?: string; email?: string;
  constitution?: string; website?: string; address: Address; registrationType: 'regular' | 'unregistered';
  gstinPresent: boolean; sealed: boolean; firstFiscalUseAt?: Date; logoId?: Types.ObjectId; signatureId?: Types.ObjectId;
  defaultPriceTier: 'retail' | 'wholesale'; stateCode: string; registrationRevision?: number; fiscalFence?: number;
  invoiceSeries: string; creditSeries: string; invoiceFormat?: Format; creditFormat?: Format; terms?: string;
  template: { templateId: string; terms?: string; footer?: string; showLogo?: boolean; showSignature?: boolean;
    showContact?: boolean; amountInWords?: boolean };
};
export type Outlet = { _id: Types.ObjectId; active: boolean; version: number; name: string; address: Address; phone?: string; email?: string };
export type Scope = { actor: Actor; tenantId: Types.ObjectId; actorId: Types.ObjectId; db: mongo.Db;
  session: ClientSession; seller: Seller; outlet: Outlet; keys: NonNullable<ConfigType<typeof pointpalConfig>['settings']> };

@Injectable()
export class SettingsRepository {
  private readonly outlets: TenantRepository<Outlet>;
  constructor(@InjectConnection() private readonly connection: Connection,
    @InjectModel('outlets') outlets: Model<Outlet>,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    private readonly transactions: Transactions, private readonly sessions: SessionService) {
    this.outlets = new TenantRepository(outlets, { scope:'tenant', filter:[], write:[],
      read:['name','address','phone','email','version','active'] });
  }

  async run<T>(actor: Actor, write: boolean, work: (scope: Scope) => Promise<T>) {
    requirePermissions(actor, { scope:'business', required:[write ? Permission.SettingsWrite : Permission.SettingsRead] });
    requireBusinessOnboarding(actor);
    const db = this.connection.db, keys = this.config.settings;
    if (!db || !keys || this.connection.readyState !== 1) throw new DatabaseUnavailable();
    // Maintenance holds writers during DDL. Never infer readiness from a ledger count alone.
    try {
      if (!(await inspect(db)).done) throw new DatabaseUnavailable();
    } catch { throw new DatabaseUnavailable(); }
    return this.transactions.run(async session => {
      // Start the snapshot at authorization. Future outlet lifecycle writers must
      // contend on the same tenant and revoke sessions within their transaction.
      const principal = write ? await this.sessions.authorizeWrite(actor, session)
        : (await this.sessions.authorizeCurrent(actor, session)).principal;
      if (principal.onboardingStatus !== 'complete') throw new DatabaseUnavailable();
      const terminal = await book(db).findOne({ _id:migrationId }, { session });
      if (!(terminal?.appliedAt instanceof Date) || Object.keys(terminal).length !== 2) throw new DatabaseUnavailable();
      const tenantId = new Types.ObjectId(actor.tenantId);
      const outlet = await this.outlets.require(actor, actor.outletId, session);
      const seller = await db.collection('settings').aggregate<Seller>([
        { $match:{ tenantId } },
        { $project:{ version:1, legalName:1, tradeName:1, phone:1, email:1, constitution:1, website:1, address:1,
          registrationType:1, stateCode:1, registrationRevision:1, fiscalFence:1, firstFiscalUseAt:1, logoId:1, signatureId:1, defaultPriceTier:1, dateFormat:1,
          indianGrouping:1, priceMode:1, invoiceSeries:1, creditSeries:1, invoiceFormat:1, creditFormat:1,
          terms:1, template:1, gstinPresent:{ $eq:[{ $type:'$gstin' },'string'] },
          sealed:{ $ne:[{ $type:'$payment' },'missing'] } } },
      ], { session }).next();
      if (!seller || !outlet.active) throw new NotFoundException();
      return work({ actor, tenantId, actorId:new Types.ObjectId(actor.userId), db, session, seller, outlet, keys });
    });
  }

  async payment({db,tenantId,seller,session}:Scope) {
    const row = await db.collection<{payment:StoredPayment}>('settings').findOne(
      {tenantId,_id:seller._id,version:seller.version},{session,projection:{payment:1,_id:0}});
    return row?.payment;
  }

  async revise(scope: Scope, kind: 'settings' | 'outlets', delta: Record<string, unknown>,
    section: 'profile' | 'financial' | 'registration' | 'numbering' | 'invoice' | 'payment' = 'profile') {
    const { db, session, seller, outlet, tenantId } = scope;
    const target = kind === 'settings' ? seller : outlet;
    if (target.version >= Number.MAX_SAFE_INTEGER) throw new ConflictException();
    const set: mongo.Document = { updatedAt:new Date() }, unset: mongo.Document = {};
    const allow = kind === 'outlets' ? events['settings.outlet.update'] : section === 'registration'
      ? [...events['settings.registration.change'], 'priceMode', 'registrationRevision']
      : section === 'numbering' ? ['invoiceSeries','creditSeries','invoiceFormat','creditFormat']
      : section === 'invoice' ? ['template','terms']
      : section === 'payment' ? ['payment']
      : events['settings.' + section + '.update'];
    for (const [field,value] of Object.entries(delta)) {
      if (!allow.includes(field)) throw new ConflictException();
      if (value === null) unset[field] = '';
      else set[field] = value;
    }
    const fenced = section === 'registration' || section === 'numbering';
    const result = await db.collection(kind).updateOne({ tenantId, _id:target._id, version:target.version,
      ...(kind === 'outlets' ? { active:true } : fenced ? fiscalMatch(scope) : {}) },
      { $set:set, $unset:unset, $inc:{ version:1 } }, { session });
    if (result.matchedCount !== 1) throw new ConflictException();
  }
}
