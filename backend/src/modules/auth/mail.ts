import { Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import nodemailer, { Transporter } from 'nodemailer';
import { pointpalConfig } from '../../config/provider';
import { DatabaseModule } from '../../database/database.module';
import { DeliveryEncryption } from './security';

export interface MailMessage { to: string; subject: string; text: string; html?: string; messageId?: string; }
export abstract class MailTransport { abstract send(message: MailMessage, signal?: AbortSignal): Promise<void>; }

export class SmtpTransport extends MailTransport implements OnModuleDestroy {
  private readonly transport: Transporter;
  constructor(private readonly config: ConfigType<typeof pointpalConfig>['smtp']) {
    super();
    this.transport = nodemailer.createTransport({
      host: config.host, port: config.port, secure: config.secure, auth: config.auth,
      ignoreTLS: !config.secure, connectionTimeout: 5000, socketTimeout: 10000,
      disableFileAccess: true, disableUrlAccess: true,
    });
  }

  async send(message: MailMessage, signal?: AbortSignal) {
    const options = { ...message, from: this.config.sender, signal };
    await this.transport.sendMail(options);
  }
  onModuleDestroy() { this.transport.close(); }
}

type EmailJob = {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  purpose: 'verify' | 'reset';
  recipient: string;
  token: string;
  tokenId?: Types.ObjectId;
  expiresAt: Date;
  dedupeKey: string;
};

@Injectable()
export class EmailOutbox {
  constructor(@InjectModel('outbox') private readonly model: Model<unknown>, private readonly encryption: DeliveryEncryption) {}

  async enqueue(job: EmailJob, session: ClientSession) {
    const _id = new Types.ObjectId();
    await new this.model({
      _id, tenantId: job.tenantId, aggregateId: job.userId, eventType: `auth.${job.purpose}`,
      dedupeKey: job.dedupeKey, payload: { recipient: job.recipient, ...(job.tokenId ? { tokenId: job.tokenId } : {}) }, status: 'pending', attempts: 0,
      nextAttemptAt: new Date(), deliverySecret: this.encryption.encrypt(job.token, _id.toHexString()),
      deliverySecretExpiresAt: job.expiresAt,
    }).save({ session });
  }

  async enqueueResetConfirmation(job: { tenantId: Types.ObjectId; userId: Types.ObjectId; recipient: string; dedupeKey: string }, session: ClientSession) {
    await new this.model({
      tenantId: job.tenantId, aggregateId: job.userId, eventType: 'auth.reset.confirmed', dedupeKey: job.dedupeKey,
      payload: { recipient: job.recipient }, status: 'pending', attempts: 0, nextAttemptAt: new Date(),
    }).save({ session });
  }

  async cancelTokenEmails(purpose: EmailJob['purpose'], tenantId: Types.ObjectId, userId: Types.ObjectId, session: ClientSession) {
    await this.model.updateMany({
      tenantId, aggregateId: userId, eventType: `auth.${purpose}`, status: { $in: ['pending', 'processing'] },
    }, {
      $set: { status: 'failed', failureCode: 'obsolete' },
      $unset: { deliverySecret: '', deliverySecretExpiresAt: '', leaseId: '', leaseUntil: '' },
    }, { session });
  }

}

@Module({
  imports: [DatabaseModule],
  providers: [
    DeliveryEncryption, EmailOutbox,
    { provide: MailTransport, inject: [pointpalConfig.KEY], useFactory: (config: ConfigType<typeof pointpalConfig>) => new SmtpTransport(config.smtp) },
  ],
  exports: [MailTransport, EmailOutbox, DeliveryEncryption],
})
export class AuthMailModule {}
