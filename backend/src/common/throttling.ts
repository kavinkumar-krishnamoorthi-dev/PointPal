import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { ThrottlerStorage, ThrottlerException, getStorageToken } from '@nestjs/throttler';
import { pointpalConfig } from '../config/provider';
import { throttleIdentity } from './http';

type Policy = Exclude<keyof ConfigType<typeof pointpalConfig>['rates'], 'resendCooldownSeconds' | 'recoveryCooldownSeconds'>;

@Injectable()
export class RequestThrottling {
  constructor(
    @Inject(getStorageToken()) private readonly storage: ThrottlerStorage,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
  ) {}

  async consume(policy: Policy | 'resendCooldown', contextKey: string) {
    const { limit, ttl } = policy === 'resendCooldown'
      ? { limit: 1, ttl: this.config.rates.resendCooldownSeconds * 1000 }
      : this.config.rates[policy];
    const result = await this.storage.increment(`${policy}:${throttleIdentity(contextKey)}`, ttl, limit, ttl, policy);
    if (result.isBlocked) throw new ThrottlerException();
  }
}
