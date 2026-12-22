import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Types } from 'mongoose';
import { SettingsError } from '../../common/http';
import { Permission, requirePermissions } from '../../common/authorization-policy';
import { RequestThrottling } from '../../common/throttling';
import { purposes } from '../../database/business-settings';
import { Actor, Scope, SettingsRepository } from '../settings/settings.repository';
import { SettingsVerification } from '../settings/settings.dto';
import { matchesToken, opaqueToken, PasswordService } from './security';

export interface Protection { purpose: string; grant: string }
const denied = () => new SettingsError('RECENT_PASSWORD_REQUIRED');

function family({actor, actorId, tenantId}: Scope, now: Date) {
  const id = new Types.ObjectId(actor.sessionId);
  return { _id:id, familyId:id, tenantId, userId:actorId, authVersion:actor.authVersion,
    expiresAt:{ $gt:now }, revokedAt:{ $exists:false } };
}
function binding({actor,seller,outlet}: Scope, purpose: string) {
  return { membershipId:new Types.ObjectId(actor.membershipId), outletId:outlet._id,
    purpose, settingsVersion:seller.version };
}

@Injectable()
export class SettingsVerificationService {
  private active = 0;
  constructor(private readonly repo: SettingsRepository, private readonly passwords: PasswordService,
    private readonly throttle: RequestThrottling) {}

  private async credentials({db,actor,actorId,session}: Scope) {
    const user = await db.collection('users').findOne({ _id:actorId, authVersion:actor.authVersion,
      status:'active', verifiedAt:{ $type:'date' } }, { projection:{ passwordHash:1 }, session });
    if (!user) throw new UnauthorizedException();
    return user.passwordHash as string;
  }

  async issue(actor: Actor, input: SettingsVerification, ip: string) {
    if (input.purpose === 'signatureRead' || input.purpose === 'signatureWrite') {
      requirePermissions(actor,{ scope:'business', required:[
        input.purpose === 'signatureRead' ? Permission.SignatureRead : Permission.SignatureWrite,
      ] });
    }
    await this.throttle.consume('settingsIp', ip);
    await this.throttle.consume('settingsFamily', actor.sessionId);
    await this.throttle.consume('settingsOwner', actor.userId);
    const hash = await this.repo.run(actor, false, scope => this.credentials(scope));
    if (this.active >= 2) throw new ThrottlerException();
    this.active++;
    try {
      if (!await this.passwords.verify(hash, input.currentPassword)) throw new SettingsError('PASSWORD_VERIFICATION_FAILED');
    } finally { this.active--; }

    const issuedAt = new Date();
    const proof = opaqueToken(300, issuedAt.getTime());
    return this.repo.run(actor, true, async scope => {
      if (hash !== await this.credentials(scope)) throw new UnauthorizedException();
      if (scope.seller.version !== input.version) throw new ConflictException();
      const collection = scope.db.collection('refreshSessions');
      const root = await collection.findOne(family(scope,new Date()), { session:scope.session, projection:{ expiresAt:1 } });
      if (!root) throw new UnauthorizedException();
      const expiresAt = new Date(Math.min(+root.expiresAt, +proof.expiresAt));
      if (+expiresAt <= Date.now()) throw denied();
      const settingsGrant = { ...binding(scope,input.purpose), issuedAt, expiresAt, digest:proof.hash };
      const updated = await collection.updateOne(family(scope,new Date()), { $set:{ settingsGrant } }, { session:scope.session });
      if (updated.matchedCount !== 1) throw denied();
      return { grant:proof.token, expiresAt:expiresAt.toISOString() };
    });
  }

  async check(scope: Scope, {purpose,grant}: Protection) {
    if (!scope.session.inTransaction() || !purposes.includes(purpose)
      || !/^[A-Za-z0-9_-]{43}$/.test(grant)) throw denied();
    const collection = scope.db.collection('refreshSessions');
    const options = { session:scope.session };
    const row = await collection.findOne(family(scope,new Date()), { ...options, projection:{ 'settingsGrant.digest':1 } });
    const digest = row?.settingsGrant?.digest;
    if (!digest || !matchesToken(grant,digest)) throw denied();
    const now = new Date();
    const expected = Object.fromEntries(Object.entries(binding(scope,purpose)).map(([k,v]) => ['settingsGrant.'+k,v]));
    const filter = { ...family(scope,now), ...expected,
      'settingsGrant.digest':digest, 'settingsGrant.expiresAt':{ $gt:now } };
    if (!await collection.findOne(filter,{ ...options, projection:{ _id:1 } })) throw denied();
    return filter;
  }

  async consume(scope: Scope, proof: Protection) {
    if (proof.purpose === 'signatureRead') throw denied();
    const filter = await this.check(scope,proof);
    const collection = scope.db.collection('refreshSessions');
    const consumed = await collection.updateOne(filter,
      { $unset:{ settingsGrant:'' } }, { session:scope.session });
    if (consumed.modifiedCount !== 1) throw denied();
  }
}
