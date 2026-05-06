import { Injectable, Logger, NotFoundException, ConflictException } from '@nestjs/common';
import { prisma } from '@salis/database';
import { v4 as uuidv4 } from 'uuid';
import {
  FormFlow,
  CreateFormFlowDto,
  UpdateFormFlowDto,
} from '../dto';

/**
 * Form Flow Service
 *
 * Uses the 'form_flows' table in tenant schema (SEPARATE from 'forms' table).
 * This is for multi-stage conditional forms with workflow chaining.
 *
 * Key differences from regular forms:
 * - form_flows: Multi-stage, conditional branching, silent workflow chaining
 * - forms: Single-stage, direct workflow execution
 *
 * The 'config' JSONB column stores:
 * - sections: FormSection[] - the form flow sections with triggers, branches, onComplete
 * - settings: FormFlowSettings - display and behavior settings
 *
 * Status mapping:
 * - 'draft' -> isPublished: false
 * - 'published' -> isPublished: true
 * - 'archived' -> soft deleted
 */
@Injectable()
export class FormFlowService {
  private readonly logger = new Logger(FormFlowService.name);

  /**
   * Get tenant schema name
   */
  private getTenantSchema(tenantId: string): string {
    return `tenant_${tenantId.replace(/-/g, '_')}`;
  }

  /**
   * Convert database row to FormFlow
   */
  private rowToFormFlow(row: any, tenantId: string): FormFlow {
    const config = row.config || {};
    return {
      id: row.id,
      tenantId,
      name: row.name,
      description: row.description,
      slug: row.slug,
      sections: config.sections || [],
      pipelines: config.pipelines || [],
      decisionRules: config.decisionRules || [],
      settings: config.settings || {},
      isPublished: row.status === 'published',
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * List all form flows for a tenant
   */
  async listFormFlows(tenantId: string): Promise<FormFlow[]> {
    const schema = this.getTenantSchema(tenantId);

    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id, name, description, slug, config, status,
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM ${schema}.form_flows
      WHERE deleted_at IS NULL
      ORDER BY created_at DESC
    `);

    return result.map(row => this.rowToFormFlow(row, tenantId));
  }

  /**
   * Get a form flow by ID
   */
  async getFormFlow(tenantId: string, formFlowId: string): Promise<FormFlow> {
    const schema = this.getTenantSchema(tenantId);

    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id, name, description, slug, config, status,
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM ${schema}.form_flows
      WHERE id = $1::uuid AND deleted_at IS NULL
    `, formFlowId);

    if (result.length === 0) {
      throw new NotFoundException(`Form flow ${formFlowId} not found`);
    }

    return this.rowToFormFlow(result[0], tenantId);
  }

  /**
   * Get a form flow by slug (for public access - requires tenant ID)
   */
  async getFormFlowBySlug(tenantId: string, slug: string): Promise<FormFlow> {
    const schema = this.getTenantSchema(tenantId);

    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id, name, description, slug, config, status,
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM ${schema}.form_flows
      WHERE slug = $1 AND status = 'published' AND deleted_at IS NULL
    `, slug);

    if (result.length === 0) {
      throw new NotFoundException(`Form flow with slug '${slug}' not found or not published`);
    }

    return this.rowToFormFlow(result[0], tenantId);
  }

  /**
   * Get a published form flow by slug (PUBLIC - no tenant ID required)
   * Looks up the tenant from the global form_flow_slugs registry
   */
  async getPublicFormFlowBySlug(slug: string): Promise<FormFlow> {
    // 1. Look up slug in global registry to get tenant_id and form_flow_id
    const slugResult = await prisma.$queryRawUnsafe<any[]>(`
      SELECT tenant_id, form_flow_id FROM public.form_flow_slugs WHERE slug = $1
    `, slug);

    if (slugResult.length === 0) {
      throw new NotFoundException(`Form flow with slug '${slug}' not found`);
    }

    const { tenant_id, form_flow_id } = slugResult[0];

    // 2. Fetch form flow from tenant schema
    const schema = this.getTenantSchema(tenant_id);
    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id, name, description, slug, config, status,
        created_at as "createdAt",
        updated_at as "updatedAt"
      FROM ${schema}.form_flows
      WHERE id = $1::uuid AND status = 'published' AND deleted_at IS NULL
    `, form_flow_id);

    if (result.length === 0) {
      throw new NotFoundException(`Form flow not found or not published`);
    }

    return this.rowToFormFlow(result[0], tenant_id);
  }

  /**
   * Create a new form flow
   */
  async createFormFlow(tenantId: string, dto: CreateFormFlowDto): Promise<FormFlow> {
    const schema = this.getTenantSchema(tenantId);
    const id = uuidv4();

    // Check if slug is unique within tenant form_flows
    const existing = await prisma.$queryRawUnsafe<any[]>(`
      SELECT id FROM ${schema}.form_flows WHERE slug = $1 AND deleted_at IS NULL
    `, dto.slug);

    if (existing.length > 0) {
      throw new ConflictException(`Form flow with slug '${dto.slug}' already exists`);
    }

    // Also check global form_flow_slugs registry (separate from form_slugs)
    const globalExisting = await prisma.$queryRawUnsafe<any[]>(`
      SELECT slug FROM public.form_flow_slugs WHERE slug = $1
    `, dto.slug);

    if (globalExisting.length > 0) {
      throw new ConflictException(`Form flow slug '${dto.slug}' is already in use`);
    }

    // Build config JSONB
    const config = {
      sections: dto.sections || [],
      pipelines: [],
      decisionRules: [],
      settings: dto.settings || {},
    };

    // Create the form flow
    await prisma.$executeRawUnsafe(`
      INSERT INTO ${schema}.form_flows (id, name, description, slug, config, status, created_at, updated_at)
      VALUES ($1::uuid, $2, $3, $4, $5::jsonb, 'draft', NOW(), NOW())
    `, id, dto.name, dto.description || null, dto.slug, JSON.stringify(config));

    // Register slug globally in form_flow_slugs (separate from form_slugs)
    await prisma.$executeRawUnsafe(`
      INSERT INTO public.form_flow_slugs (slug, tenant_id, form_flow_id, created_at, updated_at)
      VALUES ($1, $2::uuid, $3::uuid, NOW(), NOW())
    `, dto.slug, tenantId, id);

    this.logger.log({ message: 'Form flow created', formFlowId: id, slug: dto.slug, tenantId });

    return this.getFormFlow(tenantId, id);
  }

  /**
   * Update a form flow
   */
  async updateFormFlow(tenantId: string, formFlowId: string, dto: UpdateFormFlowDto): Promise<FormFlow> {
    const schema = this.getTenantSchema(tenantId);

    // Verify form flow exists
    const existing = await this.getFormFlow(tenantId, formFlowId);

    // If slug is being changed, check uniqueness
    if (dto.slug && dto.slug !== existing.slug) {
      const slugExists = await prisma.$queryRawUnsafe<any[]>(`
        SELECT id FROM ${schema}.form_flows WHERE slug = $1 AND id != $2::uuid AND deleted_at IS NULL
      `, dto.slug, formFlowId);

      if (slugExists.length > 0) {
        throw new ConflictException(`Form flow with slug '${dto.slug}' already exists`);
      }

      // Update global form_flow_slugs registry
      await prisma.$executeRawUnsafe(`
        UPDATE public.form_flow_slugs SET slug = $1, updated_at = NOW()
        WHERE form_flow_id = $2::uuid
      `, dto.slug, formFlowId);
    }

    // Build update query dynamically
    const updates: string[] = ['updated_at = NOW()'];
    const values: any[] = [];
    let paramIndex = 1;

    if (dto.name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(dto.name);
    }
    if (dto.description !== undefined) {
      updates.push(`description = $${paramIndex++}`);
      values.push(dto.description);
    }
    if (dto.slug !== undefined) {
      updates.push(`slug = $${paramIndex++}`);
      values.push(dto.slug);
    }

    // Handle sections, pipelines, decisionRules, and settings as config JSONB
    if (dto.sections !== undefined || dto.pipelines !== undefined || dto.decisionRules !== undefined || dto.settings !== undefined) {
      const newConfig = {
        sections: dto.sections !== undefined ? dto.sections : existing.sections,
        pipelines: dto.pipelines !== undefined ? dto.pipelines : (existing.pipelines || []),
        decisionRules: dto.decisionRules !== undefined ? dto.decisionRules : (existing.decisionRules || []),
        settings: dto.settings !== undefined ? dto.settings : existing.settings,
      };
      updates.push(`config = $${paramIndex++}::jsonb`);
      values.push(JSON.stringify(newConfig));
    }

    if (dto.isPublished !== undefined) {
      updates.push(`status = $${paramIndex++}`);
      values.push(dto.isPublished ? 'published' : 'draft');
    }

    values.push(formFlowId);

    await prisma.$executeRawUnsafe(`
      UPDATE ${schema}.form_flows
      SET ${updates.join(', ')}
      WHERE id = $${paramIndex}::uuid AND deleted_at IS NULL
    `, ...values);

    this.logger.log({ message: 'Form flow updated', formFlowId, tenantId });

    return this.getFormFlow(tenantId, formFlowId);
  }

  /**
   * Delete a form flow (soft delete)
   */
  async deleteFormFlow(tenantId: string, formFlowId: string): Promise<void> {
    const schema = this.getTenantSchema(tenantId);

    // Verify form flow exists
    const existing = await this.getFormFlow(tenantId, formFlowId);

    // Delete from global form_flow_slugs registry
    await prisma.$executeRawUnsafe(`
      DELETE FROM public.form_flow_slugs WHERE form_flow_id = $1::uuid
    `, formFlowId);

    // Soft delete the form flow
    await prisma.$executeRawUnsafe(`
      UPDATE ${schema}.form_flows
      SET deleted_at = NOW(), status = 'archived', updated_at = NOW()
      WHERE id = $1::uuid
    `, formFlowId);

    this.logger.log({ message: 'Form flow deleted', formFlowId, slug: existing.slug, tenantId });
  }

  /**
   * Publish or unpublish a form flow
   */
  async setPublished(tenantId: string, formFlowId: string, isPublished: boolean): Promise<FormFlow> {
    return this.updateFormFlow(tenantId, formFlowId, { isPublished });
  }

  /**
   * Duplicate a form flow
   */
  async duplicateFormFlow(tenantId: string, formFlowId: string, newSlug: string): Promise<FormFlow> {
    const existing = await this.getFormFlow(tenantId, formFlowId);

    return this.createFormFlow(tenantId, {
      name: `${existing.name} (Copy)`,
      description: existing.description,
      slug: newSlug,
      sections: existing.sections,
      settings: existing.settings,
    });
  }

  /**
   * List all submissions for a tenant, optionally filtered by form flow
   */
  async listSubmissions(
    tenantId: string,
    options?: {
      formFlowId?: string;
      status?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{
    submissions: any[];
    total: number;
  }> {
    const schema = this.getTenantSchema(tenantId);
    const limit = options?.limit || 50;
    const offset = options?.offset || 0;

    // Build WHERE clause
    const conditions: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (options?.formFlowId) {
      conditions.push(`s.form_flow_id = $${paramIndex++}::uuid`);
      values.push(options.formFlowId);
    }

    if (options?.status) {
      conditions.push(`s.status = $${paramIndex++}`);
      values.push(options.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Get total count
    const countResult = await prisma.$queryRawUnsafe<{ count: bigint }[]>(`
      SELECT COUNT(*) as count
      FROM ${schema}.form_flow_submissions s
      ${whereClause}
    `, ...values);

    const total = Number(countResult[0]?.count || 0);

    // Get submissions with form flow name
    values.push(limit, offset);
    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        s.id,
        s.form_flow_id as "formFlowId",
        s.status,
        s.current_section_id as "currentSectionId",
        s.section_states as "sectionStates",
        s.collected_data as "collectedData",
        s.verification_ids as "verificationIds",
        s.created_at as "createdAt",
        s.updated_at as "updatedAt",
        ff.name as "formFlowName",
        ff.slug as "formFlowSlug"
      FROM ${schema}.form_flow_submissions s
      LEFT JOIN ${schema}.form_flows ff ON s.form_flow_id = ff.id
      ${whereClause}
      ORDER BY s.created_at DESC
      LIMIT $${paramIndex++} OFFSET $${paramIndex++}
    `, ...values);

    // Transform results
    const submissions = result.map(row => ({
      id: row.id,
      formFlowId: row.formFlowId,
      formFlowName: row.formFlowName,
      formFlowSlug: row.formFlowSlug,
      status: row.status,
      currentSectionId: row.currentSectionId,
      sectionStates: row.sectionStates || {},
      collectedData: row.collectedData || {},
      verificationIds: row.verificationIds || [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      // Derive decision from status
      decision: this.getDecisionFromStatus(row.status),
    }));

    return { submissions, total };
  }

  /**
   * Get a single submission by ID with full details
   */
  async getSubmission(tenantId: string, submissionId: string): Promise<any> {
    const schema = this.getTenantSchema(tenantId);

    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        s.id,
        s.form_flow_id as "formFlowId",
        s.status,
        s.current_section_id as "currentSectionId",
        s.section_states as "sectionStates",
        s.collected_data as "collectedData",
        s.verification_ids as "verificationIds",
        s.created_at as "createdAt",
        s.updated_at as "updatedAt",
        ff.name as "formFlowName",
        ff.slug as "formFlowSlug",
        ff.config as "formFlowConfig"
      FROM ${schema}.form_flow_submissions s
      LEFT JOIN ${schema}.form_flows ff ON s.form_flow_id = ff.id
      WHERE s.id = $1::uuid
    `, submissionId);

    if (result.length === 0) {
      throw new NotFoundException(`Submission ${submissionId} not found`);
    }

    const row = result[0];
    return {
      id: row.id,
      formFlowId: row.formFlowId,
      formFlowName: row.formFlowName,
      formFlowSlug: row.formFlowSlug,
      status: row.status,
      currentSectionId: row.currentSectionId,
      sectionStates: row.sectionStates || {},
      collectedData: row.collectedData || {},
      verificationIds: row.verificationIds || [],
      sections: row.formFlowConfig?.sections || [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      decision: this.getDecisionFromStatus(row.status),
    };
  }

  /**
   * Helper to derive decision from status
   */
  private getDecisionFromStatus(status: string): string | null {
    switch (status) {
      case 'completed':
        return 'verified';
      case 'failed':
        return 'denied';
      case 'pending_review':
        return 'review';
      default:
        return null;
    }
  }
}
