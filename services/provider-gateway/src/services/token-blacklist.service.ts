import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Redis-backed token blacklist for admin JWT revocation.
 *
 * Mirrors the identity-service TokenBlacklistService — we keep a local copy
 * here because provider-gateway owns admin auth until Phase D consolidates
 * it into identity-service. Both services share the same key prefix
 * (`salis:token:blacklist:<jti>`) and same Redis, so an admin logout in
 * either service revokes the token globally.
 *
 * Key design: blacklist the token's `jti` claim (not the raw token) so the
 * key is short and bounded. TTL matches the token's remaining lifetime so
 * expired blacklist entries self-clean.
 */
@Injectable()
export class AdminTokenBlacklistService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminTokenBlacklistService.name);
  private redis!: Redis;

  async onModuleInit() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.redis = new Redis(redisUrl, {
      keyPrefix: 'salis:',
      retryStrategy: (times) => Math.min(times * 100, 3000),
      lazyConnect: true,
    });
    try {
      await this.redis.connect();
      this.logger.log('Admin token blacklist connected to Redis');
    } catch (error) {
      this.logger.error(`Failed to connect to Redis: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.redis) await this.redis.quit();
  }

  /**
   * Add a token to the blacklist by its JTI claim.
   * @param jti - JWT ID from the token's payload
   * @param expiresInSeconds - TTL; should equal the token's remaining lifetime
   */
  async blacklist(jti: string, expiresInSeconds: number): Promise<void> {
    if (!this.redis || this.redis.status !== 'ready') {
      this.logger.warn('Redis unavailable — admin token blacklist skipped');
      return;
    }
    const ttl = Math.max(1, Math.ceil(expiresInSeconds));
    await this.redis.set(`token:blacklist:${jti}`, '1', 'EX', ttl);
    this.logger.debug(`Admin token blacklisted: jti=${jti}, ttl=${ttl}s`);
  }

  /**
   * Check if a token has been blacklisted. Fails open (returns false) if
   * Redis is unreachable — matches identity-service behaviour.
   */
  async isBlacklisted(jti: string): Promise<boolean> {
    if (!this.redis || this.redis.status !== 'ready') {
      this.logger.warn('Redis unavailable — skipping admin blacklist check');
      return false;
    }
    const exists = await this.redis.exists(`token:blacklist:${jti}`);
    return exists === 1;
  }
}
