import { createHash, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { Injectable, Inject } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon from 'argon2';
import { pointpalConfig } from '../../config/provider';

@Injectable()
export class PasswordService {
  constructor(@Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}

  async hash(password: string) {
    if (!this.bounded(password) || Array.from(password).length < 12) throw new Error('Invalid password length');
    return argon.hash(password, this.options);
  }

  async verify(hash: string, password: string) {
    if (!this.bounded(password)) return false;
    return argon.verify(hash, password);
  }

  needsRehash(hash: string) {
    return !hash.startsWith('$argon2id$') || argon.needsRehash(hash, this.options);
  }

  private get options() { return { type: argon.argon2id, ...this.config.argon }; }
  private bounded(password: string) { return password.length <= 256 && Array.from(password).length <= 128; }
}

export type AccessClaims = { sub: string; tenant: string; session: string; authVersion: number };

function validClaims(c: AccessClaims) {
  return [c.sub, c.tenant, c.session].every(id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))
    && Number.isSafeInteger(c.authVersion) && c.authVersion >= 0;
}

@Injectable()
export class AccessTokenService {
  constructor(private readonly jwt: JwtService, @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}

  sign({ sub, tenant, session, authVersion }: AccessClaims) {
    const claims = { sub, tenant, session, authVersion };
    if (!validClaims(claims)) throw new Error('Invalid access claims');
    const { key, issuer, audience, seconds } = this.config.jwt;
    return this.jwt.sign(claims, { secret: key, algorithm: 'HS256', issuer, audience, expiresIn: seconds });
  }

  verify(token: string): AccessClaims {
    const { key, issuer, audience } = this.config.jwt;
    const claims = this.jwt.verify<AccessClaims & { exp?: number }>(token, { secret: key, algorithms: ['HS256'], issuer, audience });
    if (!Number.isSafeInteger(claims.exp) || !validClaims(claims)) throw new Error('Invalid access claims');
    const { sub, tenant, session, authVersion } = claims;
    return { sub, tenant, session, authVersion };
  }
}

export const OPAQUE_TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export function opaqueToken(seconds: number, now = Date.now()) {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: tokenHash(token), expiresAt: new Date(now + seconds * 1000) };
}

export function tokenHash(token: string) { return createHash('sha256').update(token).digest('hex'); }

export function matchesToken(token: string, hash: string) {
  return /^[a-f0-9]{64}$/.test(hash) && timingSafeEqual(Buffer.from(tokenHash(token), 'hex'), Buffer.from(hash, 'hex'));
}

export interface DeliverySecret {
  version: 1;
  keyId: string;
  nonce: string;
  ciphertext: string;
  tag: string;
}

@Injectable()
export class DeliveryEncryption {
  constructor(@Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}

  encrypt(secret: string, binding: string): DeliverySecret {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.config.outboxKey, nonce);
    cipher.setAAD(Buffer.from(binding));
    const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return { version: 1, keyId: 'v1', nonce: nonce.toString('base64url'), ciphertext: ciphertext.toString('base64url'), tag: cipher.getAuthTag().toString('base64url') };
  }

  decrypt(secret: DeliverySecret, binding: string) {
    if (secret.version !== 1 || secret.keyId !== 'v1') throw new Error('Unknown delivery secret format');
    const nonce = Buffer.from(secret.nonce, 'base64url');
    if (nonce.length !== 12) throw new Error('Invalid delivery nonce');
    const decipher = createDecipheriv('aes-256-gcm', this.config.outboxKey, nonce, { authTagLength: 16 });
    decipher.setAAD(Buffer.from(binding));
    decipher.setAuthTag(Buffer.from(secret.tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(secret.ciphertext, 'base64url')), decipher.final()]).toString('utf8');
  }
}
