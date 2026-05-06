import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the window resets. 0 if allowed. */
  retryAfter: number;
}

/**
 * Redis-backed fixed-window rate limiter.
 *
 * Uses INCR + EXPIRE pattern: the first request in a window creates the key
 * and sets its TTL; subsequent requests increment the counter. When the
 * counter exceeds `limit`, further requests are rejected until the key
 * expires.
 *
 * Simple by design — no sliding window, no token bucket. For auth endpoints
 * this is more than adequate: we just want brute-force protection.
 */
@Injectable()
export class RateLimitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RateLimitService.name);
  private redis!: Redis;

  async onModuleInit() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.redis = new Redis(redisUrl, {
      keyPrefix: 'salis:ratelimit:',
      retryStrategy: (times) => Math.min(times * 100, 3000),
      lazyConnect: true,
    });
    try {
      await this.redis.connect();
      this.logger.log('Rate limiter connected to Redis');
    } catch (error) {
      this.logger.error(`Failed to connect to Redis: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.redis) await this.redis.quit();
  }

  /**
   * Check whether an action is allowed under the given rate limit.
   *
   * If Redis is unavailable, the request is allowed (fail-open). That's the
   * right trade-off for auth endpoints: better to let a request through than
   * to DoS legitimate users when infra has a blip. Brute-force protection
   * still works whenever Redis is reachable.
   */
  async check(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    if (!this.redis || this.redis.status !== 'ready') {
      this.logger.warn(`Redis unavailable — rate limit check skipped for ${key}`);
      return { allowed: true, limit, remaining: limit, retryAfter: 0 };
    }

    try {
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, windowSeconds);
      }
      const ttl = count > limit ? await this.redis.ttl(key) : 0;
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        retryAfter: Math.max(0, ttl),
      };
    } catch (error) {
      this.logger.error(`Rate limit check errored for ${key}: ${(error as Error).message}`);
      return { allowed: true, limit, remaining: limit, retryAfter: 0 };
    }
  }
}
