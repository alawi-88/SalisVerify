import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Redis-backed distributed lock.
 *
 * Uses `SET NX EX` to acquire. Each lock carries a random token so that only
 * the acquirer can release it (preventing a cron job that overran its TTL
 * from deleting a lock newly acquired by another instance).
 *
 * This is the lightest correct primitive — not full Redlock, which requires
 * multiple Redis nodes for fault tolerance. For our scale (1 Redis on Railway)
 * a single-node lock is equivalent in practice.
 */
@Injectable()
export class DistributedLockService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DistributedLockService.name);
  private redis!: Redis;

  async onModuleInit() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.redis = new Redis(redisUrl, {
      keyPrefix: 'salis:lock:',
      retryStrategy: (times) => Math.min(times * 100, 3000),
      lazyConnect: true,
    });
    try {
      await this.redis.connect();
      this.logger.log('Distributed lock connected to Redis');
    } catch (error) {
      this.logger.error(`Failed to connect to Redis: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.redis) await this.redis.quit();
  }

  /**
   * Try to acquire a lock. Returns a release token on success, or null if
   * another holder already has the lock.
   *
   * @param key   Lock identifier (will be prefixed with `salis:lock:`)
   * @param ttlSeconds  How long the lock should survive if the holder crashes
   */
  async acquire(key: string, ttlSeconds: number): Promise<string | null> {
    if (!this.redis || this.redis.status !== 'ready') {
      // If Redis is down, fail-safe: don't acquire, skip the work. That's
      // safer than running potentially-duplicated work without a lock.
      this.logger.warn(`Redis unavailable — skipping lock acquisition for ${key}`);
      return null;
    }

    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const result = await this.redis.set(key, token, 'EX', ttlSeconds, 'NX');
      return result === 'OK' ? token : null;
    } catch (error) {
      this.logger.error(`Lock acquire error for ${key}: ${(error as Error).message}`);
      return null;
    }
  }

  /**
   * Release a lock, but only if we still hold it (token matches).
   * Uses a Lua script for atomicity.
   */
  async release(key: string, token: string): Promise<void> {
    if (!this.redis || this.redis.status !== 'ready') return;

    // CAS-release: only DEL if the current value matches our token.
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    try {
      await this.redis.eval(script, 1, key, token);
    } catch (error) {
      this.logger.warn(`Lock release error for ${key}: ${(error as Error).message}`);
    }
  }

  /**
   * Convenience helper: run a callback under lock. Returns null if the lock
   * couldn't be acquired, otherwise the callback's result.
   */
  async withLock<T>(
    key: string,
    ttlSeconds: number,
    fn: () => Promise<T>,
  ): Promise<T | null> {
    const token = await this.acquire(key, ttlSeconds);
    if (!token) return null;
    try {
      return await fn();
    } finally {
      await this.release(key, token);
    }
  }
}
