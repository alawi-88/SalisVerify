import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Redis-backed token blacklist for JWT revocation.
 *
 * When a user logs out or their password changes, their token's JTI
 * is added to the blacklist with a TTL matching the token's remaining
 * lifetime. The JWT guard checks this blacklist on every request.
 *
 * Key format: `token:blacklist:<jti>`
 */
@Injectable()
export class TokenBlacklistService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenBlacklistService.name);
  private redis: Redis;

  async onModuleInit() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.redis = new Redis(redisUrl, {
      keyPrefix: 'salis:',
      retryStrategy: (times) => Math.min(times * 100, 3000),
      lazyConnect: true,
    });

    try {
      await this.redis.connect();
      this.logger.log('Token blacklist connected to Redis');
    } catch (error) {
      this.logger.error(`Failed to connect to Redis: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit();
    }
  }

  /**
   * Add a token to the blacklist.
   * @param jti - The JWT ID (unique identifier for the token)
   * @param expiresInSeconds - TTL in seconds (should match remaining token lifetime)
   */
  async blacklist(jti: string, expiresInSeconds: number): Promise<void> {
    if (!this.redis || this.redis.status !== 'ready') {
      this.logger.warn('Redis unavailable — token blacklist skipped');
      return;
    }

    const key = `token:blacklist:${jti}`;
    const ttl = Math.max(1, Math.ceil(expiresInSeconds));

    await this.redis.set(key, '1', 'EX', ttl);
    this.logger.debug(`Token blacklisted: jti=${jti}, ttl=${ttl}s`);
  }

  /**
   * Check if a token has been blacklisted.
   * @param jti - The JWT ID to check
   * @returns true if the token is blacklisted (revoked)
   */
  async isBlacklisted(jti: string): Promise<boolean> {
    if (!this.redis || this.redis.status !== 'ready') {
      // Fail open if Redis is unavailable (log warning)
      this.logger.warn('Redis unavailable — skipping blacklist check');
      return false;
    }

    const key = `token:blacklist:${jti}`;
    const result = await this.redis.exists(key);
    return result === 1;
  }

  /**
   * Blacklist all tokens for a specific user by storing a "revoke-before" timestamp.
   * Any token issued before this timestamp is considered revoked.
   * Used for password changes where all sessions should be invalidated.
   *
   * @param userId - The user ID
   * @param tenantId - The tenant ID
   */
  async revokeAllForUser(userId: string, tenantId: string): Promise<void> {
    if (!this.redis || this.redis.status !== 'ready') {
      this.logger.warn('Redis unavailable — user token revocation skipped');
      return;
    }

    const key = `token:revoke-before:${tenantId}:${userId}`;
    const now = Math.floor(Date.now() / 1000);
    // Keep for 7 days (max refresh token lifetime)
    await this.redis.set(key, now.toString(), 'EX', 7 * 24 * 60 * 60);
    this.logger.log(`All tokens revoked for user=${userId} tenant=${tenantId}`);
  }

  /**
   * Check if a token was issued before the user's revocation timestamp.
   * @param userId - The user ID
   * @param tenantId - The tenant ID
   * @param issuedAt - The token's `iat` claim (Unix timestamp)
   * @returns true if the token should be considered revoked
   */
  async isRevokedByTimestamp(userId: string, tenantId: string, issuedAt: number): Promise<boolean> {
    if (!this.redis || this.redis.status !== 'ready') {
      return false;
    }

    const key = `token:revoke-before:${tenantId}:${userId}`;
    const revokedBefore = await this.redis.get(key);
    if (!revokedBefore) return false;

    return issuedAt < parseInt(revokedBefore, 10);
  }
}
