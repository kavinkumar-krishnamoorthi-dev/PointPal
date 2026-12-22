import { ConflictException, ForbiddenException, Injectable, InternalServerErrorException, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ClientSession, Model, Types } from 'mongoose';
import { AuthenticatedContext, isAuthenticatedContext, Permission, requirePermissions } from '../../common/authorization-policy';
import { SessionService } from './session.service';
import { Transactions } from '../../database/database.module';
import { validateCompletedOnboarding } from '../../database/migrations/migrate';
import { OnboardingCompletionDto } from './registration.dto';
import { GSTIN, PIN, STATE_OPTIONS } from './onboarding-rules';
import { STANDARD_A4 } from './signup.service';
import { plainText } from '../../common/invoice-text';

type Tenant = { ownerId: Types.ObjectId; status: string; onboardingStatus: 'incomplete' | 'complete'; version: number };
type Prefill = Partial<Pick<OnboardingCompletionDto,
  'legalName' | 'phone' | 'registrationType' | 'gstin' | 'invoiceSeries' | 'creditSeries' | 'defaultPriceTier'>>;
type Settings = { tenantId: Types.ObjectId; version: number; address?: Partial<OnboardingCompletionDto['address']> } & Prefill;
type Owner = { name: string; email: string };
type Outlet = { tenantId: Types.ObjectId; active: boolean; version: number; name: string; address?: Partial<OnboardingCompletionDto['address']> };

function prefillAddress(address?: Settings['address']) {
  if (!address) return undefined;
  const { line1, line2, city, stateCode, postalCode, country } = address;
  return { line1, line2, city, stateCode, postalCode, country };
}

export function onboardingFields(raw: OnboardingCompletionDto) {
  if (!raw?.template || Array.isArray(raw.template) ||
    Object.keys(raw.template).some(k => !['templateId','version','paper','terms'].includes(k))) {
    throw new UnprocessableEntityException();
  }
  const input = plainToInstance(OnboardingCompletionDto, raw);
  if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) throw new UnprocessableEntityException();
  const { registrationType, gstin, stateCode, address, outletAddress, template, phone } = input;
  if (stateCode !== address.stateCode || !PIN.test(address.postalCode) || !PIN.test(outletAddress.postalCode)
    || (registrationType === 'unregistered' && gstin !== undefined)
    || (registrationType === 'regular' && (!gstin || !GSTIN.test(gstin) || !gstin.startsWith(stateCode)))
    || template.templateId !== STANDARD_A4.templateId || template.version !== STANDARD_A4.version
    || template.paper !== STANDARD_A4.paper) {
    throw new UnprocessableEntityException();
  }
  return {
    version: input.version,
    outletAddress: prefillAddress(outletAddress)!,
    settings: {
      legalName: input.legalName, address: prefillAddress(address)!, stateCode, registrationType,
      template: { ...STANDARD_A4, ...(template.terms === undefined ? {} : { terms:plainText(template.terms,1500,20,true) }) },
      invoiceSeries: input.invoiceSeries, creditSeries: input.creditSeries, defaultPriceTier: input.defaultPriceTier,
      ...(gstin === undefined ? {} : { gstin }), ...(phone === undefined ? {} : { phone }),
    },
  };
}

@Injectable()
export class OnboardingService {
  constructor(
    private readonly transactions: Transactions,
    @InjectModel('tenants') private readonly tenants: Model<Tenant>,
    private readonly sessions: SessionService,
    @InjectModel('outlets') private readonly outlets: Model<Outlet>,
    @InjectModel('settings') private readonly settings: Model<Settings>,
    @InjectModel('users') private readonly users: Model<Owner>,
    @InjectModel('auditLogs') private readonly audit: Model<unknown>,
  ) {}

  async status(actor: AuthenticatedContext) {
    requirePermissions(actor, { scope: 'account', required: [Permission.AuthOnboardingRead] });
    return this.transactions.run(async session => {
      const tenant = await this.loadAuthorizedTenant(actor, session);
      const status = { onboardingStatus: tenant.onboardingStatus, version: tenant.version };
      if (tenant.onboardingStatus === 'complete') return status;
      const settings = await this.settings.findOne({ tenantId: tenant._id }).session(session).lean();
      const outlet = await this.outlets.findOne({ _id: actor.outletId, tenantId: tenant._id, active: true }).session(session).lean();
      const owner = await this.users.findById(tenant.ownerId).select('name email').session(session).lean();
      if (!settings || !outlet || !owner) throw new InternalServerErrorException();
      const { legalName, phone, registrationType, gstin, invoiceSeries, creditSeries, defaultPriceTier } = settings;
      return { ...status, setup: {
        legalName, phone, registrationType, gstin, invoiceSeries, creditSeries, defaultPriceTier,
        address: prefillAddress(settings.address), outletAddress: prefillAddress(outlet.address), outletName: outlet.name,
        owner: { name: owner.name, email: owner.email }, states: STATE_OPTIONS,
      } };
    });
  }

  async complete(actor: AuthenticatedContext, raw: OnboardingCompletionDto) {
    requirePermissions(actor, { scope: 'account', required: [Permission.AuthOnboardingComplete] });
    return this.transactions.run(async session => {
      await this.sessions.authorizeWrite(actor, session);
      const tenant = await this.loadAuthorizedTenant(actor, session);
      const { version, outletAddress, settings: settingsFields } = onboardingFields(raw);
      if (tenant.onboardingStatus !== 'incomplete' || tenant.version !== version) throw new ConflictException();

      const tenantId = tenant._id;
      const currentSettings = await this.settings.findOne({ tenantId }).session(session).lean();
      const outlets = await this.outlets.find({ tenantId, active: true }).limit(2).session(session).lean();
      if (!currentSettings || outlets.length !== 1) throw new ConflictException();
      const outlet = outlets[0];
      if (!outlet._id.equals(actor.outletId)) throw new ForbiddenException();

      const savedSettings = await this.settings.findOneAndUpdate(
        { _id: currentSettings._id, tenantId, version: currentSettings.version },
        { $set: settingsFields, $inc: { version: 1 }, ...(settingsFields.registrationType === 'unregistered' ? { $unset: { gstin: '' } } : {}) },
        { session, returnDocument: 'after', runValidators: true },
      ).lean();
      const savedOutlet = await this.outlets.findOneAndUpdate(
        { _id: outlet._id, tenantId, active: true, version: outlet.version },
        { $set: { address: outletAddress }, $inc: { version: 1 } },
        { session, returnDocument: 'after', runValidators: true },
      ).lean();
      if (!savedSettings || !savedOutlet) throw new ConflictException();
      if (!validateCompletedOnboarding(savedSettings, savedOutlet, { requirePin: true })) throw new UnprocessableEntityException();

      const savedTenant = await this.tenants.findOneAndUpdate(
        { _id: tenantId, ownerId: tenant.ownerId, status: 'active', onboardingStatus: 'incomplete', version },
        { $set: { onboardingStatus: 'complete' }, $inc: { version: 1 } },
        { session, returnDocument: 'after', runValidators: true },
      ).lean();
      if (!savedTenant) throw new ConflictException();
      await new this.audit({
        tenantId, actorId: tenant.ownerId, action: 'auth.onboarding.complete', targetType: 'tenant',
        targetId: tenantId, correlationId: actor.correlationId, occurredAt: new Date(),
        before: { onboardingStatus: 'incomplete', version }, after: { onboardingStatus: 'complete', version: savedTenant.version },
      }).save({ session });

      return { onboardingStatus: savedTenant.onboardingStatus, version: savedTenant.version };
    });
  }

  private async loadAuthorizedTenant(actor: AuthenticatedContext, session: ClientSession) {
    if (!isAuthenticatedContext(actor)) throw new ForbiddenException();
    const tenant = await this.tenants.findOne({ _id: actor.tenantId, ownerId: actor.userId, status: 'active' }).session(session).lean();
    if (!tenant) throw new ForbiddenException();
    return tenant;
  }
}
