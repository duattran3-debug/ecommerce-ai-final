import { Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

export const AI_RATE_COUNTER = Symbol('AI_RATE_COUNTER');
export const AI_RATE_LIMIT_PER_MINUTE = 10;

export interface RateCounter {
  /** Increments the counter of `key` (fixed window of `windowSec`) and returns the new count. */
  hit(key: string, windowSec: number): Promise<number>;
}

/** Per-process fallback / test double. */
export class InMemoryRateCounter implements RateCounter {
  private readonly counts = new Map<string, number>();
  hit(key: string): Promise<number> {
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return Promise.resolve(n);
  }
}

/** Redis fixed-window counter. If Redis is unreachable it degrades to a per-process counter (never blocks chat). */
export class RedisRateCounter implements RateCounter, OnModuleDestroy {
  private readonly logger = new Logger(RedisRateCounter.name);
  private readonly client: Redis;
  private readonly fallback = new InMemoryRateCounter();

  constructor(url: string) {
    this.client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.client.on('error', () => undefined); // reported per call below, avoid unhandled 'error' events
  }

  async hit(key: string, windowSec: number): Promise<number> {
    try {
      if (this.client.status === 'wait') await this.client.connect();
      const res = await this.client
        .multi()
        .incr(key)
        .expire(key, windowSec)
        .exec();
      const count = res?.[0]?.[1];
      if (typeof count !== 'number') throw new Error('unexpected Redis reply');
      return count;
    } catch (e) {
      this.logger.warn(
        `Redis rate limit unavailable, using in-memory counter: ${(e as Error).message}`,
      );
      return this.fallback.hit(key);
    }
  }

  onModuleDestroy(): void {
    this.client.disconnect();
  }
}
