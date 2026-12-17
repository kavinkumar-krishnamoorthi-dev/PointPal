import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { EmailOutbox } from './mail';
import { OPAQUE_TOKEN_FORMAT, opaqueToken, tokenHash } from './security';
import { normalizeEmail } from './signup.service';

type User = { email: string; status: string; verifiedAt?: Date; verificationResentAt?: Date };
type AuthToken = { userId: Types.ObjectId };
const pendingUser = { status: 'pending', verifiedAt: { $exists: false } };
export const VERIFY_ACK = { message: 'Email verified.' };
export const RESEND_ACK = { message: 'If verification is available, check your email for instructions.' };

@Injectable()
export class VerificationService {
  constructor(
    private readonly transactions: Transactions,
    private readonly outbox: EmailOutbox,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    @InjectModel('users') private readonly users: Model<User>,
    @InjectModel('tenants') private readonly tenants: Model<{ ownerId: Types.ObjectId }>,
    @InjectModel('memberships') private readonly memberships: Model<unknown>,
    @InjectModel('authTokens') private readonly tokens: Model<AuthToken>,
    @InjectModel('auditLogs') private readonly audit: Model<unknown>,
  ) {}

  async verify(raw: string, correlationId: string) {
    if (!OPAQUE_TOKEN_FORMAT.test(raw)) throw new BadRequestException();
    const hash = tokenHash(raw);
    await this.transactions.run(async session => {
      const now = new Date();
      const eligible = { purpose: 'verify', expiresAt: { $gt: now }, consumedAt: { $exists: false }, invalidatedAt: { $exists: false } };
      const token = await this.tokens.findOne({ ...eligible, tokenHash: hash }).session(session).lean();
      if (!token) throw new BadRequestException();

      const user = await this.users.findOneAndUpdate({ _id: token.userId, ...pendingUser }, {
        $set: { status: 'active', verifiedAt: now }, $inc: { version: 1 },
      }, { session }).lean();
      const tenant = user && await this.pendingTenant(user._id, session);
      if (!user || !tenant) throw new BadRequestException();

      const consumed = await this.tokens.updateOne({ ...eligible, _id: token._id, expiresAt: { $gt: new Date() } }, {
        $set: { consumedAt: now }, $inc: { version: 1 },
      }, { session });
      const activated = await this.tenants.updateOne({ _id: tenant._id, ownerId: user._id, status: 'pending' }, {
        $set: { status: 'active' }, $inc: { version: 1 },
      }, { session });
      if (!consumed.matchedCount || !activated.matchedCount) throw new BadRequestException();
      await this.invalidate(user._id, now, session);
      await this.outbox.cancelTokenEmails('verify', tenant._id, user._id, session);
      await this.writeAudit('auth.verify', tenant._id, user._id, correlationId, now, session);
    });
    return VERIFY_ACK;
  }

  async resend(email: string, correlationId: string) {
    const emailNormalized = normalizeEmail(email);
    await this.transactions.run(async session => {
      const now = new Date();
      const cooldown = new Date(now.getTime() - this.config.rates.resendCooldownSeconds * 1000);
      const candidate = await this.users.findOne({ emailNormalized, ...pendingUser }).session(session).lean();
      if (!candidate) return;
      const tenant = await this.pendingTenant(candidate._id, session);
      if (!tenant) return;

      // Verification and resend both write this user row, forcing retries to re-read eligibility.
      const user = await this.users.findOneAndUpdate({
        _id: candidate._id, ...pendingUser,
        $or: [{ verificationResentAt: { $exists: false } }, { verificationResentAt: { $lte: cooldown } }],
      }, { $set: { verificationResentAt: now }, $inc: { version: 1 } }, { session }).lean();
      if (!user) return;
      await this.invalidate(user._id, now, session);
      await this.outbox.cancelTokenEmails('verify', tenant._id, user._id, session);
      const replacement = opaqueToken(this.config.lifetimes.verification, now.getTime());
      const token = await new this.tokens({
        purpose: 'verify', userId: user._id, tokenHash: replacement.hash, expiresAt: replacement.expiresAt,
      }).save({ session });
      await this.outbox.enqueue({
        tenantId: tenant._id, userId: user._id, purpose: 'verify', recipient: user.email,
        token: replacement.token, tokenId: token._id, expiresAt: replacement.expiresAt, dedupeKey: `auth.verify.resend:${token._id}`,
      }, session);
      await this.writeAudit('auth.verify.resend', tenant._id, user._id, correlationId, now, session);
    });
    return RESEND_ACK;
  }

  private async pendingTenant(userId: Types.ObjectId, session: ClientSession) {
    const tenants = await this.tenants.find({ ownerId: userId, status: 'pending', onboardingStatus: 'incomplete' }).limit(2).session(session).lean();
    if (tenants.length !== 1) return null;
    const tenant = tenants[0];
    const member = await this.memberships.exists({ tenantId: tenant._id, userId, role: 'owner', status: 'active' }).session(session);
    return member ? tenant : null;
  }

  private async invalidate(userId: Types.ObjectId, now: Date, session: ClientSession) {
    await this.tokens.updateMany({
      userId, purpose: 'verify', expiresAt: { $gt: now }, consumedAt: { $exists: false }, invalidatedAt: { $exists: false },
    }, { $set: { invalidatedAt: now }, $inc: { version: 1 } }, { session });
  }

  private async writeAudit(action: string, tenantId: Types.ObjectId, userId: Types.ObjectId, correlationId: string, now: Date, session: ClientSession) {
    await new this.audit({
      action, tenantId, actorId: userId, targetType: 'user', targetId: userId, correlationId, occurredAt: now,
    }).save({ session });
  }
}
