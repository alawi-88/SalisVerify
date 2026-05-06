import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { prisma } from '@salis/database';
import { DomainProvisioningService } from './domain-provisioning.service';

interface TenantInfo {
  id: string;
  slug: string;
  name: string;
}

@Injectable()
export class TenantCreationService {
  private readonly logger = new Logger(TenantCreationService.name);

  constructor(private readonly domainProvisioningService: DomainProvisioningService) {}

  /**
   * Generate a URL-safe slug from company name
   * Rules:
   * 1. Lowercase
   * 2. Replace spaces and special chars with hyphens
   * 3. Remove consecutive hyphens
   * 4. Trim hyphens from start/end
   * 5. Limit to 63 characters (DNS label limit)
   */
  generateSlug(companyName: string): string {
    return companyName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-') // Remove consecutive hyphens
      .replace(/^-|-$/g, '') // Trim hyphens from start/end
      .substring(0, 63); // Limit to 63 chars
  }

  /**
   * Ensure slug is unique, appending number if needed
   */
  async ensureUniqueSlug(baseSlug: string): Promise<string> {
    let slug = baseSlug;
    let suffix = 1;

    while (true) {
      const existing = await prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*) as count FROM public.tenants WHERE slug = ${slug}
      `;

      if (Number(existing[0].count) === 0) {
        return slug;
      }

      suffix++;
      slug = `${baseSlug}-${suffix}`;

      // Safety limit to prevent infinite loop
      if (suffix > 100) {
        throw new InternalServerErrorException('Unable to generate unique slug');
      }
    }
  }

  /**
   * Create a new tenant in public.tenants table
   */
  async createTenant(name: string, slug: string): Promise<TenantInfo> {
    this.logger.log(`Creating tenant: ${name} (${slug})`);

    const result = await prisma.$queryRaw<TenantInfo[]>`
      INSERT INTO public.tenants (id, slug, name, status, plan, created_at, updated_at)
      VALUES (gen_random_uuid(), ${slug}, ${name}, 'active', 'starter', NOW(), NOW())
      RETURNING id, slug, name
    `;

    if (!result || result.length === 0) {
      throw new InternalServerErrorException('Failed to create tenant');
    }

    this.logger.log(`Tenant created: ${result[0].id}`);
    return result[0];
  }

  /**
   * Initialize tenant schema with all required tables
   * Calls the PostgreSQL function create_tenant_schema()
   */
  async initializeTenantSchema(tenantId: string, slug: string): Promise<void> {
    this.logger.log(`Initializing schema for tenant: ${tenantId}`);

    try {
      await prisma.$executeRaw`SELECT create_tenant_schema(${tenantId}::UUID, ${slug})`;
      this.logger.log(`Schema initialized for tenant: ${tenantId}`);
    } catch (error) {
      this.logger.error(`Failed to initialize schema: ${error.message}`);
      // Rollback: delete the tenant if schema creation fails
      await this.deleteTenant(tenantId);
      throw new InternalServerErrorException('Failed to initialize organization');
    }
  }

  /**
   * Delete a tenant (for rollback on failed schema creation)
   */
  private async deleteTenant(tenantId: string): Promise<void> {
    try {
      await prisma.$executeRaw`DELETE FROM public.tenants WHERE id = ${tenantId}::UUID`;
      this.logger.warn(`Rolled back tenant: ${tenantId}`);
    } catch (error) {
      this.logger.error(`Failed to rollback tenant: ${error.message}`);
    }
  }

  /**
   * Full tenant registration flow
   */
  async registerTenant(companyName: string): Promise<TenantInfo> {
    // 1. Generate unique slug
    const baseSlug = this.generateSlug(companyName);
    if (!baseSlug) {
      throw new InternalServerErrorException('Invalid company name');
    }

    const slug = await this.ensureUniqueSlug(baseSlug);

    // 2. Create tenant record
    const tenant = await this.createTenant(companyName, slug);

    // 3. Initialize tenant schema
    await this.initializeTenantSchema(tenant.id, slug);

    // 4. Auto-provision Vercel domain (non-fatal)
    try {
      await this.domainProvisioningService.provisionTenantDomain(slug);
    } catch (error) {
      this.logger.warn(
        `Domain provisioning failed for ${slug}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return tenant;
  }
}
