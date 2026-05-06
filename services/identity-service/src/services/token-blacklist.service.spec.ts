import { TokenBlacklistService } from './token-blacklist.service';

describe('TokenBlacklistService', () => {
  let service: TokenBlacklistService;
  let mockRedis: any;

  beforeEach(() => {
    jest.clearAllMocks();

    // ioredis is mocked by test-setup.ts — grab the mock instance
    const Redis = require('ioredis');
    mockRedis = new Redis();
    // Reset mock implementations to defaults
    mockRedis.set.mockResolvedValue('OK');
    mockRedis.get.mockResolvedValue(null);
    mockRedis.exists.mockResolvedValue(0);

    service = new TokenBlacklistService();
    // Inject the mock redis directly, bypassing onModuleInit
    (service as any).redis = mockRedis;
  });

  describe('blacklist', () => {
    it('should SET the key with EX TTL', async () => {
      await service.blacklist('jti-abc', 3600);

      expect(mockRedis.set).toHaveBeenCalledWith('token:blacklist:jti-abc', '1', 'EX', 3600);
    });

    it('should enforce a minimum TTL of 1 second', async () => {
      await service.blacklist('jti-short', 0.3);

      expect(mockRedis.set).toHaveBeenCalledWith('token:blacklist:jti-short', '1', 'EX', 1);
    });

    it('should ceil fractional TTL values', async () => {
      await service.blacklist('jti-frac', 2.1);

      expect(mockRedis.set).toHaveBeenCalledWith('token:blacklist:jti-frac', '1', 'EX', 3);
    });

    it('should skip if Redis is unavailable (status not ready)', async () => {
      (service as any).redis = { ...mockRedis, status: 'connecting' };

      await service.blacklist('jti-x', 100);

      expect(mockRedis.set).not.toHaveBeenCalled();
    });

    it('should skip if redis is null', async () => {
      (service as any).redis = null;

      // Should not throw
      await expect(service.blacklist('jti-y', 100)).resolves.toBeUndefined();
    });
  });

  describe('isBlacklisted', () => {
    it('should return true when EXISTS returns 1', async () => {
      mockRedis.exists.mockResolvedValue(1);

      const result = await service.isBlacklisted('jti-blocked');

      expect(result).toBe(true);
      expect(mockRedis.exists).toHaveBeenCalledWith('token:blacklist:jti-blocked');
    });

    it('should return false when EXISTS returns 0', async () => {
      mockRedis.exists.mockResolvedValue(0);

      const result = await service.isBlacklisted('jti-ok');

      expect(result).toBe(false);
    });

    it('should return false if Redis is unavailable', async () => {
      (service as any).redis = { ...mockRedis, status: 'connecting' };

      const result = await service.isBlacklisted('jti-z');

      expect(result).toBe(false);
    });
  });

  describe('revokeAllForUser', () => {
    it('should SET revoke-before timestamp with 7-day TTL', async () => {
      const beforeTs = Math.floor(Date.now() / 1000);
      await service.revokeAllForUser('user-1', 'tenant-1');
      const afterTs = Math.floor(Date.now() / 1000);

      expect(mockRedis.set).toHaveBeenCalledTimes(1);
      const args = mockRedis.set.mock.calls[0];
      expect(args[0]).toBe('token:revoke-before:tenant-1:user-1');
      const storedTimestamp = parseInt(args[1], 10);
      expect(storedTimestamp).toBeGreaterThanOrEqual(beforeTs);
      expect(storedTimestamp).toBeLessThanOrEqual(afterTs);
      expect(args[2]).toBe('EX');
      expect(args[3]).toBe(7 * 24 * 60 * 60);
    });

    it('should skip if Redis is unavailable', async () => {
      (service as any).redis = null;

      await expect(service.revokeAllForUser('user-1', 'tenant-1')).resolves.toBeUndefined();
    });
  });

  describe('isRevokedByTimestamp', () => {
    it('should return true if token iat is before revoke-before timestamp', async () => {
      const revokeTs = Math.floor(Date.now() / 1000);
      mockRedis.get.mockResolvedValue(revokeTs.toString());

      const result = await service.isRevokedByTimestamp('user-1', 'tenant-1', revokeTs - 100);

      expect(result).toBe(true);
      expect(mockRedis.get).toHaveBeenCalledWith('token:revoke-before:tenant-1:user-1');
    });

    it('should return false if token iat is after revoke-before timestamp', async () => {
      const revokeTs = Math.floor(Date.now() / 1000) - 200;
      mockRedis.get.mockResolvedValue(revokeTs.toString());

      const result = await service.isRevokedByTimestamp('user-1', 'tenant-1', revokeTs + 100);

      expect(result).toBe(false);
    });

    it('should return false if no revoke-before key exists', async () => {
      mockRedis.get.mockResolvedValue(null);

      const result = await service.isRevokedByTimestamp('user-1', 'tenant-1', 1234567890);

      expect(result).toBe(false);
    });

    it('should return false if Redis is unavailable', async () => {
      (service as any).redis = null;

      const result = await service.isRevokedByTimestamp('user-1', 'tenant-1', 1234567890);

      expect(result).toBe(false);
    });
  });
});
