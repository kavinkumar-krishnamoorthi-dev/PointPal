import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';

type Identified = { _id: Types.ObjectId; updatedAt: Date };
type User = Identified & { authVersion: number; passwordHash: string };
type Member = Identified & { tenantId: Types.ObjectId; role: string };
type Tenant = Identified & { onboardingStatus: 'incomplete' | 'complete' };
type Outlet = { _id: Types.ObjectId };
export type Identity = { user: User; membership: Member; tenant: Tenant; outlet: Outlet };

const activeUser = { status: 'active', verifiedAt: { $type: 'date' as const } };
const ownerMembership = { status: 'active', role: 'owner' };

@Injectable()
export class SessionIdentity {
  constructor(
    @InjectModel('users') private readonly users: Model<User>,
    @InjectModel('memberships') private readonly memberships: Model<Member>,
    @InjectModel('tenants') private readonly tenants: Model<Tenant>,
    @InjectModel('outlets') private readonly outlets: Model<Outlet>,
  ) {}

  candidate(emailNormalized: string) {
    return this.users.findOne({ emailNormalized }).select('authVersion +passwordHash').lean();
  }

  async resolve(userId: string | Types.ObjectId, session?: ClientSession, tenantId?: string | Types.ObjectId): Promise<Identity> {
    const user = await this.users.findOne({ _id: userId, ...activeUser }).session(session ?? null).lean();
    if (!user) throw new UnauthorizedException();
    const matches = await this.memberships.find({ userId, ...ownerMembership, ...(tenantId ? { tenantId } : {}) }).limit(2).session(session ?? null).lean();
    if (matches.length !== 1) throw new UnauthorizedException();
    const [membership] = matches;
    const tenant = await this.tenants.findOne({
      _id: membership.tenantId, ownerId: userId, status: 'active', onboardingStatus: { $in: ['complete', 'incomplete'] },
    }).session(session ?? null).lean();
    if (!tenant) throw new UnauthorizedException();
    const outlets = await this.outlets.find({ tenantId: tenant._id, active: true }).select('_id').limit(2).session(session ?? null).lean();
    if (outlets.length !== 1) throw new UnauthorizedException();
    return { user, membership, tenant, outlet: outlets[0] };
  }

  async lockForIssuance(identity: Identity, session: ClientSession, credentials?: { hash: string; upgrade?: string }) {
    const { user, membership, tenant } = identity;
    // Real writes give snapshot readers a write conflict if a disabling mutation commits first.
    const stamp = (record: Identified) => new Date(Math.max(Date.now(), record.updatedAt.getTime() + 1));
    const options = { session, timestamps: false };
    const account = await this.users.updateOne({
      _id: user._id, authVersion: user.authVersion, ...activeUser,
      ...(credentials ? { passwordHash: credentials.hash } : {}),
    }, { $set: { updatedAt: stamp(user), ...(credentials?.upgrade ? { passwordHash: credentials.upgrade } : {}) } }, options);
    if (!account.matchedCount) throw new UnauthorizedException();
    const link = await this.memberships.updateOne({
      _id: membership._id, userId: user._id, tenantId: tenant._id, ...ownerMembership,
    }, { $set: { updatedAt: stamp(membership) } }, options);
    if (!link.matchedCount) throw new UnauthorizedException();
    const business = await this.tenants.updateOne({
      _id: tenant._id, ownerId: user._id, status: 'active', onboardingStatus: tenant.onboardingStatus,
    }, { $set: { updatedAt: stamp(tenant) } }, options);
    if (!business.matchedCount) throw new UnauthorizedException();
  }
}
