import { BadRequestException, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { PlatformSecretsService } from './platform-secrets.service';

describe('PlatformSecretsService', () => {
  let service: PlatformSecretsService;
  let mockPrisma: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    process.env.PLATFORM_SECRET_KEY = 'test-master-key-for-unit-tests';
    process.env.NODE_ENV = 'test';

    service = new PlatformSecretsService();

    // Replace the auto-created PrismaClient with our mock
    mockPrisma = {
      platformSecrets: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      platformSecretsAudit: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
    };
    (service as any).prisma = mockPrisma;

    // Initialize to derive the master key
    await service.onModuleInit();
  });

  describe('onModuleInit', () => {
    it('should derive master key from PLATFORM_SECRET_KEY', async () => {
      expect((service as any).masterKey).toBeInstanceOf(Buffer);
      expect((service as any).masterKey!.length).toBe(32);
    });

    it('should derive master key from DATABASE_URL when PLATFORM_SECRET_KEY is not set (non-prod)', async () => {
      delete process.env.PLATFORM_SECRET_KEY;
      process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';

      const svc = new PlatformSecretsService();
      (svc as any).prisma = mockPrisma;
      await svc.onModuleInit();

      expect((svc as any).masterKey).toBeInstanceOf(Buffer);
      expect((svc as any).masterKey!.length).toBe(32);
    });

    it('should throw in production without PLATFORM_SECRET_KEY', async () => {
      delete process.env.PLATFORM_SECRET_KEY;
      process.env.NODE_ENV = 'production';

      const svc = new PlatformSecretsService();

      await expect(svc.onModuleInit()).rejects.toThrow('PLATFORM_SECRET_KEY is required in production');

      // Restore
      process.env.NODE_ENV = 'test';
    });
  });

  describe('setSecret', () => {
    it('should create a new secret when none exists', async () => {
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(null);
      mockPrisma.platformSecrets.create.mockResolvedValue({ id: 'sec-1', key: 'GROQ_API_KEY' });

      await service.setSecret('GROQ_API_KEY', 'gsk_test123');

      expect(mockPrisma.platformSecrets.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          key: 'GROQ_API_KEY',
          encryptedValue: expect.any(Buffer),
          iv: expect.any(Buffer),
          authTag: expect.any(Buffer),
        }),
      });
      // Audit log
      expect(mockPrisma.platformSecretsAudit.create).toHaveBeenCalled();
    });

    it('should update existing secret', async () => {
      const existing = { id: 'sec-existing', key: 'GROQ_API_KEY', description: 'old', category: 'llm', deletedAt: null };
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(existing);
      mockPrisma.platformSecrets.update.mockResolvedValue(existing);

      await service.setSecret('GROQ_API_KEY', 'gsk_new_value');

      expect(mockPrisma.platformSecrets.update).toHaveBeenCalledWith({
        where: { id: 'sec-existing' },
        data: expect.objectContaining({
          encryptedValue: expect.any(Buffer),
          iv: expect.any(Buffer),
          authTag: expect.any(Buffer),
          deletedAt: null,
        }),
      });
    });

    it('should reactivate a soft-deleted secret', async () => {
      const deleted = { id: 'sec-del', key: 'GROQ_API_KEY', description: 'x', category: 'llm', deletedAt: new Date() };
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(deleted);
      mockPrisma.platformSecrets.update.mockResolvedValue(deleted);

      await service.setSecret('GROQ_API_KEY', 'gsk_reactivated');

      const updateData = mockPrisma.platformSecrets.update.mock.calls[0][0].data;
      expect(updateData.deletedAt).toBeNull();
    });

    it('should throw BadRequestException for empty value', async () => {
      await expect(service.setSecret('GROQ_API_KEY', '')).rejects.toThrow(BadRequestException);
      await expect(service.setSecret('GROQ_API_KEY', '   ')).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for invalid key format', async () => {
      await expect(service.setSecret('lowercase_key', 'value')).rejects.toThrow(BadRequestException);
      await expect(service.setSecret('123_STARTS_WITH_NUM', 'value')).rejects.toThrow(BadRequestException);
      await expect(service.setSecret('', 'value')).rejects.toThrow(BadRequestException);
    });
  });

  describe('getSecret', () => {
    it('should decrypt and return the secret value', async () => {
      // First store a secret to get valid encrypted data
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(null);
      mockPrisma.platformSecrets.create.mockImplementation(async ({ data }: any) => {
        return { id: 'sec-1', key: 'GROQ_API_KEY', ...data };
      });
      await service.setSecret('GROQ_API_KEY', 'gsk_mysecretvalue');

      // Now set up findFirst to return the encrypted data
      const createdData = mockPrisma.platformSecrets.create.mock.calls[0][0].data;
      mockPrisma.platformSecrets.findFirst.mockResolvedValue({
        id: 'sec-1',
        key: 'GROQ_API_KEY',
        encryptedValue: createdData.encryptedValue,
        iv: createdData.iv,
        authTag: createdData.authTag,
        deletedAt: null,
      });

      const result = await service.getSecret('GROQ_API_KEY');

      expect(result).toBe('gsk_mysecretvalue');
    });

    it('should return null when secret does not exist', async () => {
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(null);

      const result = await service.getSecret('NONEXISTENT_KEY');

      expect(result).toBeNull();
    });

    it('should log an audit entry on access', async () => {
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(null);
      mockPrisma.platformSecrets.create.mockImplementation(async ({ data }: any) => {
        return { id: 'sec-a', key: 'GROQ_API_KEY', ...data };
      });
      await service.setSecret('GROQ_API_KEY', 'value123');

      const createdData = mockPrisma.platformSecrets.create.mock.calls[0][0].data;
      mockPrisma.platformSecrets.findFirst.mockResolvedValue({
        id: 'sec-a',
        key: 'GROQ_API_KEY',
        encryptedValue: createdData.encryptedValue,
        iv: createdData.iv,
        authTag: createdData.authTag,
        deletedAt: null,
      });

      // Clear previous audit calls from setSecret
      mockPrisma.platformSecretsAudit.create.mockClear();

      await service.getSecret('GROQ_API_KEY', { actorId: 'admin-1', actorType: 'admin' });

      expect(mockPrisma.platformSecretsAudit.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'accessed',
          secretKey: 'GROQ_API_KEY',
          actorId: 'admin-1',
          actorType: 'admin',
        }),
      });
    });
  });

  describe('deleteSecret', () => {
    it('should soft-delete an existing secret', async () => {
      mockPrisma.platformSecrets.findFirst.mockResolvedValue({ id: 'sec-del', key: 'GROQ_API_KEY', deletedAt: null });
      mockPrisma.platformSecrets.update.mockResolvedValue({});

      await service.deleteSecret('GROQ_API_KEY');

      expect(mockPrisma.platformSecrets.update).toHaveBeenCalledWith({
        where: { id: 'sec-del' },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it('should throw NotFoundException when secret does not exist', async () => {
      mockPrisma.platformSecrets.findFirst.mockResolvedValue(null);

      await expect(service.deleteSecret('NONEXISTENT_KEY')).rejects.toThrow(NotFoundException);
    });
  });

  describe('listSecrets', () => {
    it('should return metadata for all secrets without values', async () => {
      const now = new Date();
      mockPrisma.platformSecrets.findMany.mockResolvedValue([
        { key: 'GROQ_API_KEY', description: 'Groq key', category: 'llm', createdAt: now, updatedAt: now },
      ]);

      const result = await service.listSecrets();

      // Should include known secrets plus any configured ones
      expect(result.length).toBeGreaterThanOrEqual(2); // GROQ + ANTHROPIC (known keys)
      const groq = result.find((s) => s.key === 'GROQ_API_KEY');
      expect(groq).toBeDefined();
      expect(groq!.isConfigured).toBe(true);

      const anthropic = result.find((s) => s.key === 'ANTHROPIC_API_KEY');
      expect(anthropic).toBeDefined();
      expect(anthropic!.isConfigured).toBe(false);

      // Ensure no encrypted values are exposed
      for (const item of result) {
        expect((item as any).encryptedValue).toBeUndefined();
      }
    });

    it('should include custom secrets not in known list', async () => {
      const now = new Date();
      mockPrisma.platformSecrets.findMany.mockResolvedValue([
        { key: 'CUSTOM_SECRET', description: 'Custom', category: 'custom', createdAt: now, updatedAt: now },
      ]);

      const result = await service.listSecrets();

      const custom = result.find((s) => s.key === 'CUSTOM_SECRET');
      expect(custom).toBeDefined();
      expect(custom!.isConfigured).toBe(true);
    });
  });

  describe('isConfigured', () => {
    it('should return true when secret exists and is not deleted', async () => {
      mockPrisma.platformSecrets.count.mockResolvedValue(1);

      const result = await service.isConfigured('GROQ_API_KEY');

      expect(result).toBe(true);
      expect(mockPrisma.platformSecrets.count).toHaveBeenCalledWith({
        where: { key: 'GROQ_API_KEY', deletedAt: null },
      });
    });

    it('should return false when secret does not exist', async () => {
      mockPrisma.platformSecrets.count.mockResolvedValue(0);

      const result = await service.isConfigured('MISSING_KEY');

      expect(result).toBe(false);
    });
  });
});
