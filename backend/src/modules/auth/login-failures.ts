import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { ThrottlerException } from '@nestjs/throttler';
import { throttleIdentity } from '../../common/http';
import { pointpalConfig } from '../../config/provider';

type AccountWindow = { failures: number; inFlight: number; until: number };

@Injectable()
export class LoginFailures {
  private readonly windows = new Map<string, AccountWindow>();
  private nextSweep = 0;

  constructor(@Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}

  async check<T>(emailNormalized: string, authenticate: () => Promise<T>, policy: 'loginAccount' | 'changePasswordAccount' = 'loginAccount'): Promise<T> {
    const key = throttleIdentity(policy + ':' + emailNormalized);
    const { limit, ttl } = this.config.rates[policy];
    const now = Date.now();
    if (now >= this.nextSweep) {
      for (const [id, window] of this.windows) if (window.inFlight === 0 && window.until <= now) this.windows.delete(id);
      this.nextSweep = now + 60000;
    }
    let window = this.windows.get(key);
    if (!window) {
      if (this.windows.size >= 10000) throw new ThrottlerException();
      window = { failures: 0, inFlight: 0, until: now + ttl };
      this.windows.set(key, window);
    }
    if (window.until <= now) {
      window.failures = 0;
      window.until = now + ttl;
    }
    if (window.failures + window.inFlight >= limit) throw new ThrottlerException();
    window.inFlight++;
    try {
      const result = await authenticate();
      if (policy === 'loginAccount') {
        window.failures = 0;
        window.until = Date.now() + ttl;
      }
      return result;
    } catch (error) {
      if (error instanceof UnauthorizedException) window.failures++;
      throw error;
    } finally {
      window.inFlight--;
      if (!window.inFlight && !window.failures) this.windows.delete(key);
    }
  }

  clearPasswordChangeFailures(userId: string) {
    const key = throttleIdentity('changePasswordAccount:' + userId);
    const window = this.windows.get(key);
    if (window) window.failures = 0;
  }
}
