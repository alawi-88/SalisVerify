import { UnauthorizedException, BadRequestException } from '@nestjs/common';
import { TenantMiddleware } from './tenant.middleware';
import { prisma } from '@salis/database';

describe('TenantMiddleware', () => {
  let middleware: TenantMiddleware;
  let mockNext: jest.Mock;
  let mockRes: any;

  const validTenantId = '00000000-0000-0000-0000-000000000001';

  function createReq(overrides: {
    tenantId?: string;
    path?: string;
    originalUrl?: string;
    method?: string;
    url?: string;
  } = {}): any {
    const req: any = {
      headers: {} as Record<string, string>,
      path: overrides.path ?? '/some-path',
      originalUrl: overrides.originalUrl ?? overrides.path ?? '/some-path',
      url: overrides.url ?? overrides.path ?? '/some-path',
      method: overrides.method ?? 'GET',
    };
    if (overrides.tenantId !== undefined) {
      req.headers['x-tenant-id'] = overrides.tenantId;
    }
    return req;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    middleware = new TenantMiddleware();
    // Clear the internal tenant cache between tests
    (middleware as any).tenantCache = new Map();
    mockNext = jest.fn();
    mockRes = {};
  });

  describe('public paths', () => {
    const publicPaths = [
      '/auth/register',
      '/auth/refresh',
      '/auth/logout',
      '/auth/forgot-password',
      '/auth/reset-password',
      '/health',
      '/tenants/by-slug/demo',
      '/tenants/some-id',
    ];

    it.each(publicPaths)('should skip tenant check for %s', async (path) => {
      const req = createReq({ path });

      await middleware.use(req, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('API key paths', () => {
    it('should skip tenant check for /verify endpoint', async () => {
      const req = createReq({ path: '/verify', originalUrl: '/verify' });

      await middleware.use(req, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should skip tenant check for /workflows/xyz/verify', async () => {
      const req = createReq({ path: '/workflows/flow-1/verify', originalUrl: '/workflows/flow-1/verify' });

      await middleware.use(req, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('missing tenant ID', () => {
    it('should throw UnauthorizedException when x-tenant-id header is missing', async () => {
      const req = createReq({ path: '/auth/login' });

      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow(UnauthorizedException);
      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow('Tenant context required');
    });

    it('should throw for non-public paths without tenant ID', async () => {
      const req = createReq({ path: '/users' });

      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('tenant ID format validation', () => {
    it('should throw BadRequestException for non-UUID tenant ID', async () => {
      const req = createReq({ path: '/auth/login', tenantId: 'not-a-uuid' });

      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow(BadRequestException);
      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow('Invalid tenant ID format');
    });

    it('should accept valid UUID format', async () => {
      const req = createReq({ path: '/auth/login', tenantId: validTenantId });
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{ exists: true }]);

      await middleware.use(req, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('tenant existence validation', () => {
    it('should throw UnauthorizedException when tenant does not exist', async () => {
      const req = createReq({ path: '/auth/login', tenantId: validTenantId });
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{ exists: false }]);

      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow(UnauthorizedException);
      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow('Invalid tenant');
    });

    it('should attach tenantId to request when valid', async () => {
      const req = createReq({ path: '/auth/login', tenantId: validTenantId });
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{ exists: true }]);

      await middleware.use(req, mockRes, mockNext);

      expect(req.tenantId).toBe(validTenantId);
      expect(mockNext).toHaveBeenCalled();
    });

    it('should return false on DB error', async () => {
      const req = createReq({ path: '/auth/login', tenantId: validTenantId });
      (prisma.$queryRawUnsafe as jest.Mock).mockRejectedValue(new Error('DB connection lost'));

      await expect(middleware.use(req, mockRes, mockNext)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('caching', () => {
    it('should cache tenant validation results', async () => {
      const req = createReq({ path: '/auth/login', tenantId: validTenantId });
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{ exists: true }]);

      await middleware.use(req, mockRes, mockNext);
      await middleware.use(createReq({ path: '/auth/me', tenantId: validTenantId }), mockRes, mockNext);

      // Only one DB query despite two middleware calls
      expect(prisma.$queryRawUnsafe).toHaveBeenCalledTimes(1);
    });

    it('should bypass expired cache entries', async () => {
      const req = createReq({ path: '/auth/login', tenantId: validTenantId });
      (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{ exists: true }]);

      await middleware.use(req, mockRes, mockNext);

      // Manually expire the cache
      const cache = (middleware as any).tenantCache;
      const entry = cache.get(validTenantId);
      entry.timestamp = Date.now() - 10 * 60 * 1000; // 10 minutes ago (past 5-min TTL)

      await middleware.use(createReq({ path: '/auth/me', tenantId: validTenantId }), mockRes, mockNext);

      expect(prisma.$queryRawUnsafe).toHaveBeenCalledTimes(2);
    });
  });
});
