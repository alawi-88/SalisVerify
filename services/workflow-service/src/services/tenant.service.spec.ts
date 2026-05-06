import { TenantService } from './tenant.service';
import { prisma } from '@salis/database';

const mockedPrisma = prisma as jest.Mocked<typeof prisma>;

describe('TenantService', () => {
  let service: TenantService;

  const mockTenant = {
    id: '00000000-0000-0000-0000-000000000001',
    slug: 'demo',
    name: 'Demo Tenant',
    status: 'active',
    plan: 'pro',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TenantService();
  });

  // ---------------------------------------------------------------------------
  // findBySlug
  // ---------------------------------------------------------------------------
  describe('findBySlug', () => {
    it('should return tenant when found by slug', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockTenant]);

      const result = await service.findBySlug('demo');

      expect(result).not.toBeNull();
      expect(result!.id).toBe(mockTenant.id);
      expect(result!.slug).toBe('demo');
      expect(result!.name).toBe('Demo Tenant');
    });

    it('should return null when tenant not found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.findBySlug('nonexistent');

      expect(result).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // exists
  // ---------------------------------------------------------------------------
  describe('exists', () => {
    it('should return true when active tenant exists', async () => {
      mockedPrisma.$queryRawUnsafe.mockResolvedValue([{ exists: true }]);

      const result = await service.exists(mockTenant.id);

      expect(result).toBe(true);
    });

    it('should return false when tenant does not exist', async () => {
      mockedPrisma.$queryRawUnsafe.mockResolvedValue([{ exists: false }]);

      const result = await service.exists('nonexistent-id');

      expect(result).toBe(false);
    });

    it('should return false on empty result', async () => {
      mockedPrisma.$queryRawUnsafe.mockResolvedValue([]);

      const result = await service.exists('any-id');

      expect(result).toBe(false);
    });
  });
});
