import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '@salis/database';
import * as argon2 from 'argon2';

export interface TenantListItem {
  id: string;
  slug: string;
  name: string;
  status: string;
  plan: string;
  createdAt: Date;
  updatedAt: Date;
  stats?: {
    userCount: number;
    verificationCount: number;
  };
}

export interface TenantDetails extends TenantListItem {
  settings: Record<string, unknown>;
  stats?: {
    userCount: number;
    workflowCount: number;
    verificationCount: number;
    apiKeyCount: number;
  };
}

export interface TenantStats {
  userCount: number;
  workflowCount: number;
  verificationCount: number;
  apiKeyCount: number;
  formCount: number;
  formFlowCount: number;
  lastVerificationAt?: Date;
}

export interface TenantDetailedStats extends TenantStats {
  successRate: number;
  providerBreakdown: { providerCode: string; total: number; success: number; failed: number }[];
  recentVerifications: { id: string; providerCode: string; status: string; createdAt: Date }[];
  teamMembers: { id: string; email: string; name: string; role: string; createdAt: Date }[];
  activeWorkflows: { id: string; name: string; status: string; createdAt: Date }[];
  formFlows: {
    id: string;
    name: string;
    slug: string;
    status: string;
    submissionCount: number;
    lastSubmissionAt: Date | null;
    createdAt: Date;
  }[];
}

export interface CreateTenantInput {
  name: string;
  slug?: string;
  plan?: string;
  adminEmail: string;
  adminName: string;
  adminPassword: string;
}

export interface UpdateTenantInput {
  name?: string;
  settings?: Record<string, unknown>;
}

export interface ListTenantsParams {
  status?: string;
  plan?: string;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class AdminTenantService {
  private readonly logger = new Logger(AdminTenantService.name);

  /**
   * Generate a URL-safe slug from company name
   */
  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 63);
  }

  /**
   * Ensure slug is unique
   */
  private async ensureUniqueSlug(baseSlug: string): Promise<string> {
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

      if (suffix > 100) {
        throw new BadRequestException('Unable to generate unique slug');
      }
    }
  }

  /**
   * List all tenants with pagination and filtering
   */
  async list(params: ListTenantsParams): Promise<{
    items: TenantListItem[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = params.page || 1;
    const limit = params.limit || 20;
    const offset = (page - 1) * limit;

    let whereClause = 'deleted_at IS NULL';
    const queryParams: unknown[] = [];
    let paramIndex = 1;

    if (params.status) {
      whereClause += ` AND status = $${paramIndex}`;
      queryParams.push(params.status);
      paramIndex++;
    }

    if (params.plan) {
      whereClause += ` AND plan = $${paramIndex}`;
      queryParams.push(params.plan);
      paramIndex++;
    }

    if (params.search) {
      whereClause += ` AND (name ILIKE $${paramIndex} OR slug ILIKE $${paramIndex})`;
      queryParams.push(`%${params.search}%`);
      paramIndex++;
    }

    // Count total
    const countResult = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT COUNT(*) as count FROM public.tenants WHERE ${whereClause}`,
      ...queryParams
    );
    const total = Number(countResult[0].count);

    // Get items
    const items = await prisma.$queryRawUnsafe<TenantListItem[]>(
      `SELECT id, slug, name, status, plan, created_at as "createdAt", updated_at as "updatedAt"
       FROM public.tenants
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      ...queryParams,
      limit,
      offset
    );

    // Batch-fetch inline stats (user + verification counts) for each tenant
    const itemsWithStats = await this.attachInlineStats(items);

    return {
      items: itemsWithStats,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Attach lightweight inline stats (user + verification counts) to tenant list items.
   * Uses parallel queries per tenant with try/catch for missing schemas.
   */
  private async attachInlineStats(items: TenantListItem[]): Promise<TenantListItem[]> {
    if (items.length === 0) return items;

    const results = await Promise.all(
      items.map(async (item) => {
        const schemaName = `tenant_${item.id.replace(/-/g, '_')}`;
        try {
          const schemaExists = await prisma.$queryRaw<{ exists: boolean }[]>`
            SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schemaName}) as exists
          `;

          if (!schemaExists[0]?.exists) {
            return { ...item, stats: { userCount: 0, verificationCount: 0 } };
          }

          const [userResult, verificationResult] = await Promise.all([
            prisma.$queryRawUnsafe<{ count: bigint }[]>(
              `SELECT COUNT(*) as count FROM "${schemaName}".users WHERE deleted_at IS NULL`
            ),
            prisma.$queryRawUnsafe<{ count: bigint }[]>(
              `SELECT COUNT(*) as count FROM "${schemaName}".verifications`
            ).catch(() => [{ count: BigInt(0) }]),
          ]);

          return {
            ...item,
            stats: {
              userCount: Number(userResult[0]?.count || 0),
              verificationCount: Number(verificationResult[0]?.count || 0),
            },
          };
        } catch (error) {
          this.logger.warn(`Failed to get inline stats for tenant ${item.id}: ${error.message}`);
          return { ...item, stats: { userCount: 0, verificationCount: 0 } };
        }
      })
    );

    return results;
  }

  /**
   * Get tenant by ID with optional stats
   */
  async getById(id: string, includeStats = true): Promise<TenantDetails> {
    const tenants = await prisma.$queryRaw<TenantDetails[]>`
      SELECT id, slug, name, status, plan, settings,
             created_at as "createdAt", updated_at as "updatedAt"
      FROM public.tenants
      WHERE id::text = ${id} AND deleted_at IS NULL
    `;

    if (!tenants.length) {
      throw new NotFoundException(`Tenant ${id} not found`);
    }

    const tenant = tenants[0];

    if (includeStats) {
      tenant.stats = await this.getStats(id);
    }

    return tenant;
  }

  /**
   * Get tenant usage statistics
   */
  async getStats(tenantId: string): Promise<TenantStats> {
    // Get schema name for this tenant
    const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;

    try {
      // Check if schema exists
      const schemaExists = await prisma.$queryRaw<{ exists: boolean }[]>`
        SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schemaName}) as exists
      `;

      if (!schemaExists[0]?.exists) {
        return {
          userCount: 0,
          workflowCount: 0,
          verificationCount: 0,
          apiKeyCount: 0,
          formCount: 0,
          formFlowCount: 0,
        };
      }

      // Get user count
      const userCount = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) as count FROM "${schemaName}".users WHERE deleted_at IS NULL`
      );

      // Get workflow count
      const workflowCount = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) as count FROM "${schemaName}".workflows WHERE deleted_at IS NULL`
      );

      // Get verification count
      const verificationCount = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) as count FROM "${schemaName}".verifications`
      );

      // Get API key count
      const apiKeyCount = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) as count FROM "${schemaName}".api_keys WHERE revoked_at IS NULL`
      );

      // Get last verification
      const lastVerification = await prisma.$queryRawUnsafe<{ created_at: Date }[]>(
        `SELECT created_at FROM "${schemaName}".verifications ORDER BY created_at DESC LIMIT 1`
      );

      // Get form count (simple forms)
      const formCount = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) as count FROM "${schemaName}".forms WHERE deleted_at IS NULL`
      ).catch(() => [{ count: BigInt(0) }]);

      // Get form flow count (multi-stage forms)
      const formFlowCount = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) as count FROM "${schemaName}".form_flows WHERE deleted_at IS NULL`
      ).catch(() => [{ count: BigInt(0) }]);

      return {
        userCount: Number(userCount[0]?.count || 0),
        workflowCount: Number(workflowCount[0]?.count || 0),
        verificationCount: Number(verificationCount[0]?.count || 0),
        apiKeyCount: Number(apiKeyCount[0]?.count || 0),
        formCount: Number(formCount[0]?.count || 0),
        formFlowCount: Number(formFlowCount[0]?.count || 0),
        lastVerificationAt: lastVerification[0]?.created_at,
      };
    } catch (error) {
      this.logger.warn(`Failed to get stats for tenant ${tenantId}: ${error.message}`);
      return {
        userCount: 0,
        workflowCount: 0,
        verificationCount: 0,
        apiKeyCount: 0,
        formCount: 0,
        formFlowCount: 0,
      };
    }
  }

  /**
   * Get detailed tenant statistics including provider breakdown, team, and recent activity
   */
  async getDetailedStats(tenantId: string): Promise<TenantDetailedStats> {
    const baseStats = await this.getStats(tenantId);
    const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;

    // Default detailed stats (extends base)
    const detailed: TenantDetailedStats = {
      ...baseStats,
      successRate: 0,
      providerBreakdown: [],
      recentVerifications: [],
      teamMembers: [],
      activeWorkflows: [],
      formFlows: [],
    };

    try {
      const schemaExists = await prisma.$queryRaw<{ exists: boolean }[]>`
        SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schemaName}) as exists
      `;
      if (!schemaExists[0]?.exists) return detailed;

      // Provider breakdown with success/fail counts
      const providerRows = await prisma.$queryRawUnsafe<
        { provider_code: string; total: bigint; success: bigint; failed: bigint }[]
      >(
        `SELECT provider_code,
                COUNT(*) as total,
                COUNT(CASE WHEN status = 'completed' THEN 1 END) as success,
                COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed
         FROM "${schemaName}".verification_checks
         GROUP BY provider_code
         ORDER BY total DESC`
      ).catch(() => [] as { provider_code: string; total: bigint; success: bigint; failed: bigint }[]);

      detailed.providerBreakdown = providerRows.map(r => ({
        providerCode: r.provider_code,
        total: Number(r.total),
        success: Number(r.success),
        failed: Number(r.failed),
      }));

      // Compute success rate
      const totalChecks = detailed.providerBreakdown.reduce((sum, p) => sum + p.total, 0);
      const totalSuccess = detailed.providerBreakdown.reduce((sum, p) => sum + p.success, 0);
      detailed.successRate = totalChecks > 0 ? Math.round((totalSuccess / totalChecks) * 100) : 0;

      // Recent verifications (last 5 checks)
      const recentRows = await prisma.$queryRawUnsafe<
        { id: string; provider_code: string; status: string; created_at: Date }[]
      >(
        `SELECT id, provider_code, status, created_at
         FROM "${schemaName}".verification_checks
         ORDER BY created_at DESC LIMIT 5`
      ).catch(() => [] as { id: string; provider_code: string; status: string; created_at: Date }[]);

      detailed.recentVerifications = recentRows.map(r => ({
        id: r.id,
        providerCode: r.provider_code,
        status: r.status,
        createdAt: r.created_at,
      }));

      // Team members
      const memberRows = await prisma.$queryRawUnsafe<
        { id: string; email: string; name: string; role: string; created_at: Date }[]
      >(
        `SELECT id, email, name, role, created_at
         FROM "${schemaName}".users
         WHERE deleted_at IS NULL
         ORDER BY created_at ASC`
      ).catch(() => [] as { id: string; email: string; name: string; role: string; created_at: Date }[]);

      detailed.teamMembers = memberRows.map(r => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        createdAt: r.created_at,
      }));

      // Active workflows
      const workflowRows = await prisma.$queryRawUnsafe<
        { id: string; name: string; status: string; created_at: Date }[]
      >(
        `SELECT id, name, status, created_at
         FROM "${schemaName}".workflows
         WHERE deleted_at IS NULL
         ORDER BY created_at DESC`
      ).catch(() => [] as { id: string; name: string; status: string; created_at: Date }[]);

      detailed.activeWorkflows = workflowRows.map(r => ({
        id: r.id,
        name: r.name,
        status: r.status,
        createdAt: r.created_at,
      }));

      // Form flows with submission counts
      const formFlowRows = await prisma.$queryRawUnsafe<
        {
          id: string;
          name: string;
          slug: string;
          status: string;
          submission_count: bigint;
          last_submission_at: Date | null;
          created_at: Date;
        }[]
      >(
        `SELECT ff.id, ff.name, ff.slug, ff.status,
                COUNT(ffs.id) as submission_count,
                MAX(ffs.created_at) as last_submission_at,
                ff.created_at
         FROM "${schemaName}".form_flows ff
         LEFT JOIN "${schemaName}".form_flow_submissions ffs ON ffs.form_flow_id = ff.id
         WHERE ff.deleted_at IS NULL
         GROUP BY ff.id, ff.name, ff.slug, ff.status, ff.created_at
         ORDER BY ff.created_at DESC`
      ).catch(() => [] as {
        id: string; name: string; slug: string; status: string;
        submission_count: bigint; last_submission_at: Date | null; created_at: Date;
      }[]);

      detailed.formFlows = formFlowRows.map(r => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        status: r.status,
        submissionCount: Number(r.submission_count),
        lastSubmissionAt: r.last_submission_at,
        createdAt: r.created_at,
      }));

    } catch (error) {
      this.logger.warn(`Failed to get detailed stats for tenant ${tenantId}: ${error.message}`);
    }

    return detailed;
  }

  /**
   * Create a new tenant with admin user
   */
  async create(input: CreateTenantInput): Promise<TenantDetails> {
    this.logger.log(`Creating tenant: ${input.name}`);

    // Generate slug
    const baseSlug = input.slug || this.generateSlug(input.name);
    const slug = await this.ensureUniqueSlug(baseSlug);

    // Create tenant
    const tenants = await prisma.$queryRaw<TenantDetails[]>`
      INSERT INTO public.tenants (slug, name, status, plan)
      VALUES (${slug}, ${input.name}, 'active', ${input.plan || 'starter'})
      RETURNING id, slug, name, status, plan, settings,
                created_at as "createdAt", updated_at as "updatedAt"
    `;

    const tenant = tenants[0];
    this.logger.log(`Tenant created: ${tenant.id} (${tenant.slug})`);

    // Initialize tenant schema
    try {
      await prisma.$executeRaw`SELECT create_tenant_schema(${tenant.id}::UUID, ${slug})`;
      this.logger.log(`Schema initialized for tenant: ${tenant.id}`);
    } catch (error) {
      this.logger.error(`Failed to initialize schema: ${error.message}`);
      // Rollback tenant creation
      await prisma.$executeRaw`DELETE FROM public.tenants WHERE id::text = ${tenant.id}`;
      throw new BadRequestException('Failed to initialize tenant schema');
    }

    // Create admin user in tenant schema
    const schemaName = `tenant_${tenant.id.replace(/-/g, '_')}`;
    const passwordHash = await argon2.hash(input.adminPassword, { type: argon2.argon2id });

    await prisma.$executeRawUnsafe(
      `INSERT INTO "${schemaName}".users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'tenant_owner')`,
      input.adminEmail,
      passwordHash,
      input.adminName
    );
    this.logger.log(`Admin user created for tenant: ${tenant.id}`);

    return tenant;
  }

  /**
   * Update tenant info
   */
  async update(id: string, input: UpdateTenantInput): Promise<TenantDetails> {
    // Check tenant exists
    await this.getById(id, false);

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (input.name !== undefined) {
      updates.push(`name = $${paramIndex}`);
      values.push(input.name);
      paramIndex++;
    }

    if (input.settings !== undefined) {
      updates.push(`settings = $${paramIndex}::jsonb`);
      values.push(JSON.stringify(input.settings));
      paramIndex++;
    }

    if (updates.length === 0) {
      return this.getById(id);
    }

    updates.push('updated_at = NOW()');
    values.push(id);

    const result = await prisma.$queryRawUnsafe<TenantDetails[]>(
      `UPDATE public.tenants
       SET ${updates.join(', ')}
       WHERE id = $${paramIndex}::uuid
       RETURNING id, slug, name, status, plan, settings,
                 created_at as "createdAt", updated_at as "updatedAt"`,
      ...values
    );

    return result[0];
  }

  /**
   * Update tenant status
   */
  async updateStatus(id: string, status: 'active' | 'suspended'): Promise<TenantDetails> {
    await this.getById(id, false);

    const result = await prisma.$queryRaw<TenantDetails[]>`
      UPDATE public.tenants
      SET status = ${status}, updated_at = NOW()
      WHERE id::text = ${id}
      RETURNING id, slug, name, status, plan, settings,
                created_at as "createdAt", updated_at as "updatedAt"
    `;

    this.logger.log(`Tenant ${id} status changed to ${status}`);
    return result[0];
  }

  /**
   * Update tenant plan
   */
  async updatePlan(id: string, plan: 'starter' | 'professional' | 'enterprise'): Promise<TenantDetails> {
    await this.getById(id, false);

    const result = await prisma.$queryRaw<TenantDetails[]>`
      UPDATE public.tenants
      SET plan = ${plan}, updated_at = NOW()
      WHERE id::text = ${id}
      RETURNING id, slug, name, status, plan, settings,
                created_at as "createdAt", updated_at as "updatedAt"
    `;

    this.logger.log(`Tenant ${id} plan changed to ${plan}`);
    return result[0];
  }

  /**
   * Soft delete tenant
   */
  async delete(id: string): Promise<void> {
    await this.getById(id, false);

    await prisma.$executeRaw`
      UPDATE public.tenants
      SET deleted_at = NOW(), updated_at = NOW()
      WHERE id::text = ${id}
    `;

    this.logger.log(`Tenant ${id} soft deleted`);
  }

  /**
   * Get summary stats for all tenants
   */
  async getSummaryStats(): Promise<{
    total: number;
    active: number;
    suspended: number;
    byPlan: Record<string, number>;
  }> {
    const stats = await prisma.$queryRaw<{ status: string; plan: string; count: bigint }[]>`
      SELECT status, plan, COUNT(*) as count
      FROM public.tenants
      WHERE deleted_at IS NULL
      GROUP BY status, plan
    `;

    const result = {
      total: 0,
      active: 0,
      suspended: 0,
      byPlan: {} as Record<string, number>,
    };

    for (const row of stats) {
      const count = Number(row.count);
      result.total += count;

      if (row.status === 'active') result.active += count;
      if (row.status === 'suspended') result.suspended += count;

      result.byPlan[row.plan] = (result.byPlan[row.plan] || 0) + count;
    }

    return result;
  }

  /**
   * Reset a tenant user's password (admin action)
   */
  async resetUserPassword(tenantId: string, userId: string, newPassword: string): Promise<void> {
    const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;

    // Verify schema exists
    const schemaExists = await prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schemaName}) as exists
    `;

    if (!schemaExists[0]?.exists) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    // Verify user exists in tenant schema
    const users = await prisma.$queryRawUnsafe<{ id: string; email: string }[]>(
      `SELECT id, email FROM "${schemaName}".users WHERE id::text = $1 AND deleted_at IS NULL`,
      userId
    );

    if (!users.length) {
      throw new NotFoundException(`User ${userId} not found in tenant ${tenantId}`);
    }

    // Hash new password with Argon2id
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });

    // Update password
    await prisma.$executeRawUnsafe(
      `UPDATE "${schemaName}".users SET password_hash = $1, updated_at = NOW() WHERE id::text = $2`,
      passwordHash,
      userId
    );

    this.logger.log(`Password reset for user ${users[0].email} in tenant ${tenantId}`);
  }
}
