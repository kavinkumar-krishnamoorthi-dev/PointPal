import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { pointpalConfig } from '../../config/provider';
import { failureDiagnostics, WarningWindow } from '../../common/failure-diagnostics';
import { DatabaseLifecycle, writablePrimary } from '../../database/connection-lifecycle';
import { UnauthorizedException } from '@nestjs/common';
import { SessionIdentity } from './session-identity';
import { passwordChangedEmail, passwordResetEmail, passwordResetUrl } from './recovery-email';
import { MailMessage, MailTransport } from './mail';
import { DeliveryEncryption, DeliverySecret, matchesToken, tokenHash } from './security';
import { verificationEmail, verificationUrl } from './verification-email';

type Job = {
  _id: Types.ObjectId; tenantId: Types.ObjectId; aggregateId: Types.ObjectId; status: string; attempts: number;
  eventType: 'auth.verify' | 'auth.reset' | 'auth.reset.confirmed';
  nextAttemptAt: Date; leaseUntil: Date; leaseId: string; deliverySecret?: DeliverySecret; deliverySecretExpiresAt?: Date;
  payload: { recipient?: string; tokenId?: Types.ObjectId };
};
type WorkerOptions = ConfigType<typeof pointpalConfig>['emailWorker'];
type Failure = 'expired' | 'obsolete' | 'smtp_permanent' | 'smtp_transient' | 'delivery_exhausted' | 'delivery_invalid';
const event = { eventType: { $in: ['auth.verify', 'auth.reset', 'auth.reset.confirmed'] as const } };
const withoutLease = { leaseId: '', leaseUntil: '' };
const withoutSecret = { ...withoutLease, deliverySecret: '', deliverySecretExpiresAt: '' };

export function smtpFailure(error: unknown): 'smtp_permanent' | 'smtp_transient' {
  const result = error as { responseCode?: unknown; code?: unknown } | null;
  const code = result?.responseCode;
  if (typeof code === 'number' && code >= 400 && code < 500) return 'smtp_transient';
  return (typeof code === 'number' && code >= 500 && code < 600) || result?.code === 'EAUTH'
    ? 'smtp_permanent' : 'smtp_transient';
}

export function nextDelivery(options: WorkerOptions, job: Pick<Job, 'attempts' | 'deliverySecretExpiresAt'>, now: Date) {
  const delay = options.retryMs[Math.min(Math.max(0, job.attempts - 1), options.retryMs.length - 1)];
  const next = new Date(now.getTime() + delay);
  return job.attempts < options.maxAttempts && (!job.deliverySecretExpiresAt || next < job.deliverySecretExpiresAt) ? next : null;
}

@Injectable()
export class AuthEmailQueue {
  constructor(
    @InjectModel('outbox') private readonly outbox: Model<Job>,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
  ) {}

  claim(now = new Date()) {
    return this.outbox.findOneAndUpdate({
      ...event, attempts: { $lt: this.config.emailWorker.maxAttempts },
      $and: [{ $or: [{ eventType: 'auth.reset.confirmed' }, { deliverySecretExpiresAt: { $gt: now } }] }],
      $or: [
        { status: 'pending', nextAttemptAt: { $lte: now } },
        { status: 'processing', leaseUntil: { $lte: now } },
      ],
    }, {
      $set: { status: 'processing', leaseId: randomUUID(), leaseUntil: new Date(now.getTime() + this.config.emailWorker.leaseMs) },
      $inc: { attempts: 1 },
    }, { returnDocument: 'after', sort: { nextAttemptAt: 1, _id: 1 } }).select('+deliverySecret').lean();
  }

  owned(job: Job, now: Date) {
    return this.outbox.exists(this.fence(job, now));
  }

  async settle(job: Job, outcome: 'done' | Failure, now = new Date(), retry?: Date) {
    const result = await this.outbox.updateOne(this.fence(job, now), retry ? {
      $set: { status: 'pending', nextAttemptAt: retry, failureCode: 'smtp_transient' }, $unset: withoutLease,
    } : {
      $set: outcome === 'done' ? { status: 'done' } : { status: 'failed', failureCode: outcome },
      $unset: outcome === 'done' ? { ...withoutSecret, failureCode: '' } : withoutSecret,
    });
    return result.modifiedCount === 1;
  }

  async sweep(now = new Date()) {
    await this.outbox.updateMany({
      ...event, deliverySecretExpiresAt: { $lte: now },
    }, { $set: { status: 'failed', failureCode: 'expired' }, $unset: withoutSecret });
    await this.outbox.updateMany({
      ...event, attempts: { $gte: this.config.emailWorker.maxAttempts },
      $or: [{ status: 'pending' }, { status: 'processing', leaseUntil: { $lte: now } }],
    }, { $set: { status: 'failed', failureCode: 'delivery_exhausted' }, $unset: withoutSecret });
    await this.outbox.updateMany({
      ...event, status: { $in: ['failed', 'done'] }, deliverySecretExpiresAt: { $exists: true },
    }, { $unset: withoutSecret });
  }

  private fence(job: Job, now: Date) {
    return { eventType: job.eventType, _id: job._id, status: 'processing', leaseId: job.leaseId, leaseUntil: { $gt: now } };
  }
}

@Injectable()
export class AuthEmailWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthEmailWorker.name);
  private timer?: ReturnType<typeof setTimeout>;
  private active?: Promise<void>;
  private stopping = false;
  private readonly warnings = new WarningWindow();
  private phase = 'availability';

  constructor(
    private readonly queue: AuthEmailQueue,
    private readonly transport: MailTransport,
    private readonly encryption: DeliveryEncryption,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    private readonly identities: SessionIdentity,
    @InjectModel('users') private readonly users: Model<{ name: string; email: string }>,
    @InjectModel('tenants') private readonly tenants: Model<{ name: string }>,
    @InjectModel('authTokens') private readonly tokens: Model<{ expiresAt: Date; tokenHash: string; authVersion?: number }>,
    private readonly database: DatabaseLifecycle,
  ) {}

  onModuleInit() {
    if (this.config.emailWorker.enabled) this.schedule();
  }

  async onModuleDestroy() {
    this.stopping = true;
    clearTimeout(this.timer);
    await this.active?.catch(() => undefined);
  }

  runOnce() {
    if (this.stopping) return Promise.resolve();
    if (!this.active) this.active = this.drain().finally(() => { this.active = undefined; });
    return this.active;
  }

  private schedule() {
    if (this.stopping || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runOnce().catch(error => {
        const details = failureDiagnostics(error);
        const summary = this.warnings.record(this.phase + details.category);
        if (summary) this.logger.warn(JSON.stringify({
          message: 'Authentication email outbox poll failed', phase: this.phase,
          databaseAvailable: this.database.available, ...details, ...summary,
        }));
      }).finally(() => this.schedule());
    }, this.config.emailWorker.pollMs);
    this.timer.unref();
  }

  private async drain() {
    this.phase = 'availability';
    if (!this.database.available) return;
    await writablePrimary(this.database.connection);
    if (this.stopping || !this.database.available) return;
    this.phase = 'sweep';
    await this.queue.sweep();
    // One SMTP connection per worker. Other processes may claim separate jobs.
    for (let count = 0; count < this.config.emailWorker.batchSize && !this.stopping; count++) {
      if (!this.database.available) return;
      this.phase = 'claim';
      const job = await this.queue.claim();
      if (!job) break;
      if (!this.database.available || this.stopping) return;
      this.phase = 'delivery';
      await this.deliver(job);
    }
    this.warnings.reset();
  }

  private async deliver(job: Job) {
    if (!(await this.queue.owned(job, new Date()))) return;
    const prepared = await this.prepare(job);
    if (!this.database.available || this.stopping) return;
    if (typeof prepared === 'string') { await this.queue.settle(job, prepared); return; }

    if (!(await this.queue.owned(job, new Date())) || !this.database.available || this.stopping) return;
    const remaining = prepared.deadline ? prepared.deadline - Date.now() : Infinity;
    if (remaining <= 0) { await this.queue.settle(job, 'expired'); return; }
    const beforeLeaseEnd = job.leaseUntil.getTime() - Date.now() - 1000;
    if (beforeLeaseEnd <= 0) return;
    try {
      await this.transport.send(prepared.message, AbortSignal.timeout(Math.min(remaining, beforeLeaseEnd, this.config.emailWorker.smtpTimeoutMs)));
    } catch (error) {
      this.phase = 'settlement';
      const failure = smtpFailure(error);
      const now = new Date();
      const retry = failure === 'smtp_transient' ? nextDelivery(this.config.emailWorker, job, now) : null;
      await this.queue.settle(job, failure === 'smtp_transient' && !retry ? 'delivery_exhausted' : failure, now, retry ?? undefined);
      return;
    }
    this.phase = 'settlement';
    await this.queue.settle(job, 'done');
  }

  private async prepare(job: Job): Promise<{ message: MailMessage; deadline?: number } | Failure> {
    const jobId = job._id.toHexString();
    if (job.eventType === 'auth.reset.confirmed') {
      const user = await this.users.findOne({ _id: job.aggregateId, verifiedAt: { $type: 'date' } }).select('email').lean();
      if (!user || job.payload?.recipient !== user.email || !await this.tenants.exists({ _id: job.tenantId, ownerId: job.aggregateId })) return 'obsolete';
      return { message: passwordChangedEmail(user.email, jobId) };
    }

    const purpose = job.eventType === 'auth.verify' ? 'verify' : 'reset';
    let authVersion: number | undefined;
    if (purpose === 'reset') {
      try {
        const identity = await this.identities.resolve(job.aggregateId, undefined, job.tenantId);
        authVersion = identity.user.authVersion;
      } catch (error) {
        if (error instanceof UnauthorizedException) return 'obsolete';
        throw error;
      }
      if (!job.payload?.tokenId) return 'delivery_invalid';
    }
    const eligible = {
      userId: job.aggregateId, purpose, expiresAt: { $gt: new Date() },
      consumedAt: { $exists: false }, invalidatedAt: { $exists: false },
      ...(purpose === 'reset' ? { authVersion } : {}),
    };
    const [user, tenant, referencedToken] = await Promise.all([
      this.users.findOne({
        _id: job.aggregateId,
        ...(purpose === 'verify' ? { status: 'pending', verifiedAt: { $exists: false } } : { status: 'active', authVersion }),
      }).select('name email').lean(),
      this.tenants.findOne({
        _id: job.tenantId, ownerId: job.aggregateId,
        ...(purpose === 'verify' ? { status: 'pending', onboardingStatus: 'incomplete' } : { status: 'active' }),
      }).select('name').lean(),
      job.payload?.tokenId ? this.tokens.findOne({ ...eligible, _id: job.payload.tokenId }).select('expiresAt +tokenHash').lean() : null,
    ]);
    if (!user || !tenant || job.payload?.recipient !== user.email || (job.payload.tokenId && !referencedToken)) return 'obsolete';
    if (!job.deliverySecret || !job.deliverySecretExpiresAt) return 'delivery_invalid';
    let raw: string;
    try {
      raw = this.encryption.decrypt(job.deliverySecret, jobId);
    } catch {
      return 'delivery_invalid';
    }
    // Verification jobs queued before migration 002 contain only the recipient.
    const token = referencedToken ?? await this.tokens.findOne({ ...eligible, tokenHash: tokenHash(raw) }).select('expiresAt').lean();
    if (!token || (referencedToken && !matchesToken(raw, referencedToken.tokenHash))) return 'obsolete';

    const deadline = Math.min(token.expiresAt.getTime(), job.deliverySecretExpiresAt.getTime());
    const details = { recipient: user.email, ownerName: user.name, expiresAt: token.expiresAt, jobId };
    const message = purpose === 'verify'
      ? verificationEmail({ ...details, businessName: tenant.name, url: verificationUrl(this.config.frontendUrl, raw) })
      : passwordResetEmail({ ...details, url: passwordResetUrl(this.config.frontendUrl, raw) });
    return { message, deadline };
  }
}
