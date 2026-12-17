import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { setTimeout as delay } from 'node:timers/promises';
import { ClientSession, Model, Types } from 'mongoose';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { EmailOutbox } from './mail';
import { OPAQUE_TOKEN_FORMAT, opaqueToken, PasswordService, tokenHash } from './security';
import { Identity, SessionIdentity } from './session-identity';
import { SessionService } from './session.service';
import { normalizeEmail } from './signup.service';

type RecoveryToken = { userId: Types.ObjectId; authVersion?: number };
type RecoveryUser = { email: string; authVersion: number };
export const FORGOT_ACK = { message: 'If password recovery is available, check your email for instructions.' };
export const RESET_ACK = { message: 'Password reset. Sign in with your new password.' };

@Injectable()
export class RecoveryService {
  constructor(
    private readonly transactions: Transactions,
    private readonly identities: SessionIdentity,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    private readonly outbox: EmailOutbox,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    @InjectModel('users') private readonly users: Model<RecoveryUser>,
    @InjectModel('authTokens') private readonly tokens: Model<RecoveryToken>,
    @InjectModel('auditLogs') private readonly audit: Model<unknown>,
  ) {}

  async requestReset(email: string, correlationId: string) {
    const started = performance.now();
    try {
      await this.transactions.run(async session => {
        const user = await this.users.findOne({ emailNormalized: normalizeEmail(email) }).select('email authVersion').session(session).lean();
        if (!user) return;
        const identity = await this.identities.resolve(user._id, session);
        const now = new Date();
        const cooldown = new Date(now.getTime() - this.config.rates.recoveryCooldownSeconds * 1000);
        // Both request and reset modify the user row inside their transaction.
        const reserved = await this.users.updateOne({
          _id: user._id, authVersion: identity.user.authVersion, status: 'active',
          $or: [{ passwordRecoveryRequestedAt: { $exists: false } }, { passwordRecoveryRequestedAt: { $lte: cooldown } }],
        }, { $set: { passwordRecoveryRequestedAt: now } }, { session });
        if (!reserved.matchedCount) return;
        await this.identities.lockForIssuance(identity, session);
        await this.invalidateRecovery(identity.tenant._id, user._id, now, session);

        const secret = opaqueToken(this.config.lifetimes.reset, now.getTime());
        const record = await new this.tokens({
          userId: user._id, purpose: 'reset', authVersion: identity.user.authVersion, tokenHash: secret.hash, expiresAt: secret.expiresAt,
        }).save({ session });
        await this.outbox.enqueue({
          userId: user._id, tenantId: identity.tenant._id, purpose: 'reset', recipient: user.email, tokenId: record._id,
          token: secret.token, expiresAt: secret.expiresAt, dedupeKey: `auth.reset:${record._id}`,
        }, session);
        await this.writeAudit('auth.password.recovery.request', identity, correlationId, session);
      });
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
    } finally {
      // Same response floor for unknown, ineligible, cooldown-suppressed and accepted requests.
      await delay(Math.max(0, 150 - (performance.now() - started)));
    }
    return FORGOT_ACK;
  }

  async reset(raw: string, newPassword: string, correlationId: string, presentedCookie?: string) {
    if (!OPAQUE_TOKEN_FORMAT.test(raw)) throw new BadRequestException();
    const hash = tokenHash(raw);
    try {
      await this.loadEligible(hash);
      const passwordHash = await this.passwords.hash(newPassword);
      const clearCookie = await this.transactions.run(async session => {
        const { record, identity } = await this.loadEligible(hash, session);
        await this.identities.lockForIssuance(identity, session);
        const now = new Date();
        const consumed = await this.tokens.updateOne({
          ...this.tokenFilter(hash, now), _id: record._id, authVersion: identity.user.authVersion,
        }, { $set: { consumedAt: now }, $inc: { version: 1 } }, { session });
        if (!consumed.matchedCount) throw new BadRequestException();

        const user = await this.users.findOneAndUpdate({
          _id: identity.user._id, status: 'active', authVersion: identity.user.authVersion,
        }, {
          $set: { passwordHash, passwordChangedAt: now }, $inc: { authVersion: 1, version: 1 },
        }, { session, returnDocument: 'after' }).lean();
        if (!user) throw new BadRequestException();

        await this.sessions.revokeAllForUser(user._id, now, session);
        await this.invalidateRecovery(identity.tenant._id, user._id, now, session);
        await this.outbox.enqueueResetConfirmation({
          tenantId: identity.tenant._id, userId: user._id, recipient: user.email, dedupeKey: `auth.reset.confirmed:${record._id}`,
        }, session);
        await this.writeAudit('auth.password.reset', identity, correlationId, session);
        return this.sessions.cookieBelongsToUser(presentedCookie, user._id, session);
      });
      return { body: RESET_ACK, clearCookie };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw new BadRequestException();
      throw error;
    }
  }

  private tokenFilter(hash: string, now: Date) {
    return { tokenHash: hash, purpose: 'reset', expiresAt: { $gt: now }, consumedAt: { $exists: false }, invalidatedAt: { $exists: false } };
  }

  private async loadEligible(hash: string, session?: ClientSession) {
    const record = await this.tokens.findOne(this.tokenFilter(hash, new Date())).session(session ?? null).lean();
    if (!record || !Number.isSafeInteger(record.authVersion)) throw new BadRequestException();
    const identity = await this.identities.resolve(record.userId, session);
    if (record.authVersion !== identity.user.authVersion) throw new BadRequestException();
    return { record, identity };
  }

  async invalidateRecovery(tenantId: Types.ObjectId, userId: Types.ObjectId, now: Date, session: ClientSession) {
    await this.invalidate(userId, now, session);
    await this.outbox.cancelTokenEmails('reset', tenantId, userId, session);
  }

  private async invalidate(userId: Types.ObjectId, now: Date, session: ClientSession) {
    await this.tokens.updateMany({
      userId, purpose: 'reset', expiresAt: { $gt: now }, consumedAt: { $exists: false }, invalidatedAt: { $exists: false },
    }, { $set: { invalidatedAt: now }, $inc: { version: 1 } }, { session });
  }

  private async writeAudit(action: string, identity: Identity, correlationId: string, session: ClientSession) {
    await new this.audit({
      action, tenantId: identity.tenant._id, actorId: identity.user._id, targetType: 'user',
      targetId: identity.user._id, correlationId, occurredAt: new Date(),
      ...(action === 'auth.password.reset' ? { after: { sessionsRevoked: true } } : {}),
    }).save({ session });
  }
}
