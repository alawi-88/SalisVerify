import { Injectable, NestMiddleware, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '@salis/database';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantMiddleware.name);

  // Cache for tenant validation (TTL: 5 minutes)
  private tenantCache = new Map<string, { exists: boolean; timestamp: number }>();
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  async use(req: Request, res: Response, next: NextFunction) {
    const tenantId = req.headers['x-tenant-id'] as string;
    // Check all path variants - originalUrl has full path, path may be relative
    const fullPath = req.originalUrl || req.path || req.url;

    this.logger.debug(`TenantMiddleware: ${req.method} ${fullPath} (path=${req.path}, url=${req.url})`);

    // Public paths that don't require tenant context
    // Note: /auth/register doesn't require tenant (creates new tenant)
    // But /auth/login DOES require valid tenant
    const publicPaths = [
      '/auth/register', '/auth/refresh', '/auth/logout',
      '/auth/forgot-password', '/auth/reset-password', '/health',
      '/tenants/by-slug/', '/tenants/', // Tenant lookup is public
      '/admin/auth', // Admin auth is platform-level (no tenant)
      '/admin/tenants', '/admin/providers', '/admin/secrets', '/admin/documentation', // Admin management endpoints use JWT, not tenant header
      '/admin/stats', '/admin/audit', // Admin endpoints use JWT, not tenant header
    ];

    // API key authenticated paths (use Bearer token, not x-tenant-id)
    const apiKeyPaths = [
      /\/verify$/,
      /\/verify\/.+/,
      /\/workflows\/[^\/]+\/verify$/,
    ];

    // Skip tenant check for public paths
    if (publicPaths.some(path => fullPath.includes(path))) return next();

    // Skip tenant check for API key authenticated paths
    if (apiKeyPaths.some(pattern => pattern.test(fullPath))) {
      this.logger.debug(`Skipping tenant check for API key path: ${fullPath}`);
      return next();
    }

    // Auth paths that require tenant validation
    const authPathsRequiringTenant = ['/auth/login', '/auth/me'];
    const isAuthPath = authPathsRequiringTenant.some(path => fullPath.includes(path));

    if (!tenantId) {
      this.logger.warn(`Missing tenant ID for: ${fullPath}`);
      throw new UnauthorizedException('Tenant context required');
    }

    // Validate tenant ID format (must be UUID)
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(tenantId)) {
      this.logger.warn(`Invalid tenant ID format: ${tenantId}`);
      throw new BadRequestException('Invalid tenant ID format');
    }

    // Validate tenant exists (with caching)
    const tenantExists = await this.validateTenantExists(tenantId);
    if (!tenantExists) {
      this.logger.warn(`Tenant not found: ${tenantId}`);
      throw new UnauthorizedException('Invalid tenant');
    }

    (req as any).tenantId = tenantId;
    next();
  }

  /**
   * Validate tenant exists with caching to reduce database queries
   */
  private async validateTenantExists(tenantId: string): Promise<boolean> {
    // Check cache first
    const cached = this.tenantCache.get(tenantId);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.exists;
    }

    try {
      // Query database to check if tenant exists
      const result = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(
        `SELECT EXISTS(
          SELECT 1 FROM public.tenants
          WHERE id::text = $1
            AND status = 'active'
            AND deleted_at IS NULL
        ) as exists`,
        tenantId
      );

      const exists = result[0]?.exists || false;

      // Cache the result
      this.tenantCache.set(tenantId, { exists, timestamp: Date.now() });

      return exists;
    } catch (error) {
      this.logger.error(`Error validating tenant ${tenantId}: ${error}`);
      // On error, don't cache and return false for safety
      return false;
    }
  }
}
