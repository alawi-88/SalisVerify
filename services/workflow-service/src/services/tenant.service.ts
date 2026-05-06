import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { prisma } from '@salis/database';

export interface TenantInfo {
  id: string;
  slug: string;
  name: string;
  status: string;
  plan: string;
}

@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  /**
   * Find a tenant by its slug (public endpoint)
   * Used for subdomain-based tenant resolution
   */
  async findBySlug(slug: string): Promise<TenantInfo | null> {
    this.logger.debug(`Looking up tenant by slug: ${slug}`);

    const tenants = await prisma.$queryRaw<TenantInfo[]>`
      SELECT id, slug, name, status, plan
      FROM public.tenants
      WHERE slug = ${slug}
        AND status = 'active'
        AND deleted_at IS NULL
    `;

    if (!tenants.length) {
      this.logger.debug(`Tenant not found for slug: ${slug}`);
      return null;
    }

    this.logger.debug(`Found tenant: ${tenants[0].id} for slug: ${slug}`);
    return tenants[0];
  }

  /**
   * Find a tenant by its ID
   */
  async findById(id: string): Promise<TenantInfo | null> {
    // Cast id column to text for comparison to avoid type mismatch
    const tenants = await prisma.$queryRawUnsafe<TenantInfo[]>(
      `SELECT id, slug, name, status, plan
       FROM public.tenants
       WHERE id::text = $1
         AND deleted_at IS NULL`,
      id
    );

    return tenants[0] || null;
  }

  /**
   * Check if a tenant exists and is active
   */
  async exists(id: string): Promise<boolean> {
    // Cast both sides to text for comparison to avoid type mismatch
    const result = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(
      `SELECT EXISTS(
        SELECT 1 FROM public.tenants
        WHERE id::text = $1
          AND status = 'active'
          AND deleted_at IS NULL
      ) as exists`,
      id
    );

    return result[0]?.exists || false;
  }
}
