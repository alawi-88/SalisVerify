import { Controller, Get, Param, NotFoundException, Logger } from '@nestjs/common';
import { TenantService } from '../services/tenant.service';

/**
 * Tenant Controller
 *
 * Provides public endpoints for tenant resolution.
 * Used by the frontend for subdomain-based tenant detection.
 */
@Controller('tenants')
export class TenantController {
  private readonly logger = new Logger(TenantController.name);

  constructor(private readonly tenantService: TenantService) {}

  /**
   * Get tenant info by slug (public endpoint)
   *
   * Used for subdomain-based tenant resolution:
   * - Frontend extracts subdomain from URL (e.g., "acme" from acme.salis.io)
   * - Calls this endpoint to get the tenant ID
   * - Uses tenant ID for all subsequent API calls
   *
   * @param slug - The tenant slug (subdomain)
   * @returns Tenant info (id, name, slug) - no sensitive data
   */
  @Get('by-slug/:slug')
  async getTenantBySlug(@Param('slug') slug: string) {
    this.logger.debug(`Tenant lookup request for slug: ${slug}`);

    const tenant = await this.tenantService.findBySlug(slug);

    if (!tenant) {
      this.logger.warn(`Tenant not found for slug: ${slug}`);
      throw new NotFoundException(`Tenant not found`);
    }

    // Only return non-sensitive tenant info
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
    };
  }

  /**
   * Check if tenant exists (public endpoint)
   *
   * Lightweight endpoint to verify a tenant ID is valid
   *
   * @param id - The tenant UUID
   * @returns { exists: boolean }
   */
  @Get(':id/exists')
  async checkTenantExists(@Param('id') id: string) {
    const exists = await this.tenantService.exists(id);
    return { exists };
  }
}
