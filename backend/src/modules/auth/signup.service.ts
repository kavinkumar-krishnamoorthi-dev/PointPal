import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, mongo } from 'mongoose';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { EmailOutbox } from './mail';
import { SignupDto } from './registration.dto';
import { opaqueToken, PasswordService } from './security';

export const STANDARD_A4 = { templateId: 'standard-a4', version: '1', paper: 'A4' } as const;
export const SIGNUP_ACK = { message: 'If registration can proceed, check your email for verification instructions.' } as const;

export function normalizeEmail(email: string) { return email.trim().toLowerCase(); }

export function isDuplicateEmail(error: unknown) {
  if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) return false;
  const pattern = error.keyPattern;
  return pattern != null && Object.keys(pattern).length === 1 && pattern.emailNormalized === 1;
}

@Injectable()
export class SignupService {
  constructor(
    private readonly transactions: Transactions,
    private readonly passwords: PasswordService,
    private readonly outbox: EmailOutbox,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    @InjectModel('users') private readonly users: Model<unknown>,
    @InjectModel('tenants') private readonly tenants: Model<unknown>,
    @InjectModel('memberships') private readonly memberships: Model<unknown>,
    @InjectModel('outlets') private readonly outlets: Model<unknown>,
    @InjectModel('settings') private readonly settings: Model<unknown>,
    @InjectModel('authTokens') private readonly tokens: Model<{ userId: Types.ObjectId }>,
    @InjectModel('auditLogs') private readonly audit: Model<unknown>,
  ) {}

  async signup(input: SignupDto, correlationId: string) {
    const passwordHash = await this.passwords.hash(input.password);
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const verification = opaqueToken(this.config.lifetimes.verification);
    const email = input.email.trim();
    const businessName = input.businessName.trim();

    try {
      await this.transactions.run(async session => {
        await new this.users({
          _id: userId, name: input.ownerName.trim(), email, emailNormalized: normalizeEmail(email),
          passwordHash, status: 'pending', authVersion: 1,
        }).save({ session });
        await new this.tenants({
          _id: tenantId, name: businessName, ownerId: userId, status: 'pending', onboardingStatus: 'incomplete',
        }).save({ session });
        await new this.memberships({ tenantId, userId, role: 'owner', status: 'active' }).save({ session });
        await new this.outlets({ tenantId, name: 'Main Outlet', timezone: 'Asia/Kolkata', active: true }).save({ session });
        await new this.settings({
          tenantId, legalName: businessName, currency: 'INR', timezone: 'Asia/Kolkata',
          invoiceSeries: 'INV', creditSeries: 'CN', template: STANDARD_A4,
        }).save({ session });
        const token = await new this.tokens({
          userId, purpose: 'verify', tokenHash: verification.hash, expiresAt: verification.expiresAt,
        }).save({ session });
        await this.outbox.enqueue({
          tenantId, userId, purpose: 'verify', token: verification.token, tokenId: token._id, recipient: email,
          expiresAt: verification.expiresAt, dedupeKey: `auth.verify.signup:${userId.toHexString()}`,
        }, session);
        await new this.audit({
          tenantId, actorId: userId, action: 'auth.signup', targetType: 'tenant', targetId: tenantId,
          correlationId, occurredAt: new Date(), after: { termsAccepted: true },
        }).save({ session });
      });
    } catch (error) {
      if (!isDuplicateEmail(error)) throw error;
    }
    return SIGNUP_ACK;
  }
}
