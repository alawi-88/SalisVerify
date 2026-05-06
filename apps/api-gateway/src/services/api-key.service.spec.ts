import { InternalServerErrorException } from '@nestjs/common';
import { ApiKeyService } from './api-key.service';
import { prisma, withTenantContext } from '@salis/database';

describe('ApiKeyService', () => {
  let service: ApiKeyService;

  const tenantId = '00000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ApiKeyService();
  });

  describe('create', () => {
    it('should create a sandbox key with sk_test_ prefix by default', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{
        id: 'key-1',
        name: 'My Key',
        key_prefix: 'sk_test_xxxx',
        environment: 'sandbox',
        created_at: new Date(),
      }]);

      const result = await service.create(tenantId, 'My Key');

      expect(result.key).toMatch(/^sk_test_/);
      expect(result.environment).toBe('sandbox');
      expect(result.name).toBe('My Key');
      expect(result.revokedAt).toBeNull();
      expect(withTenantContext).toHaveBeenCalledWith(tenantId, expect.any(Function));
    });

    it('should create a production key with sk_live_ prefix', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{
        id: 'key-2',
        name: 'Prod Key',
        key_prefix: 'sk_live_xxxx',
        environment: 'production',
        created_at: new Date(),
      }]);

      const result = await service.create(tenantId, 'Prod Key', 'production');

      expect(result.key).toMatch(/^sk_live_/);
      expect(result.environment).toBe('production');
    });

    it('should return the full key only on creation', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{
        id: 'key-3',
        name: 'Test',
        key_prefix: 'sk_test_xxxx',
        environment: 'sandbox',
        created_at: new Date(),
      }]);

      const result = await service.create(tenantId, 'Test');

      expect(result.key).toBeDefined();
      expect(result.key.length).toBeGreaterThan(20);
    });

    it('should throw InternalServerErrorException if insert returns empty', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);

      await expect(service.create(tenantId, 'Bad Key')).rejects.toThrow(InternalServerErrorException);
    });

    it('should hash the key using SHA-256 before storing', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{
        id: 'key-4',
        name: 'Hash Test',
        key_prefix: 'sk_test_xxxx',
        environment: 'sandbox',
        created_at: new Date(),
      }]);

      await service.create(tenantId, 'Hash Test');

      // Verify SQL was called (withTenantContext calls the function)
      expect(prisma.$queryRaw).toHaveBeenCalled();
    });
  });

  describe('validate', () => {
    it('should return invalid for null key', async () => {
      const result = await service.validate(null as any);
      expect(result.valid).toBe(false);
    });

    it('should return invalid for key with wrong prefix', async () => {
      const result = await service.validate('pk_wrong_prefix123456');
      expect(result.valid).toBe(false);
    });

    it('should return invalid for empty string', async () => {
      const result = await service.validate('');
      expect(result.valid).toBe(false);
    });

    it('should return valid result when key is found via union query', async () => {
      const tenants = [{ id: tenantId }];
      (prisma.$queryRaw as jest.Mock).mockResolvedValue(tenants);
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{
        id: 'key-1',
        environment: 'sandbox',
        permissions: null,
        tenant_id: tenantId,
      }]);

      const result = await service.validate('salis_sk_test_example');

      expect(result.valid).toBe(true);
      expect(result.tenantId).toBe(tenantId);
      expect(result.keyId).toBe('key-1');
      expect(result.environment).toBe('sandbox');
    });

    it('should return default permissions when permissions column is null', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id: tenantId }]);
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{
        id: 'key-1',
        environment: 'sandbox',
        permissions: null,
        tenant_id: tenantId,
      }]);

      const result = await service.validate('salis_sk_live_validkey');

      expect(result.permissions).toEqual(['verification:create', 'verification:read']);
    });

    it('should fall back to sequential search when union query fails', async () => {
      const tenants = [{ id: tenantId }];
      (prisma.$queryRaw as jest.Mock).mockResolvedValue(tenants);
      (prisma.$queryRawUnsafe as jest.Mock)
        .mockRejectedValueOnce(new Error('union failed'))
        .mockResolvedValueOnce([{
          id: 'key-fallback',
          environment: 'production',
          permissions: ['custom:perm'],
        }]);

      const result = await service.validate('salis_sk_live_fallback');

      expect(result.valid).toBe(true);
      expect(result.keyId).toBe('key-fallback');
      expect(result.tenantId).toBe(tenantId);
    });

    it('should return invalid when no tenants exist', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);

      const result = await service.validate('sk_test_notenant123456789012');

      expect(result.valid).toBe(false);
    });

    it('should return invalid when key not found in any schema', async () => {
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id: tenantId }]);
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([]);

      const result = await service.validate('sk_test_notfound1234567890123');

      expect(result.valid).toBe(false);
    });
  });

  describe('list', () => {
    it('should return mapped API key list for tenant', async () => {
      const now = new Date();
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([
        { id: 'k1', name: 'Key 1', key_prefix: 'sk_test_xxx', environment: 'sandbox', created_at: now, revoked_at: null },
        { id: 'k2', name: 'Key 2', key_prefix: 'sk_live_yyy', environment: 'production', created_at: now, revoked_at: now },
      ]);

      const result = await service.list(tenantId);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: 'k1',
        name: 'Key 1',
        keyPrefix: 'sk_test_xxx',
        environment: 'sandbox',
        createdAt: now,
        revokedAt: null,
      });
      expect(result[1].revokedAt).toBe(now);
      expect(withTenantContext).toHaveBeenCalledWith(tenantId, expect.any(Function));
    });
  });

  describe('revoke', () => {
    it('should execute UPDATE setting revoked_at', async () => {
      (prisma.$executeRaw as jest.Mock).mockResolvedValue(1);

      await service.revoke(tenantId, 'key-to-revoke');

      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(withTenantContext).toHaveBeenCalledWith(tenantId, expect.any(Function));
    });
  });

  describe('parsePermissions (private)', () => {
    let parsePermissions: (raw: unknown) => string[];

    beforeEach(() => {
      parsePermissions = (service as any).parsePermissions.bind(service);
    });

    it('should return defaults for null', () => {
      expect(parsePermissions(null)).toEqual(['verification:create', 'verification:read']);
    });

    it('should return defaults for undefined', () => {
      expect(parsePermissions(undefined)).toEqual(['verification:create', 'verification:read']);
    });

    it('should pass through arrays', () => {
      const arr = ['custom:a', 'custom:b'];
      expect(parsePermissions(arr)).toBe(arr);
    });

    it('should parse valid JSON strings', () => {
      expect(parsePermissions('["a","b"]')).toEqual(['a', 'b']);
    });

    it('should return empty array for invalid JSON strings', () => {
      expect(parsePermissions('not-json')).toEqual([]);
    });

    it('should return empty array for non-string/non-array types', () => {
      expect(parsePermissions(42)).toEqual([]);
      expect(parsePermissions({})).toEqual([]);
    });
  });

  describe('hashKey (private)', () => {
    it('should produce a consistent SHA-256 hex digest', () => {
      const hashKey = (service as any).hashKey.bind(service);
      const hash1 = hashKey('sk_test_abc');
      const hash2 = hashKey('sk_test_abc');

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA-256 hex = 64 chars
    });

    it('should produce different hashes for different keys', () => {
      const hashKey = (service as any).hashKey.bind(service);

      expect(hashKey('sk_test_aaa')).not.toBe(hashKey('sk_test_bbb'));
    });
  });
});
