import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import { CreateWorkflowDto, UpdateWorkflowDto, WorkflowResponseDto } from '../dto/workflow.dto';

@Injectable()
export class WorkflowsService {
  private readonly logger = new Logger(WorkflowsService.name);

  async findAll(tenantId: string): Promise<WorkflowResponseDto[]> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
               definition, created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM workflows
        WHERE deleted_at IS NULL
        ORDER BY is_default DESC, created_at DESC
      `;
      return workflows.map(this.mapToResponse);
    });
  }

  async findById(id: string, tenantId: string): Promise<WorkflowResponseDto> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
               definition, created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM workflows
        WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;

      if (!workflows.length) {
        throw new NotFoundException(`Workflow ${id} not found`);
      }

      return this.mapToResponse(workflows[0]);
    });
  }

  async findBySlug(slug: string, tenantId: string, includeNonActive: boolean = false): Promise<WorkflowResponseDto | null> {
    return withTenantContext(tenantId, async () => {
      // For testing purposes, we may need to find draft workflows too
      const statusCondition = includeNonActive
        ? "status IN ('active', 'draft')"
        : "status = 'active'";

      const workflows = await prisma.$queryRaw<any[]>`
        SELECT id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
               definition, created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM workflows
        WHERE endpoint_slug = ${slug} AND deleted_at IS NULL
        LIMIT 1
      `;

      return workflows.length ? this.mapToResponse(workflows[0]) : null;
    });
  }

  /**
   * Resolve a public endpoint slug to a workflow across all tenants.
   *
   * Performs a two-step lookup:
   * 1. Query `public.workflow_slugs` to find the owning tenant + workflow ID.
   * 2. Fetch the full workflow row from the tenant schema, filtering to
   *    `status = 'active'`.
   *
   * Returns `null` (not 404) when the slug is unregistered or the workflow
   * is no longer active, so callers can return their own error.
   */
  async findBySlugPublic(slug: string): Promise<(WorkflowResponseDto & { tenantId: string }) | null> {
    // Query the global slugs table for secure, single-lookup resolution
    const slugRecord = await prisma.$queryRaw<any[]>`
      SELECT tenant_id as "tenantId", workflow_id as "workflowId"
      FROM public.workflow_slugs
      WHERE slug = ${slug}
    `;

    if (!slugRecord.length) {
      this.logger.debug(`No workflow found for slug: ${slug}`);
      return null;
    }

    const { tenantId, workflowId } = slugRecord[0];

    // Now fetch the workflow from the correct tenant schema
    try {
      const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;

      const workflows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
                definition, created_by as "createdBy",
                created_at as "createdAt", updated_at as "updatedAt"
         FROM "${schemaName}".workflows
         WHERE id = $1::uuid
           AND status = 'active'
           AND deleted_at IS NULL
         LIMIT 1`,
        workflowId
      );

      if (workflows.length > 0) {
        return {
          ...this.mapToResponse(workflows[0]),
          tenantId,
        };
      }

      // Workflow exists in global table but not active in tenant schema
      // This could happen if workflow was archived but slug not cleaned up
      this.logger.warn(`Workflow ${workflowId} found in slug registry but not active in tenant ${tenantId}`);
      return null;
    } catch (error) {
      this.logger.error(`Error fetching workflow for slug ${slug}: ${error}`);
      return null;
    }
  }

  async findDefault(tenantId: string): Promise<WorkflowResponseDto | null> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
               definition, created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM workflows
        WHERE is_default = true AND status = 'active' AND deleted_at IS NULL
        LIMIT 1
      `;

      return workflows.length ? this.mapToResponse(workflows[0]) : null;
    });
  }

  async create(dto: CreateWorkflowDto, tenantId: string, userId?: string): Promise<WorkflowResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Validate steps reference valid providers
      await this.validateWorkflowDefinition(dto.definition);

      // If setting as default, unset other defaults
      if (dto.isDefault) {
        await prisma.$executeRaw`UPDATE workflows SET is_default = false WHERE is_default = true`;
      }

      // Generate endpoint slug if not provided
      const endpointSlug = dto.endpointSlug || await this.generateEndpointSlug(dto.name, tenantId);

      // Validate slug is unique GLOBALLY (across all tenants)
      if (endpointSlug) {
        await this.validateSlugUniqueGlobally(endpointSlug);
      }

      const workflows = await prisma.$queryRaw<any[]>`
        INSERT INTO workflows (name, description, endpoint_slug, status, is_default, definition, created_by)
        VALUES (
          ${dto.name},
          ${dto.description || null},
          ${endpointSlug || null},
          'draft',
          ${dto.isDefault || false},
          ${JSON.stringify(dto.definition)}::jsonb,
          ${userId || null}::uuid
        )
        RETURNING id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
                  definition, created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      const workflow = workflows[0];

      // Register slug in global registry (if provided)
      if (endpointSlug) {
        await this.registerGlobalSlug(endpointSlug, tenantId, workflow.id);
      }

      this.logger.log(`Created workflow: ${workflow.id} for tenant: ${tenantId}`);
      return this.mapToResponse(workflow);
    });
  }

  async update(id: string, dto: UpdateWorkflowDto, tenantId: string): Promise<WorkflowResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Check workflow exists and get current slug (inline check)
      const existing = await prisma.$queryRaw<any[]>`
        SELECT id, endpoint_slug as "endpointSlug" FROM workflows WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;
      if (!existing.length) {
        throw new NotFoundException(`Workflow ${id} not found`);
      }

      const oldSlug = existing[0].endpointSlug;

      // Validate definition if provided
      if (dto.definition) {
        await this.validateWorkflowDefinition(dto.definition);
      }

      // If setting as default, unset other defaults
      if (dto.isDefault) {
        await prisma.$executeRaw`UPDATE workflows SET is_default = false WHERE is_default = true AND id != ${id}::uuid`;
      }

      // Validate slug is unique GLOBALLY if changing
      if (dto.endpointSlug && dto.endpointSlug !== oldSlug) {
        await this.validateSlugUniqueGlobally(dto.endpointSlug, id);
      }

      const workflows = await prisma.$queryRaw<any[]>`
        UPDATE workflows SET
          name = COALESCE(${dto.name || null}, name),
          description = COALESCE(${dto.description || null}, description),
          endpoint_slug = COALESCE(${dto.endpointSlug || null}, endpoint_slug),
          status = COALESCE(${dto.status || null}, status),
          is_default = COALESCE(${dto.isDefault ?? null}, is_default),
          definition = COALESCE(${dto.definition ? JSON.stringify(dto.definition) : null}::jsonb, definition),
          updated_at = NOW()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, name, description, endpoint_slug as "endpointSlug", status, is_default as "isDefault",
                  definition, created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      if (!workflows.length) {
        throw new NotFoundException(`Workflow ${id} not found`);
      }

      const workflow = workflows[0];

      // Update global slug registry if slug changed
      if (dto.endpointSlug && dto.endpointSlug !== oldSlug) {
        // Remove old slug
        if (oldSlug) {
          await this.removeGlobalSlug(oldSlug);
        }
        // Register new slug
        await this.registerGlobalSlug(dto.endpointSlug, tenantId, id);
      } else if (workflow.endpointSlug && !oldSlug) {
        // Slug was added where there was none before
        await this.registerGlobalSlug(workflow.endpointSlug, tenantId, id);
      }

      this.logger.log(`Updated workflow: ${id}`);
      return this.mapToResponse(workflow);
    });
  }

  async delete(id: string, tenantId: string): Promise<void> {
    return withTenantContext(tenantId, async () => {
      // Check workflow exists and get isDefault status and slug (inline, don't call findById)
      const existing = await prisma.$queryRaw<any[]>`
        SELECT id, is_default as "isDefault", endpoint_slug as "endpointSlug" FROM workflows
        WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;
      if (!existing.length) {
        throw new NotFoundException(`Workflow ${id} not found`);
      }

      if (existing[0].isDefault) {
        throw new BadRequestException('Cannot delete default workflow. Set another workflow as default first.');
      }

      await prisma.$executeRaw`
        UPDATE workflows SET deleted_at = NOW() WHERE id = ${id}::uuid
      `;

      // Remove from global slug registry
      if (existing[0].endpointSlug) {
        await this.removeGlobalSlug(existing[0].endpointSlug);
      }

      this.logger.log(`Deleted workflow: ${id}`);
    });
  }

  async activate(id: string, tenantId: string): Promise<WorkflowResponseDto> {
    return this.update(id, { status: 'active' }, tenantId);
  }

  async archive(id: string, tenantId: string): Promise<WorkflowResponseDto> {
    return this.update(id, { status: 'archived' }, tenantId);
  }

  private async validateWorkflowDefinition(definition: any): Promise<void> {
    if (!definition.steps || !Array.isArray(definition.steps)) {
      throw new BadRequestException('Workflow must have at least one step');
    }

    if (definition.steps.length === 0) {
      throw new BadRequestException('Workflow must have at least one step');
    }

    // Check for duplicate step IDs
    const stepIds = definition.steps.map((s: any) => s.id);
    const uniqueIds = new Set(stepIds);
    if (stepIds.length !== uniqueIds.size) {
      throw new BadRequestException('Workflow steps must have unique IDs');
    }

    // Validate provider codes exist - query from database
    // For now, allow any provider code since we have dynamic providers from provider_catalog
    // In a full implementation, this would query the provider_catalog table
    for (const step of definition.steps) {
      if (!step.providerCode || typeof step.providerCode !== 'string') {
        throw new BadRequestException(`Step "${step.name || step.id}" must have a valid providerCode`);
      }
    }
  }

  /**
   * Generate a URL-friendly endpoint slug from a workflow name.
   *
   * Lowercases the name, replaces non-alphanumeric chars with underscores,
   * and appends a numeric suffix (`_1`, `_2`, …) if the slug already exists
   * within the tenant. Caps at 50 chars and 100 retry attempts.
   */
  async generateEndpointSlug(name: string, tenantId: string): Promise<string> {
    // Convert to lowercase, replace spaces/special chars with underscores
    let baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')  // Remove leading/trailing underscores
      .substring(0, 50);  // Limit length

    // Check if slug exists and add suffix if needed
    let slug = baseSlug;
    let counter = 1;

    while (true) {
      const existing = await this.findBySlug(slug, tenantId);
      if (!existing) break;
      slug = `${baseSlug}_${counter}`;
      counter++;
      if (counter > 100) {
        throw new BadRequestException('Unable to generate unique slug');
      }
    }

    return slug;
  }

  /**
   * Validate that a slug is unique within the tenant (legacy, kept for compatibility)
   */
  private async validateSlugUnique(slug: string, tenantId: string, excludeId?: string): Promise<void> {
    await this.validateSlugUniqueGlobally(slug, excludeId);
  }

  /**
   * Validate that a slug is globally unique across all tenants by checking
   * the `public.workflow_slugs` registry. Throws `BadRequestException` on
   * collision. An optional `excludeWorkflowId` skips the current workflow
   * during updates.
   */
  private async validateSlugUniqueGlobally(slug: string, excludeWorkflowId?: string): Promise<void> {
    let existing: any[];

    if (excludeWorkflowId) {
      existing = await prisma.$queryRaw<any[]>`
        SELECT slug FROM public.workflow_slugs
        WHERE slug = ${slug}
          AND workflow_id != ${excludeWorkflowId}
        LIMIT 1
      `;
    } else {
      existing = await prisma.$queryRaw<any[]>`
        SELECT slug FROM public.workflow_slugs
        WHERE slug = ${slug}
        LIMIT 1
      `;
    }

    if (existing.length > 0) {
      throw new BadRequestException(`Endpoint slug '${slug}' is already in use by another workflow`);
    }
  }

  /**
   * Register a slug in the global registry
   */
  private async registerGlobalSlug(slug: string, tenantId: string, workflowId: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        INSERT INTO public.workflow_slugs (slug, tenant_id, workflow_id)
        VALUES (${slug}, ${tenantId}, ${workflowId})
        ON CONFLICT (slug) DO UPDATE SET
          tenant_id = ${tenantId},
          workflow_id = ${workflowId},
          updated_at = NOW()
      `;
      this.logger.debug(`Registered global slug: ${slug} for workflow ${workflowId}`);
    } catch (error) {
      this.logger.error(`Failed to register global slug ${slug}: ${error}`);
      throw new BadRequestException(`Failed to register endpoint slug '${slug}'`);
    }
  }

  /**
   * Remove a slug from the global registry
   */
  private async removeGlobalSlug(slug: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        DELETE FROM public.workflow_slugs WHERE slug = ${slug}
      `;
      this.logger.debug(`Removed global slug: ${slug}`);
    } catch (error) {
      this.logger.error(`Failed to remove global slug ${slug}: ${error}`);
      // Don't throw - this is cleanup, not critical path
    }
  }

  private mapToResponse(row: any): WorkflowResponseDto {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      endpointSlug: row.endpointSlug,
      status: row.status,
      isDefault: row.isDefault,
      definition: typeof row.definition === 'string' ? JSON.parse(row.definition) : row.definition,
      createdBy: row.createdBy,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      updatedAt: row.updatedAt?.toISOString?.() || row.updatedAt,
    };
  }
}
