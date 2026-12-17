import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { AuthenticatedContext, Permission, requirePermissions } from '../../common/authorization-policy';
import { DtoValidationError } from '../../common/http';
import { Transactions } from '../../database/database.module';
import { LoginFailures } from './login-failures';
import { EmailOutbox } from './mail';
import { RecoveryService } from './recovery.service';
import { PasswordService } from './security';
import { SessionService } from './session.service';

type User = { name: string; email: string; status: string; verifiedAt: Date; createdAt?: Date; version: number; passwordHash: string; authVersion: number };
type Activity = { action: string; occurredAt: Date; actorId: Types.ObjectId; tenantId: Types.ObjectId; targetType: string; targetId: Types.ObjectId };
const labels = {
  'auth.signup': 'Account registered', 'auth.verify': 'Email verified', 'auth.login': 'Signed in',
  'auth.logout': 'Signed out', 'auth.refresh.replay': 'Session revoked after refresh credential reuse',
  'auth.password.reset': 'Password reset', 'auth.password.change': 'Password changed',
  'auth.profile.update': 'Profile updated', 'auth.onboarding.complete': 'Business setup completed',
} as const;
const tenantActions = ['auth.signup', 'auth.onboarding.complete'];
const sessionActions = ['auth.login', 'auth.logout', 'auth.refresh.replay'];
const userActions = ['auth.verify', 'auth.password.reset', 'auth.password.change', 'auth.profile.update'];

export function accountActivity(id: Types.ObjectId, action: keyof typeof labels, occurredAt: Date) {
  return { id: id.toHexString(), action, description: labels[action], occurredAt: occurredAt.toISOString() };
}

@Injectable()
export class AccountService {
  constructor(
    private readonly tx: Transactions,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    private readonly failures: LoginFailures,
    private readonly recovery: RecoveryService,
    private readonly outbox: EmailOutbox,
    @InjectModel('users') private readonly users: Model<User>,
    @InjectModel('tenants') private readonly tenants: Model<{ name: string; ownerId: Types.ObjectId }>,
    @InjectModel('settings') private readonly settings: Model<{ tenantId: Types.ObjectId; legalName?: string }>,
    @InjectModel('auditLogs') private readonly audit: Model<Activity>,
  ) {}

  async profile(actor: AuthenticatedContext, session?: ClientSession) {
    requirePermissions(actor, { scope: 'account', required: [Permission.AuthAccountRead] });
    const user = await this.users.findById(actor.userId).select('name email verifiedAt status createdAt version').session(session ?? null).lean();
    const tenant = await this.tenants.findOne({ _id: actor.tenantId, ownerId: actor.userId }).select('name').session(session ?? null).lean();
    if (!user || !tenant) throw new UnauthorizedException();
    const settings = await this.settings.findOne({ tenantId: tenant._id }).select('legalName').session(session ?? null).lean();
    return { id: user._id.toHexString(), name: user.name, email: user.email, emailVerified: !!user.verifiedAt,
      status: user.status, role: actor.role, businessName: settings?.legalName ?? tenant.name, version: user.version,
      ...(user.createdAt ? { createdAt: user.createdAt.toISOString() } : {}) };
  }

  update(actor: AuthenticatedContext, name: string, version: number) {
    requirePermissions(actor, { scope: 'account', required: [Permission.AuthAccountWrite] });
    return this.tx.run(async session => {
      await this.sessions.authorizeWrite(actor, session);
      const profile = await this.profile(actor, session);
      if (profile.version !== version) throw new ConflictException();
      if (profile.name === name) return profile;
      const changed = await this.users.updateOne({ _id: actor.userId, version }, { $set: { name }, $inc: { version: 1 } }, { session });
      if (!changed.matchedCount) throw new ConflictException();
      await this.writeAudit(actor, 'auth.profile.update', new Date(), session);
      return { ...profile, name, version: version + 1 };
    });
  }

  async changePassword(actor: AuthenticatedContext, current: string, next: string) {
    requirePermissions(actor, { scope: 'account', required: [Permission.AuthAccountWrite] });
    const candidate = await this.users.findOne({ _id: actor.userId, status: 'active', authVersion: actor.authVersion })
      .select('email authVersion +passwordHash').lean();
    if (!candidate) throw new UnauthorizedException();
    try {
      await this.failures.check(actor.userId, async () => {
        if (!await this.passwords.verify(candidate.passwordHash, current)) throw new UnauthorizedException();
      }, 'changePasswordAccount');
    } catch (error) {
      if (error instanceof UnauthorizedException) throw new DtoValidationError([{ field: 'currentPassword', message: 'Current password is incorrect.' }], 422);
      throw error;
    }
    if (current === next) throw new DtoValidationError([{ field: 'newPassword', message: 'Choose a different new password.' }], 422);
    const passwordHash = await this.passwords.hash(next);
    await this.tx.run(async session => {
      await this.sessions.authorizeWrite(actor, session);
      const now = new Date();
      const userId = candidate._id;
      const tenantId = new Types.ObjectId(actor.tenantId);
      const replaced = await this.users.updateOne(
        { _id: userId, authVersion: candidate.authVersion, passwordHash: candidate.passwordHash },
        { $set: { passwordHash, passwordChangedAt: now }, $inc: { authVersion: 1, version: 1 } }, { session },
      );
      if (!replaced.matchedCount) throw new ConflictException();
      await this.sessions.revokeAllForUser(userId, now, session);
      await this.recovery.invalidateRecovery(tenantId, userId, now, session);
      await this.outbox.enqueueResetConfirmation({
        tenantId, userId, recipient: candidate.email, dedupeKey: 'auth.password.change:' + userId + ':' + (candidate.authVersion + 1),
      }, session);
      await this.writeAudit(actor, 'auth.password.change', now, session);
    });
    this.failures.clearPasswordChangeFailures(actor.userId);
    return { message: 'Password changed. Sign in with your new password.' };
  }

  async activity(actor: AuthenticatedContext, limit: number, cursor?: string) {
    requirePermissions(actor, { scope: 'account', required: [Permission.AuthAccountRead] });
    const scope = { tenantId: new Types.ObjectId(actor.tenantId), actorId: new Types.ObjectId(actor.userId), $or: [
      { action: { $in: tenantActions }, targetType: 'tenant', targetId: new Types.ObjectId(actor.tenantId) },
      { action: { $in: sessionActions }, targetType: 'refreshSessionFamily' },
      { action: { $in: userActions }, targetType: 'user', targetId: new Types.ObjectId(actor.userId) },
    ] };
    const anchor = cursor ? await this.audit.findOne({ ...scope, _id: cursor }).select('occurredAt').lean() : undefined;
    if (cursor && !anchor) throw new BadRequestException();
    const rows = await this.audit.find({ ...scope, ...(anchor ? { $and: [{ $or: [
      { occurredAt: { $lt: anchor.occurredAt } }, { occurredAt: anchor.occurredAt, _id: { $lt: anchor._id } },
    ] }] } : {}) }).select('action occurredAt').sort({ occurredAt: -1, _id: -1 }).limit(limit + 1).lean();
    return { items: rows.slice(0, limit).map(row => accountActivity(row._id, row.action as keyof typeof labels, row.occurredAt)),
      ...(rows.length > limit ? { nextCursor: rows[limit - 1]._id.toHexString() } : {}) };
  }

  private async writeAudit(actor: AuthenticatedContext, action: string, occurredAt: Date, session: ClientSession) {
    await new this.audit({ tenantId: actor.tenantId, actorId: actor.userId, targetType: 'user', targetId: actor.userId,
      action, occurredAt, correlationId: actor.correlationId }).save({ session });
  }
}
