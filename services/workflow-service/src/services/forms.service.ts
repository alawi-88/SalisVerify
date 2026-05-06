import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import {
  CreateFormDto,
  UpdateFormDto,
  FormResponseDto,
  GetAvailableFieldsDto,
  AvailableFieldDto,
} from '../dto/form.dto';

@Injectable()
export class FormsService {
  private readonly logger = new Logger(FormsService.name);

  // ============================================================================
  // CRUD OPERATIONS
  // ============================================================================

  /**
   * List all forms for a tenant
   */
  async findAll(tenantId: string): Promise<FormResponseDto[]> {
    return withTenantContext(tenantId, async () => {
      const forms = await prisma.$queryRaw<any[]>`
        SELECT id, name, slug, description, status, config,
               created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM forms
        WHERE deleted_at IS NULL
        ORDER BY created_at DESC
      `;
      return forms.map(this.mapToResponse);
    });
  }

  /**
   * Get a single form by ID
   */
  async findById(id: string, tenantId: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      const forms = await prisma.$queryRaw<any[]>`
        SELECT id, name, slug, description, status, config,
               created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM forms
        WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;

      if (!forms.length) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      return this.mapToResponse(forms[0]);
    });
  }

  /**
   * Get a form by slug within tenant
   */
  async findBySlug(slug: string, tenantId: string): Promise<FormResponseDto | null> {
    return withTenantContext(tenantId, async () => {
      const forms = await prisma.$queryRaw<any[]>`
        SELECT id, name, slug, description, status, config,
               created_by as "createdBy",
               created_at as "createdAt", updated_at as "updatedAt"
        FROM forms
        WHERE slug = ${slug} AND deleted_at IS NULL
        LIMIT 1
      `;

      return forms.length ? this.mapToResponse(forms[0]) : null;
    });
  }

  /**
   * Resolve a public form slug to a form across all tenants.
   *
   * Two-step lookup via `public.form_slugs` → tenant schema `forms` row.
   * Only returns forms with `status = 'published'`.
   */
  async findBySlugPublic(slug: string): Promise<(FormResponseDto & { tenantId: string }) | null> {
    // Query the global slugs table for secure, single-lookup resolution
    const slugRecord = await prisma.$queryRaw<any[]>`
      SELECT tenant_id as "tenantId", form_id as "formId"
      FROM public.form_slugs
      WHERE slug = ${slug}
    `;

    if (!slugRecord.length) {
      this.logger.debug(`No form found for slug: ${slug}`);
      return null;
    }

    const { tenantId, formId } = slugRecord[0];

    // Now fetch the form from the correct tenant schema
    try {
      const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;

      const forms = await prisma.$queryRawUnsafe<any[]>(
        `SELECT id, name, slug, description, status, config,
                created_by as "createdBy",
                created_at as "createdAt", updated_at as "updatedAt"
         FROM "${schemaName}".forms
         WHERE id = $1::uuid
           AND status = 'published'
           AND deleted_at IS NULL
         LIMIT 1`,
        formId
      );

      if (forms.length > 0) {
        return {
          ...this.mapToResponse(forms[0]),
          tenantId,
        };
      }

      // Form exists in global table but not published in tenant schema
      this.logger.warn(`Form ${formId} found in slug registry but not published in tenant ${tenantId}`);
      return null;
    } catch (error) {
      this.logger.error(`Error fetching form for slug ${slug}: ${error}`);
      return null;
    }
  }

  /**
   * Create a new form
   */
  async create(dto: CreateFormDto, tenantId: string, userId?: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Generate slug if not provided
      const slug = dto.slug || (await this.generateSlug(dto.name, tenantId));

      // Validate slug is unique GLOBALLY
      await this.validateSlugUniqueGlobally(slug);

      // Default config if not provided
      const config = dto.config || {
        version: 1,
        workflows: [],
        sections: [],
        settings: {
          submitButtonText: 'Submit',
          successMessage: 'Submitted successfully',
          showProgressBar: false,
          theme: 'light',
        },
      };

      const forms = await prisma.$queryRaw<any[]>`
        INSERT INTO forms (name, slug, description, status, config, created_by)
        VALUES (
          ${dto.name},
          ${slug},
          ${dto.description || null},
          'draft',
          ${JSON.stringify(config)}::jsonb,
          ${userId || null}::uuid
        )
        RETURNING id, name, slug, description, status, config,
                  created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      const form = forms[0];

      // Register slug in global registry with rollback on failure
      try {
        await this.registerGlobalSlug(slug, tenantId, form.id);
      } catch (error) {
        // Rollback: delete the form if slug registration fails
        this.logger.error(`Slug registration failed, rolling back form ${form.id}`);
        await prisma.$executeRaw`DELETE FROM forms WHERE id = ${form.id}::uuid`;
        throw error;
      }

      this.logger.log(`Created form: ${form.id} for tenant: ${tenantId}`);
      return this.mapToResponse(form);
    });
  }

  /**
   * Update an existing form
   */
  async update(id: string, dto: UpdateFormDto, tenantId: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Check form exists and get current slug
      const existing = await prisma.$queryRaw<any[]>`
        SELECT id, slug FROM forms WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;
      if (!existing.length) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      const oldSlug = existing[0].slug;

      // Validate slug is unique GLOBALLY if changing
      if (dto.slug && dto.slug !== oldSlug) {
        await this.validateSlugUniqueGlobally(dto.slug, id);
      }

      const forms = await prisma.$queryRaw<any[]>`
        UPDATE forms SET
          name = COALESCE(${dto.name || null}, name),
          slug = COALESCE(${dto.slug || null}, slug),
          description = COALESCE(${dto.description || null}, description),
          config = COALESCE(${dto.config ? JSON.stringify(dto.config) : null}::jsonb, config),
          updated_at = NOW()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, name, slug, description, status, config,
                  created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      if (!forms.length) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      const form = forms[0];

      // Update global slug registry if slug changed
      if (dto.slug && dto.slug !== oldSlug) {
        await this.removeGlobalSlug(oldSlug);
        await this.registerGlobalSlug(dto.slug, tenantId, id);
      }

      this.logger.log(`Updated form: ${id}`);
      return this.mapToResponse(form);
    });
  }

  /**
   * Soft delete a form
   */
  async delete(id: string, tenantId: string): Promise<void> {
    return withTenantContext(tenantId, async () => {
      // Check form exists and get slug
      const existing = await prisma.$queryRaw<any[]>`
        SELECT id, slug FROM forms WHERE id = ${id}::uuid AND deleted_at IS NULL
      `;
      if (!existing.length) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      await prisma.$executeRaw`
        UPDATE forms SET deleted_at = NOW() WHERE id = ${id}::uuid
      `;

      // Remove from global slug registry
      if (existing[0].slug) {
        await this.removeGlobalSlug(existing[0].slug);
      }

      this.logger.log(`Deleted form: ${id}`);
    });
  }

  // ============================================================================
  // STATUS OPERATIONS
  // ============================================================================

  /**
   * Publish a form (make it public)
   */
  async publish(id: string, tenantId: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Validate form before publishing
      const form = await this.findById(id, tenantId);

      // Check form has at least one workflow
      const config = form.config;
      if (!config.workflows || config.workflows.length === 0) {
        throw new BadRequestException('Form must have at least one workflow to publish');
      }

      // Check form has at least one field
      const hasFields = config.sections?.some(
        (section: any) => section.fields && section.fields.length > 0
      );
      if (!hasFields) {
        throw new BadRequestException('Form must have at least one field to publish');
      }

      // Check all required workflow fields are bound
      // This would require fetching workflow definitions - for now, basic validation
      const allBindings = (config.sections || []).flatMap((section: any) =>
        (section.fields || []).flatMap((field: any) => field.bindings || [])
      );

      if (allBindings.length === 0) {
        throw new BadRequestException('Form must have at least one field binding to publish');
      }

      const forms = await prisma.$queryRaw<any[]>`
        UPDATE forms SET status = 'published', updated_at = NOW()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, name, slug, description, status, config,
                  created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      this.logger.log(`Published form: ${id}`);
      return this.mapToResponse(forms[0]);
    });
  }

  /**
   * Archive a form
   */
  async archive(id: string, tenantId: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      const forms = await prisma.$queryRaw<any[]>`
        UPDATE forms SET status = 'archived', updated_at = NOW()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, name, slug, description, status, config,
                  created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      if (!forms.length) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      this.logger.log(`Archived form: ${id}`);
      return this.mapToResponse(forms[0]);
    });
  }

  /**
   * Unpublish a form (set back to draft)
   */
  async unpublish(id: string, tenantId: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      const forms = await prisma.$queryRaw<any[]>`
        UPDATE forms SET status = 'draft', updated_at = NOW()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, name, slug, description, status, config,
                  created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      if (!forms.length) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      this.logger.log(`Unpublished form: ${id}`);
      return this.mapToResponse(forms[0]);
    });
  }

  /**
   * Duplicate a form
   * Creates a copy of the form with a new slug (appends -copy or -copy-N)
   */
  async duplicate(id: string, tenantId: string, userId?: string): Promise<FormResponseDto> {
    return withTenantContext(tenantId, async () => {
      // Get original form
      const original = await this.findById(id, tenantId);
      if (!original) {
        throw new NotFoundException(`Form ${id} not found`);
      }

      // Generate new name and slug
      const newName = `${original.name} (Copy)`;
      const newSlug = await this.generateUniqueSlugForDuplicate(original.slug, tenantId);

      // Validate the new slug is unique globally
      await this.validateSlugUniqueGlobally(newSlug);

      // Create the duplicate form
      const forms = await prisma.$queryRaw<any[]>`
        INSERT INTO forms (name, slug, description, status, config, created_by)
        VALUES (
          ${newName},
          ${newSlug},
          ${original.description || null},
          'draft',
          ${JSON.stringify(original.config)}::jsonb,
          ${userId || null}::uuid
        )
        RETURNING id, name, slug, description, status, config,
                  created_by as "createdBy",
                  created_at as "createdAt", updated_at as "updatedAt"
      `;

      const form = forms[0];

      // Register slug in global registry with rollback on failure
      try {
        await this.registerGlobalSlug(newSlug, tenantId, form.id);
      } catch (error) {
        // Rollback: delete the form if slug registration fails
        this.logger.error(`Slug registration failed, rolling back duplicated form ${form.id}`);
        await prisma.$executeRaw`DELETE FROM forms WHERE id = ${form.id}::uuid`;
        throw error;
      }

      this.logger.log(`Duplicated form ${id} to ${form.id} for tenant: ${tenantId}`);
      return this.mapToResponse(form);
    });
  }

  // ============================================================================
  // AVAILABLE FIELDS (for form builder)
  // ============================================================================

  /**
   * Collect all input fields required by the selected workflows' steps.
   *
   * For each workflow → step → provider check-type, queries
   * `public.provider_check_types` and returns the `inputFields` array
   * mapped to an `AvailableFieldDto`. Used by the form builder UI so the
   * user can drag-and-drop fields from their workflows into a form.
   */
  async getAvailableFields(
    dto: GetAvailableFieldsDto,
    tenantId: string
  ): Promise<AvailableFieldDto[]> {
    const availableFields: AvailableFieldDto[] = [];

    return withTenantContext(tenantId, async () => {
      for (const workflowId of dto.workflowIds) {
        // Get workflow
        const workflows = await prisma.$queryRaw<any[]>`
          SELECT id, name, definition FROM workflows
          WHERE id = ${workflowId}::uuid AND deleted_at IS NULL
        `;

        if (!workflows.length) {
          this.logger.warn(`Workflow ${workflowId} not found`);
          continue;
        }

        const workflow = workflows[0];
        const definition =
          typeof workflow.definition === 'string'
            ? JSON.parse(workflow.definition)
            : workflow.definition;

        // For each step in the workflow
        for (const step of definition.steps || []) {
          // Get input fields from provider catalog
          const checkTypes = await prisma.$queryRaw<any[]>`
            SELECT ct.input_fields as "inputFields"
            FROM public.provider_check_types ct
            JOIN public.provider_catalog p ON ct.provider_id = p.id
            WHERE p.code = ${step.providerCode} AND ct.code = ${step.checkType}
          `;

          if (!checkTypes.length) {
            this.logger.warn(
              `Check type ${step.checkType} not found for provider ${step.providerCode}`
            );
            continue;
          }

          const inputFields = checkTypes[0].inputFields || [];

          // Map each input field to available field format
          for (const field of inputFields) {
            availableFields.push({
              workflowId: workflow.id,
              workflowName: workflow.name,
              stepId: step.id,
              stepName: step.name,
              providerCode: step.providerCode,
              checkType: step.checkType,
              field: {
                name: field.name,
                label: field.label,
                type: this.mapProviderTypeToFormType(field.type),
                required: field.required || false,
                placeholder: field.placeholder,
                helpText: field.helpText,
              },
            });
          }
        }
      }

      return availableFields;
    });
  }

  // ============================================================================
  // HELPER METHODS
  // ============================================================================

  /**
   * Generate a URL-friendly slug from form name
   */
  private async generateSlug(name: string, tenantId: string): Promise<string> {
    // Convert to lowercase, replace spaces/special chars with hyphens
    let baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') // Remove leading/trailing hyphens
      .substring(0, 80); // Limit length

    // Check if slug exists and add suffix if needed
    let slug = baseSlug;
    let counter = 1;

    while (true) {
      const existing = await this.findBySlug(slug, tenantId);
      if (!existing) break;
      slug = `${baseSlug}-${counter}`;
      counter++;
      if (counter > 100) {
        throw new BadRequestException('Unable to generate unique slug');
      }
    }

    return slug;
  }

  /**
   * Generate a unique slug for form duplication
   * Appends -copy, -copy-2, -copy-3, etc.
   */
  private async generateUniqueSlugForDuplicate(originalSlug: string, tenantId: string): Promise<string> {
    // Remove any existing -copy suffix
    const baseSlug = originalSlug.replace(/-copy(-\d+)?$/, '');
    let newSlug = `${baseSlug}-copy`;
    let counter = 2;

    // Check global registry for uniqueness
    while (true) {
      const existing = await prisma.$queryRaw<any[]>`
        SELECT slug FROM public.form_slugs WHERE slug = ${newSlug} LIMIT 1
      `;

      if (existing.length === 0) break;

      newSlug = `${baseSlug}-copy-${counter}`;
      counter++;

      if (counter > 100) {
        throw new BadRequestException('Unable to generate unique slug for duplicate');
      }
    }

    return newSlug;
  }

  /**
   * Validate that a slug is unique GLOBALLY across all tenants
   */
  private async validateSlugUniqueGlobally(slug: string, excludeFormId?: string): Promise<void> {
    let existing: any[];

    if (excludeFormId) {
      existing = await prisma.$queryRaw<any[]>`
        SELECT slug FROM public.form_slugs
        WHERE slug = ${slug}
          AND form_id != ${excludeFormId}::uuid
        LIMIT 1
      `;
    } else {
      existing = await prisma.$queryRaw<any[]>`
        SELECT slug FROM public.form_slugs
        WHERE slug = ${slug}
        LIMIT 1
      `;
    }

    if (existing.length > 0) {
      throw new BadRequestException(`Form slug '${slug}' is already in use`);
    }
  }

  /**
   * Register a slug in the global registry
   */
  private async registerGlobalSlug(slug: string, tenantId: string, formId: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        INSERT INTO public.form_slugs (slug, tenant_id, form_id)
        VALUES (${slug}, ${tenantId}::uuid, ${formId}::uuid)
        ON CONFLICT (slug) DO UPDATE SET
          tenant_id = ${tenantId}::uuid,
          form_id = ${formId}::uuid,
          updated_at = NOW()
      `;
      this.logger.debug(`Registered global form slug: ${slug} for form ${formId}`);
    } catch (error) {
      this.logger.error(`Failed to register global form slug ${slug}: ${error}`);
      throw new BadRequestException(`Failed to register form slug '${slug}'`);
    }
  }

  /**
   * Remove a slug from the global registry
   */
  private async removeGlobalSlug(slug: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        DELETE FROM public.form_slugs WHERE slug = ${slug}
      `;
      this.logger.debug(`Removed global form slug: ${slug}`);
    } catch (error) {
      this.logger.error(`Failed to remove global form slug ${slug}: ${error}`);
      // Don't throw - this is cleanup, not critical path
    }
  }

  /**
   * Map provider input field type to form field type
   */
  private mapProviderTypeToFormType(providerType: string): string {
    const typeMap: Record<string, string> = {
      text: 'text',
      number: 'number',
      date: 'date',
      select: 'select',
      checkbox: 'checkbox',
      textarea: 'textarea',
      email: 'email',
      phone: 'phone',
    };
    return typeMap[providerType] || 'text';
  }

  /**
   * Map database row to response DTO
   */
  private mapToResponse(row: any): FormResponseDto {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      status: row.status,
      config: typeof row.config === 'string' ? JSON.parse(row.config) : row.config,
      createdBy: row.createdBy,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      updatedAt: row.updatedAt?.toISOString?.() || row.updatedAt,
    };
  }
}
