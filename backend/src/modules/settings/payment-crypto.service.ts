import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { mongo } from 'mongoose';
import { SettingsError } from '../../common/http';
import { pointpalConfig } from '../../config/provider';
import { Group, PaymentValues, validateGroup } from './preferences.dto';
import type { Scope } from './settings.repository';

export const paymentUnavailable = () => new SettingsError('PAYMENT_UNAVAILABLE');
export type PaymentContext = { tenant:string; seller:string };
export function contextOf(scope:Scope):PaymentContext {
  return {tenant:scope.tenantId.toHexString(),seller:scope.seller._id.toHexString()};
}
export type Envelope = {
  schema:1; kid:string; nonce:mongo.Binary; ciphertext:mongo.Binary; tag:mongo.Binary;
};

function associatedData({tenant,seller}:PaymentContext, group:Group, kid:string) {
  const parts = ['PointPalPayment','1',kid,tenant,seller,group];
  return Buffer.concat(parts.flatMap(part => {
    const bytes = Buffer.from(part,'utf8');
    const size = Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    return [size,bytes];
  }));
}

function binary(raw:unknown, size?:number) {
  if (!(raw instanceof mongo.Binary) || raw.sub_type !== 0) throw paymentUnavailable();
  const bytes = raw.value();
  if (!bytes.length || bytes.length > 4096 || (size && bytes.length !== size)) throw paymentUnavailable();
  return bytes;
}

@Injectable()
export class PaymentCrypto {
  // Additional local guard. Key custody must account for other processes and restarts.
  private readonly invocations = new Map<string,number>();
  constructor(@Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>) {}

  active() {
    const ring = this.config.paymentKeys;
    if (!ring || !ring.keys.has(ring.active)) throw paymentUnavailable();
    return ring;
  }

  seal(ctx:PaymentContext, group:Group, value:PaymentValues[Group]):Envelope {
    const {active:kid,keys} = this.active();
    const count = this.invocations.get(kid) ?? 0;
    if (count >= 0xffffffff) throw paymentUnavailable();
    this.invocations.set(kid,count+1);
    const plain = Buffer.from(JSON.stringify(value),'utf8');
    try {
      if (plain.length > 4096) throw paymentUnavailable();
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm',keys.get(kid)!,nonce,{authTagLength:16});
      cipher.setAAD(associatedData(ctx,group,kid));
      const ciphertext = Buffer.concat([cipher.update(plain),cipher.final()]);
      return {schema:1,kid,nonce:new mongo.Binary(nonce),ciphertext:new mongo.Binary(ciphertext),
        tag:new mongo.Binary(cipher.getAuthTag())};
    } catch { throw paymentUnavailable(); }
    finally { plain.fill(0); }
  }

  open<G extends Group>(ctx:PaymentContext, group:G, envelope:Envelope):PaymentValues[G] {
    let plain:Buffer|undefined;
    try {
      if (envelope.schema !== 1 || Object.keys(envelope).sort().join(',') !== 'ciphertext,kid,nonce,schema,tag') {
        throw paymentUnavailable();
      }
      const key = this.config.paymentKeys?.keys.get(envelope.kid);
      if (!key) throw paymentUnavailable();
      const decipher = createDecipheriv('aes-256-gcm',key,binary(envelope.nonce,12),{authTagLength:16});
      decipher.setAAD(associatedData(ctx,group,envelope.kid));
      decipher.setAuthTag(binary(envelope.tag,16));
      plain = decipher.update(binary(envelope.ciphertext));
      decipher.final();
      const raw:unknown = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));
      const normalized = validateGroup(group,raw);
      if (!isDeepStrictEqual(raw,normalized)) throw paymentUnavailable();
      return normalized as PaymentValues[G];
    } catch { throw paymentUnavailable(); }
    finally { plain?.fill(0); }
  }
}
