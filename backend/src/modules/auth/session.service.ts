import { Inject, Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import { ClientSession, Model, Types } from 'mongoose';
import { pointpalConfig } from '../../config/provider';
import { Transactions } from '../../database/database.module';
import { RequestThrottling } from '../../common/throttling';
import { AuthenticatedContext, isAuthenticatedContext, SessionPrincipal } from "../../common/authorization-policy";
import { AccessClaims, AccessTokenService, OPAQUE_TOKEN_FORMAT, opaqueToken, PasswordService, tokenHash } from './security';
import { Identity, SessionIdentity } from './session-identity';
import { normalizeEmail } from './signup.service';

type SessionRow = {
  _id: Types.ObjectId; userId: Types.ObjectId; tenantId: Types.ObjectId; familyId: Types.ObjectId;
  authVersion?: number; expiresAt: Date; revokedAt?: Date; replacedBy?: Types.ObjectId;
};
type Issue = { identity: Identity; familyId: Types.ObjectId; token: string; expiresAt: Date };

@Injectable()
export class SessionService implements OnModuleInit {
  private dummyHash!: string;

  constructor(
    private readonly transactions: Transactions,
    private readonly identity: SessionIdentity,
    private readonly passwords: PasswordService,
    private readonly jwt: AccessTokenService,
    private readonly throttling: RequestThrottling,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    @InjectModel('refreshSessions') private readonly sessions: Model<SessionRow>,
    @InjectModel('auditLogs') private readonly audit: Model<unknown>,
  ) {}

  async onModuleInit() {
    this.dummyHash = await this.passwords.hash(randomBytes(32).toString('base64url'));
  }

  async login(email: string, password: string, correlationId: string) {
    const candidate = await this.identity.candidate(normalizeEmail(email));
    let valid;
    try {
      valid = await this.passwords.verify(candidate?.passwordHash ?? this.dummyHash, password);
    } catch {
      // Keep invalid stored credential data on the same generic response path.
      await this.passwords.verify(this.dummyHash, password);
      valid = false;
    }
    if (!candidate || !valid) throw new UnauthorizedException();
    const upgrade = this.passwords.needsRehash(candidate.passwordHash) && Array.from(password).length >= 12
      ? await this.passwords.hash(password) : undefined;
    const familyId = new Types.ObjectId();
    const refresh = opaqueToken(this.config.lifetimes.refresh);
    const issue = await this.transactions.run(async session => {
      const identity = await this.identity.resolve(candidate._id, session);
      if (identity.user.authVersion !== candidate.authVersion) throw new UnauthorizedException();
      await this.identity.lockForIssuance(identity, session, { hash: candidate.passwordHash, upgrade });
      await new this.sessions({
        _id: familyId, familyId, tenantId: identity.tenant._id, userId: identity.user._id,
        authVersion: identity.user.authVersion, tokenHash: refresh.hash, expiresAt: refresh.expiresAt,
      }).save({ session });
      await this.writeAudit('auth.login', { _id: familyId, tenantId: identity.tenant._id, userId: identity.user._id }, correlationId, session);
      return { identity, familyId, token: refresh.token, expiresAt: refresh.expiresAt };
    });
    return this.credentials(issue);
  }

  async refresh(raw: string | undefined, correlationId: string) {
    if (!raw || !OPAQUE_TOKEN_FORMAT.test(raw)) throw new UnauthorizedException();
    const hash = tokenHash(raw);
    const keyed = await this.sessions.findOne({ tokenHash: hash }).select('familyId').lean();
    if (!keyed) throw new UnauthorizedException();
    await this.throttling.consume('refreshSession', keyed.familyId.toHexString());
    const nextId = new Types.ObjectId();
    const replacement = opaqueToken(0);

    const issue = await this.transactions.run(async session => {
      const current = await this.sessions.findOne({ tokenHash: hash, expiresAt: { $gt: new Date() } }).session(session).lean();
      if (!current || current.revokedAt) return null;
      const root = await this.rootFor(current, session);
      if (!root || root.revokedAt) return null;
      if (current.replacedBy) {
        await this.revoke(root, 'auth.refresh.replay', correlationId, session);
        return null;
      }
      const identity = await this.identity.resolve(current.userId, session, current.tenantId);
      if (identity.user.authVersion !== root.authVersion) return null;
      await this.identity.lockForIssuance(identity, session);

      if (!current._id.equals(root._id)) {
        const fence = await this.sessions.updateOne(this.active(root._id), { $inc: { version: 1 } }, { session });
        if (!fence.matchedCount) throw new UnauthorizedException();
      }
      const replaced = await this.sessions.updateOne({
        ...this.active(current._id), replacedBy: { $exists: false },
      }, { $set: { replacedBy: nextId }, $inc: { version: 1 } }, { session });
      if (!replaced.matchedCount) throw new UnauthorizedException();
      await new this.sessions({
        _id: nextId, familyId: root._id, userId: root.userId, tenantId: root.tenantId,
        authVersion: root.authVersion, tokenHash: replacement.hash, expiresAt: root.expiresAt,
      }).save({ session });
      return { identity, familyId: root._id, token: replacement.token, expiresAt: root.expiresAt };
    });
    // A replay returns an authentication failure only after its revocation transaction commits.
    if (!issue) throw new UnauthorizedException();
    return this.credentials(issue);
  }

  async logout(raw: string | undefined, correlationId: string) {
    if (!raw || !OPAQUE_TOKEN_FORMAT.test(raw)) throw new UnauthorizedException();
    const recognized = await this.transactions.run(async session => {
      const current = await this.sessions.findOne({ tokenHash: tokenHash(raw), expiresAt: { $gt: new Date() } }).session(session).lean();
      if (!current) return false;
      const root = await this.rootFor(current, session);
      if (!root) return false;
      if (!root.revokedAt) await this.revoke(root, 'auth.logout', correlationId, session);
      return true;
    });
    if (!recognized) throw new UnauthorizedException();
    return { message: 'Logged out.' };
  }

  async validateAccess(token: string): Promise<SessionPrincipal> {
    let claims;
    try { claims = this.jwt.verify(token); } catch { throw new UnauthorizedException(); }
    return this.transactions.run(async session => (await this.currentAccess(claims, session)).principal);
  }

  async authorizeCurrent(actor: AuthenticatedContext, session: ClientSession) {
    if (!isAuthenticatedContext(actor) || !session.inTransaction()) throw new UnauthorizedException();
    const { identity, root, principal } = await this.currentAccess({
      sub: actor.userId, tenant: actor.tenantId, session: actor.sessionId, authVersion: actor.authVersion,
    }, session);
    if (principal.membershipId !== actor.membershipId || principal.role !== actor.role || principal.outletId !== actor.outletId) {
      throw new UnauthorizedException();
    }
    return { root, identity, principal };
  }

  async authorizeWrite(actor: AuthenticatedContext, session: ClientSession) {
    const { root, identity, principal } = await this.authorizeCurrent(actor, session);
    await this.identity.lockForIssuance(identity, session);
    const fence = await this.sessions.updateOne({
      ...this.active(root._id), authVersion: principal.authVersion,
    }, { $inc: { version: 1 } }, { session });
    if (!fence.matchedCount) throw new UnauthorizedException();
    return principal;
  }

  private async currentAccess(claims: AccessClaims, session: ClientSession) {
    const root = await this.sessions.findOne({
      ...this.active(claims.session), familyId: claims.session, userId: claims.sub, tenantId: claims.tenant,
      authVersion: claims.authVersion,
    }).session(session).lean();
    if (!root) throw new UnauthorizedException();
    const identity = await this.identity.resolve(root.userId, session, root.tenantId);
    if (claims.authVersion !== identity.user.authVersion) throw new UnauthorizedException();
    const principal: SessionPrincipal = {
      userId: identity.user._id.toHexString(), tenantId: identity.tenant._id.toHexString(),
      outletId: identity.outlet._id.toHexString(), membershipId: identity.membership._id.toHexString(),
      role: identity.membership.role, sessionId: root._id.toHexString(), authVersion: identity.user.authVersion,
      onboardingStatus: identity.tenant.onboardingStatus,
    };
    return { root, identity, principal };
  }

  async revokeAllForUser(userId: Types.ObjectId, revokedAt: Date, session: ClientSession) {
    // Includes each family root, the same write fence touched by refresh and logout.
    await this.sessions.updateMany({ userId, revokedAt: { $exists: false } }, {
      $set: { revokedAt }, $inc: { version: 1 },
    }, { session });
  }

  async cookieBelongsToUser(raw: string | undefined, userId: Types.ObjectId, session: ClientSession) {
    if (!raw || !OPAQUE_TOKEN_FORMAT.test(raw)) return false;
    return !!await this.sessions.exists({ tokenHash: tokenHash(raw), userId }).session(session);
  }

  private async rootFor(current: SessionRow, session: ClientSession) {
    if (typeof current.authVersion !== 'number' || !Number.isSafeInteger(current.authVersion) || current.authVersion < 0) return null;
    return this.sessions.findOne({
      _id: current.familyId, familyId: current.familyId, userId: current.userId, tenantId: current.tenantId,
      expiresAt: current.expiresAt, authVersion: current.authVersion,
    }).session(session).lean();
  }

  private active(id: Types.ObjectId | string) {
    return { _id: id, expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } };
  }

  private async revoke(root: SessionRow, event: 'auth.logout' | 'auth.refresh.replay', correlationId: string, session: ClientSession) {
    const now = new Date();
    const fence = await this.sessions.updateOne(this.active(root._id), {
      $set: { revokedAt: now }, $inc: { version: 1 },
    }, { session });
    if (!fence.matchedCount) return;
    await this.sessions.updateMany({
      _id: { $ne: root._id }, familyId: root._id, userId: root.userId, tenantId: root.tenantId, revokedAt: { $exists: false },
    }, { $set: { revokedAt: now }, $inc: { version: 1 } }, { session });
    await this.writeAudit(event, root, correlationId, session);
  }

  private async writeAudit(action: string, row: Pick<SessionRow, '_id' | 'tenantId' | 'userId'>, correlationId: string, session: ClientSession) {
    await new this.audit({
      action, tenantId: row.tenantId, actorId: row.userId, targetType: 'refreshSessionFamily',
      targetId: row._id, correlationId, occurredAt: new Date(),
    }).save({ session });
  }

  private credentials(issue: Issue) {
    const { identity, familyId, token, expiresAt } = issue;
    if (expiresAt.getTime() <= Date.now()) throw new UnauthorizedException();
    const body = {
      accessToken: this.jwt.sign({
        sub: identity.user._id.toHexString(), tenant: identity.tenant._id.toHexString(),
        session: familyId.toHexString(), authVersion: identity.user.authVersion,
      }),
      expiresIn: this.config.jwt.seconds,
      onboardingStatus: identity.tenant.onboardingStatus,
    };
    return { body, token, expiresAt };
  }
}
