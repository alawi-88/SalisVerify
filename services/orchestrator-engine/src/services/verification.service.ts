import { Injectable, Logger, NotFoundException, InternalServerErrorException, OnModuleInit, Inject, forwardRef } from '@nestjs/common';
import { prisma, withTenantContext, Prisma } from '@salis/database';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';
import { PiiEncryptionService } from './pii-encryption.service';
import { WebhookDeliveryService } from './webhook-delivery.service';

/**
 * Retry helper for tenant context operations. The module-level tenant context
 * tracking can race with background tasks (webhook retry scheduler). If a
 * "Cannot switch tenant context" error occurs, wait briefly and retry.
 */
async function withTenantContextRetry<T>(tenantId: string, fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTenantContext(tenantId, fn);
    } catch (err) {
      if (attempt < maxRetries && (err as Error).message?.includes('Cannot switch tenant context')) {
        await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Unreachable');
}

export interface CreateVerificationDto {
  externalId?: string;
  workflowId: string;
  subject: {
    type: 'individual' | 'business';
    firstName?: string;
    lastName?: string;
    email?: string;
    ssn?: string;
    dateOfBirth?: string;
    businessName?: string;
    ein?: string;
    address?: {
      street: string;
      city: string;
      state: string;
      zip: string;
      country?: string;
    };
  };
  metadata?: Record<string, unknown>;
  source?: string;
  ipAddress?: string;
}

export interface VerificationRecord {
  id: string;
  externalId?: string;
  workflowId: string;
  status: string;
  subjectType: string;
  finalDecision?: string;
  decisionReasons: string[];
  riskScore?: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  // Override tracking
  originalDecision?: string;
  overriddenBy?: string;
  overriddenAt?: string;
  overrideReason?: string;
}

export interface VerificationNoteRecord {
  id: string;
  verificationId: string;
  authorId?: string;
  authorName?: string;
  content: string;
  createdAt: string;
}

export interface VerificationCheckRecord {
  id: string;
  verificationId: string;
  stepId: string;
  providerCode: string;
  checkType: string;
  status: string;
  resultCode?: string;
  resultMessage?: string;
  resultData: Record<string, unknown>;
  latencyMs?: number;
  createdAt: string;
  completedAt?: string;
}

/**
 * Record of a single step execution within a V2 workflow verification.
 * Includes the provider response, rule evaluation outcome, and per-step decision.
 */
export interface StepExecutionRecord {
  id: string;
  verificationId: string;
  stepId: string;
  stepIndex: number;
  providerCode: string;
  checkType: string;
  status: string;
  response: Record<string, unknown>;
  ruleEvaluation?: {
    evaluated: boolean;
    matchedRule?: { id: string; name: string; priority: number };
    decision: string;
    reason: string;
    riskScoreModifier?: number;
  };
  decision?: string;
  decisionReason?: string;
  latencyMs?: number;
  createdAt: string;
  completedAt?: string;
}

@Injectable()
export class VerificationService implements OnModuleInit {
  private readonly logger = new Logger(VerificationService.name);
  /** Track tenants for which notes/override migration has been ensured. */
  private readonly migratedTenants = new Set<string>();

  constructor(
    private readonly piiEncryption: PiiEncryptionService,
    @Inject(forwardRef(() => WebhookDeliveryService))
    private readonly webhookDelivery: WebhookDeliveryService,
  ) {}

  /**
   * Auto-migrate: ensure verification_notes table and override columns exist
   * for all active tenants. All statements are idempotent (IF NOT EXISTS).
   */
  async onModuleInit() {
    try {
      const tenants = await prisma.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT id FROM public.tenants WHERE status = 'active'`
      );

      for (const tenant of tenants) {
        await this.ensureNotesAndOverrideExist(tenant.id);
      }
      this.logger.log(`Verification schema migration completed for ${tenants.length} tenant(s)`);
    } catch (err) {
      this.logger.warn(`Verification auto-migration failed (non-fatal): ${(err as Error).message}`);
    }
  }

  /**
   * Ensure verification_notes table and override columns exist for a specific tenant.
   * Idempotent — uses an in-memory set to avoid re-running DDL after first success.
   */
  async ensureNotesAndOverrideExist(tenantId: string): Promise<void> {
    if (this.migratedTenants.has(tenantId)) return;

    const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;
    const schemaNameSafe = tenantId.replace(/-/g, '_');
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "${schemaName}".verification_notes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          verification_id UUID NOT NULL,
          author_id UUID,
          author_name VARCHAR(200),
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      // Use short index name (under 63 chars for PostgreSQL limit)
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_${schemaNameSafe}_vn_vid
        ON "${schemaName}".verification_notes(verification_id)
      `);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${schemaName}".verifications ADD COLUMN IF NOT EXISTS original_decision VARCHAR(30)`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${schemaName}".verifications ADD COLUMN IF NOT EXISTS overridden_by UUID`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${schemaName}".verifications ADD COLUMN IF NOT EXISTS overridden_at TIMESTAMPTZ`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "${schemaName}".verifications ADD COLUMN IF NOT EXISTS override_reason TEXT`);
      this.migratedTenants.add(tenantId);
      this.logger.log(`Verification notes/override migration ready for ${schemaName}`);
    } catch (err) {
      this.logger.error(`Migration FAILED for ${schemaName}: ${(err as Error).message}`);
    }
  }

  /**
   * Dedup window: how recently an identical subject+workflow must appear for
   * a new request to be merged into the existing verification instead of
   * creating a duplicate. Default 24h, overridable via env.
   */
  private readonly dedupWindowHours = Number(
    process.env.VERIFICATION_DEDUP_WINDOW_HOURS || 24,
  );

  /**
   * Create a new verification record.
   *
   * Deduplication: if an identical subject (by hash) was already submitted
   * for the same workflow within the dedup window, return that existing
   * verification rather than creating a duplicate. Dedup can be bypassed
   * per-request by passing `dto.metadata.skipDedup = true`.
   */
  async create(dto: CreateVerificationDto, tenantId: string): Promise<VerificationRecord> {
    return withTenantContext(tenantId, async () => {
      // Hash subject data for deduplication (hash is not PII — one-way SHA-256)
      const subjectHash = this.hashSubject(dto.subject);

      // Dedup check — look for a recent verification with the same hash in
      // the same workflow. Index idx_<tenant>_verifications_dedup covers this.
      const skipDedup = (dto.metadata as any)?.skipDedup === true;
      if (!skipDedup) {
        // Postgres casts text → interval, so pass "<N> hours" as a string param.
        const dedupInterval = `${this.dedupWindowHours} hours`;
        const existing = await prisma.$queryRaw<any[]>`
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt"
          FROM verifications
          WHERE workflow_id = ${dto.workflowId}::uuid
            AND subject_data_hash = ${subjectHash}
            AND created_at > NOW() - ${dedupInterval}::interval
          ORDER BY created_at DESC
          LIMIT 1
        `;

        if (existing.length > 0) {
          this.logger.log(
            `Dedup hit: returning existing verification ${existing[0].id} ` +
              `(subject hash ${subjectHash.slice(0, 8)}...)`,
          );
          return this.mapVerificationRecord(existing[0]);
        }
      }

      const id = uuidv4();
      const subjectDataEncrypted = this.piiEncryption.encrypt(dto.subject as Record<string, unknown>);

      const verifications = await prisma.$queryRaw<any[]>`
        INSERT INTO verifications (
          id, external_id, workflow_id, status, subject_type,
          subject_data_encrypted, subject_data_hash, metadata, source, ip_address
        )
        VALUES (
          ${id}::uuid,
          ${dto.externalId || null},
          ${dto.workflowId}::uuid,
          'pending',
          ${dto.subject.type},
          ${subjectDataEncrypted},
          ${subjectHash},
          ${JSON.stringify(dto.metadata || {})}::jsonb,
          ${dto.source || 'api'},
          ${dto.ipAddress || null}
        )
        RETURNING id, external_id as "externalId", workflow_id as "workflowId",
                  status, subject_type as "subjectType", final_decision as "finalDecision",
                  decision_reasons as "decisionReasons", risk_score as "riskScore",
                  metadata, created_at as "createdAt", started_at as "startedAt",
                  completed_at as "completedAt"
      `;

      this.logger.log(`Created verification: ${id}`);
      return this.mapVerificationRecord(verifications[0]);
    });
  }

  /**
   * List verifications with pagination and filtering
   */
  async list(
    tenantId: string,
    options: {
      page?: number;
      limit?: number;
      status?: string;
      workflowId?: string;
    } = {}
  ): Promise<{
    items: VerificationRecord[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    return withTenantContext(tenantId, async () => {
      const page = options.page || 1;
      const limit = Math.min(options.limit || 20, 100); // Max 100 per page
      const offset = (page - 1) * limit;

      // Build WHERE conditions
      const conditions: string[] = [];
      const params: any[] = [];
      let paramIndex = 1;

      if (options.status) {
        conditions.push(`status = $${paramIndex}`);
        params.push(options.status);
        paramIndex++;
      }

      if (options.workflowId) {
        conditions.push(`workflow_id = $${paramIndex}::uuid`);
        params.push(options.workflowId);
        paramIndex++;
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      // Get total count
      const countQuery = `SELECT COUNT(*)::int as count FROM verifications ${whereClause}`;
      const countResult = await prisma.$queryRawUnsafe<any[]>(countQuery, ...params);
      const total = countResult[0]?.count || 0;

      // Get items (with fallback if override columns don't exist yet)
      let items: any[];
      try {
        const itemsQuery = `
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, source, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt",
                 original_decision as "originalDecision", overridden_by as "overriddenBy",
                 overridden_at as "overriddenAt", override_reason as "overrideReason"
          FROM verifications
          ${whereClause}
          ORDER BY created_at DESC
          LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
        `;
        items = await prisma.$queryRawUnsafe<any[]>(itemsQuery, ...params, limit, offset);
      } catch (err) {
        // Fallback: override columns may not exist yet
        this.logger.warn(`Override columns not available in list query, using fallback: ${(err as Error).message}`);
        const fallbackQuery = `
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, source, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt"
          FROM verifications
          ${whereClause}
          ORDER BY created_at DESC
          LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
        `;
        items = await prisma.$queryRawUnsafe<any[]>(fallbackQuery, ...params, limit, offset);
      }

      return {
        items: items.map(this.mapVerificationRecord),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    });
  }

  /**
   * Get verification by ID
   */
  async findById(id: string, tenantId: string): Promise<VerificationRecord> {
    return withTenantContext(tenantId, async () => {
      let verifications: any[];
      try {
        verifications = await prisma.$queryRaw<any[]>`
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt",
                 original_decision as "originalDecision", overridden_by as "overriddenBy",
                 overridden_at as "overriddenAt", override_reason as "overrideReason"
          FROM verifications
          WHERE id = ${id}::uuid
        `;
      } catch (err) {
        // Fallback: override columns may not exist yet
        this.logger.warn(`Override columns not available, using fallback query: ${(err as Error).message}`);
        verifications = await prisma.$queryRaw<any[]>`
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt"
          FROM verifications
          WHERE id = ${id}::uuid
        `;
      }

      if (!verifications.length) {
        throw new NotFoundException(`Verification ${id} not found`);
      }

      return this.mapVerificationRecord(verifications[0]);
    });
  }

  /**
   * Get verification by ID with associated checks and step executions.
   * Runs all three queries (verification, checks, steps) in parallel within a
   * single tenant context to avoid RLS nesting issues.
   */
  async findByIdWithDetails(id: string, tenantId: string): Promise<VerificationRecord & { checks: VerificationCheckRecord[]; steps: StepExecutionRecord[] }> {
    return withTenantContext(tenantId, async () => {
      // Get verification (with fallback if override columns don't exist yet)
      let verifications: any[];
      try {
        verifications = await prisma.$queryRaw<any[]>`
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt",
                 original_decision as "originalDecision", overridden_by as "overriddenBy",
                 overridden_at as "overriddenAt", override_reason as "overrideReason"
          FROM verifications
          WHERE id = ${id}::uuid
        `;
      } catch (err) {
        this.logger.warn(`Override columns not available, using fallback query: ${(err as Error).message}`);
        verifications = await prisma.$queryRaw<any[]>`
          SELECT id, external_id as "externalId", workflow_id as "workflowId",
                 status, subject_type as "subjectType", final_decision as "finalDecision",
                 decision_reasons as "decisionReasons", risk_score as "riskScore",
                 metadata, created_at as "createdAt", started_at as "startedAt",
                 completed_at as "completedAt"
          FROM verifications
          WHERE id = ${id}::uuid
        `;
      }

      if (!verifications.length) {
        throw new NotFoundException(`Verification ${id} not found`);
      }

      // Get checks (always available)
      let checks: any[] = [];
      try {
        checks = await prisma.$queryRaw<any[]>`
          SELECT id, verification_id as "verificationId", step_id as "stepId",
                 provider_code as "providerCode", check_type as "checkType",
                 status, result_code as "resultCode", result_message as "resultMessage",
                 result_data as "resultData", latency_ms as "latencyMs",
                 created_at as "createdAt", completed_at as "completedAt"
          FROM verification_checks
          WHERE verification_id = ${id}::uuid
          ORDER BY created_at ASC
        `;
      } catch (err) {
        this.logger.warn(`Failed to fetch verification checks: ${(err as Error).message}`);
      }

      // Get step executions (may not exist for older verifications or V1 workflows)
      let steps: any[] = [];
      try {
        steps = await prisma.$queryRaw<any[]>`
          SELECT
            id,
            verification_id as "verificationId",
            step_id as "stepId",
            step_index as "stepIndex",
            provider_code as "providerCode",
            check_type as "checkType",
            status,
            provider_result as "response",
            rule_evaluation as "ruleEvaluation",
            decision,
            decision_reason as "decisionReason",
            latency_ms as "latencyMs",
            created_at as "createdAt",
            completed_at as "completedAt"
          FROM step_executions
          WHERE verification_id = ${id}::uuid
          ORDER BY step_index ASC
        `;
      } catch (err) {
        this.logger.warn(`Step executions not available (table may not exist): ${(err as Error).message}`);
      }

      return {
        ...this.mapVerificationRecord(verifications[0]),
        checks: checks.map(this.mapCheckRecord),
        steps: steps.map(this.mapStepExecutionRecord),
      };
    });
  }

  /**
   * Update verification status and optional decision fields.
   */
  async updateStatus(
    id: string,
    tenantId: string,
    status: string,
    additionalFields?: {
      finalDecision?: string;
      decisionReasons?: string[];
      riskScore?: number;
    }
  ): Promise<VerificationRecord> {
    return withTenantContext(tenantId, async () => {
      // Build parameterized SET clause — all values passed as $N params
      const setClauses: string[] = ['status = $2', 'updated_at = NOW()'];
      const params: any[] = [id, status];
      let paramIndex = 3;

      if (status === 'in_progress') {
        setClauses.push('started_at = COALESCE(started_at, NOW())');
      }

      if (status === 'completed' || status === 'failed' || status === 'review_required') {
        setClauses.push('completed_at = NOW()');
      }

      if (additionalFields?.finalDecision) {
        setClauses.push(`final_decision = $${paramIndex}`);
        params.push(additionalFields.finalDecision);
        paramIndex++;
      }

      if (additionalFields?.decisionReasons) {
        setClauses.push(`decision_reasons = $${paramIndex}::jsonb`);
        params.push(JSON.stringify(additionalFields.decisionReasons));
        paramIndex++;
      }

      if (additionalFields?.riskScore !== undefined) {
        setClauses.push(`risk_score = $${paramIndex}`);
        params.push(additionalFields.riskScore);
        paramIndex++;
      }

      const query = `
        UPDATE verifications
        SET ${setClauses.join(', ')}
        WHERE id = $1::uuid
        RETURNING id, external_id as "externalId", workflow_id as "workflowId",
                  status, subject_type as "subjectType", final_decision as "finalDecision",
                  decision_reasons as "decisionReasons", risk_score as "riskScore",
                  metadata, created_at as "createdAt", started_at as "startedAt",
                  completed_at as "completedAt"
      `;

      const verifications = await prisma.$queryRawUnsafe<any[]>(query, ...params);
      return this.mapVerificationRecord(verifications[0]);
    });
  }

  /**
   * Create a verification check record
   */
  async createCheck(
    verificationId: string,
    stepId: string,
    providerCode: string,
    checkType: string,
    tenantId: string
  ): Promise<VerificationCheckRecord> {
    return withTenantContext(tenantId, async () => {
      const id = uuidv4();

      const checks = await prisma.$queryRaw<any[]>`
        INSERT INTO verification_checks (
          id, verification_id, step_id, provider_code, check_type, status
        )
        VALUES (
          ${id}::uuid, ${verificationId}::uuid, ${stepId}, ${providerCode}, ${checkType}, 'pending'
        )
        RETURNING id, verification_id as "verificationId", step_id as "stepId",
                  provider_code as "providerCode", check_type as "checkType",
                  status, result_code as "resultCode", result_message as "resultMessage",
                  result_data as "resultData", latency_ms as "latencyMs",
                  created_at as "createdAt", completed_at as "completedAt"
      `;

      return this.mapCheckRecord(checks[0]);
    });
  }

  /**
   * Update a verification check with results
   */
  async updateCheck(
    checkId: string,
    tenantId: string,
    result: {
      status: string;
      resultCode?: string;
      resultMessage?: string;
      resultData?: Record<string, unknown>;
      latencyMs?: number;
    }
  ): Promise<VerificationCheckRecord> {
    return withTenantContext(tenantId, async () => {
      const checks = await prisma.$queryRaw<any[]>`
        UPDATE verification_checks
        SET status = ${result.status},
            result_code = ${result.resultCode || null},
            result_message = ${result.resultMessage || null},
            result_data = ${JSON.stringify(result.resultData || {})}::jsonb,
            latency_ms = ${result.latencyMs || null},
            completed_at = NOW()
        WHERE id = ${checkId}::uuid
        RETURNING id, verification_id as "verificationId", step_id as "stepId",
                  provider_code as "providerCode", check_type as "checkType",
                  status, result_code as "resultCode", result_message as "resultMessage",
                  result_data as "resultData", latency_ms as "latencyMs",
                  created_at as "createdAt", completed_at as "completedAt"
      `;

      return this.mapCheckRecord(checks[0]);
    });
  }

  /**
   * Get all checks for a verification
   */
  async getChecks(verificationId: string, tenantId: string): Promise<VerificationCheckRecord[]> {
    return withTenantContext(tenantId, async () => {
      const checks = await prisma.$queryRaw<any[]>`
        SELECT id, verification_id as "verificationId", step_id as "stepId",
               provider_code as "providerCode", check_type as "checkType",
               status, result_code as "resultCode", result_message as "resultMessage",
               result_data as "resultData", latency_ms as "latencyMs",
               created_at as "createdAt", completed_at as "completedAt"
        FROM verification_checks
        WHERE verification_id = ${verificationId}::uuid
        ORDER BY created_at ASC
      `;

      return checks.map(this.mapCheckRecord);
    });
  }

  /**
   * Get step executions for a verification (V2 workflow results with rule evaluation)
   */
  async getStepExecutions(verificationId: string, tenantId: string): Promise<StepExecutionRecord[]> {
    return withTenantContext(tenantId, async () => {
      const steps = await prisma.$queryRaw<any[]>`
        SELECT
          id,
          verification_id as "verificationId",
          step_id as "stepId",
          step_index as "stepIndex",
          provider_code as "providerCode",
          check_type as "checkType",
          status,
          provider_result as "response",
          rule_evaluation as "ruleEvaluation",
          decision,
          decision_reason as "decisionReason",
          latency_ms as "latencyMs",
          created_at as "createdAt",
          completed_at as "completedAt"
        FROM step_executions
        WHERE verification_id = ${verificationId}::uuid
        ORDER BY step_index ASC
      `;

      return steps.map(this.mapStepExecutionRecord);
    });
  }

  /**
   * Override the decision on a review_required verification (manual review action).
   * Uses prisma.$transaction to pin a single connection — avoids the search_path
   * and query running on different pool connections after DDL in ensureNotesAndOverrideExist.
   */
  async overrideDecision(
    id: string,
    tenantId: string,
    decision: 'approved' | 'denied',
    reason: string,
    userId?: string,
    userName?: string
  ): Promise<VerificationRecord> {
    await this.ensureNotesAndOverrideExist(tenantId);
    const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;
    try {
      const verifications = await prisma.$transaction(async (tx) => {
        // Pin connection: set search_path on this exact connection
        await tx.$executeRawUnsafe(`SET search_path TO "${schemaName}", public`);

        // Fetch current verification to validate
        const current = await tx.$queryRaw<any[]>`
          SELECT id, status, final_decision as "finalDecision"
          FROM verifications WHERE id = ${id}::uuid
        `;

        if (!current.length) {
          throw new NotFoundException(`Verification ${id} not found`);
        }

        if (current[0].status !== 'review_required') {
          throw new NotFoundException(`Verification ${id} is not in review_required status (current: ${current[0].status})`);
        }

        // Update with override
        const rows = await tx.$queryRaw<any[]>`
          UPDATE verifications
          SET final_decision = ${decision},
              status = 'completed',
              original_decision = final_decision,
              overridden_by = ${userId || null}::uuid,
              overridden_at = NOW(),
              override_reason = ${reason},
              completed_at = NOW(),
              updated_at = NOW()
          WHERE id = ${id}::uuid
          RETURNING id, external_id as "externalId", workflow_id as "workflowId",
                    status, subject_type as "subjectType", final_decision as "finalDecision",
                    decision_reasons as "decisionReasons", risk_score as "riskScore",
                    metadata, created_at as "createdAt", started_at as "startedAt",
                    completed_at as "completedAt",
                    original_decision as "originalDecision", overridden_by as "overriddenBy",
                    overridden_at as "overriddenAt", override_reason as "overrideReason"
        `;

        // Insert audit log (non-fatal)
        try {
          await tx.$queryRaw`
            INSERT INTO audit_logs (id, event_type, event_category, actor_type, actor_id, resource_type, resource_id, action, changes, metadata)
            VALUES (
              gen_random_uuid(),
              'verification.decision_overridden',
              'verification',
              'user',
              ${userId || null}::uuid,
              'verification',
              ${id}::uuid,
              'updated',
              ${JSON.stringify({
                originalDecision: current[0].finalDecision,
                newDecision: decision,
                reason,
              })}::jsonb,
              ${JSON.stringify({ userName: userName || 'Unknown' })}::jsonb
            )
          `;
        } catch (err) {
          this.logger.warn(`Failed to insert audit log for verification override: ${err}`);
        }

        return rows;
      });

      this.logger.log(`Verification ${id} decision overridden to ${decision} by ${userName || userId || 'unknown'}`);

      const result = this.mapVerificationRecord(verifications[0]);

      // Emit webhook event (non-blocking, outside transaction)
      this.webhookDelivery.emitEvent(tenantId, 'verification.decision_overridden', result as any).catch(err => {
        this.logger.warn(`Failed to emit webhook event for decision override: ${(err as Error).message}`);
      });

      return result;
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Failed to override decision for verification ${id}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to override verification decision. Override columns may not exist — the service may need to restart to run migrations. Details: ${(err as Error).message}`
      );
    }
  }

  /**
   * Add a note to a verification
   */
  async addNote(
    verificationId: string,
    tenantId: string,
    content: string,
    userId?: string,
    userName?: string
  ): Promise<VerificationNoteRecord> {
    await this.ensureNotesAndOverrideExist(tenantId);
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const notes = await prisma.$queryRaw<any[]>`
          INSERT INTO verification_notes (id, verification_id, author_id, author_name, content)
          VALUES (gen_random_uuid(), ${verificationId}::uuid, ${userId || null}::uuid, ${userName || 'Unknown'}, ${content})
          RETURNING id, verification_id as "verificationId", author_id as "authorId",
                    author_name as "authorName", content, created_at as "createdAt"
        `;

        return this.mapNoteRecord(notes[0]);
      });
    } catch (err) {
      this.logger.error(`Failed to add note to verification ${verificationId}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to add note. The verification_notes table may not exist — the service may need to restart to run migrations. Details: ${(err as Error).message}`
      );
    }
  }

  /**
   * List notes for a verification
   */
  async listNotes(verificationId: string, tenantId: string): Promise<VerificationNoteRecord[]> {
    await this.ensureNotesAndOverrideExist(tenantId);
    try {
      return await withTenantContextRetry(tenantId, async () => {
        const notes = await prisma.$queryRaw<any[]>`
          SELECT id, verification_id as "verificationId", author_id as "authorId",
                 author_name as "authorName", content, created_at as "createdAt"
          FROM verification_notes
          WHERE verification_id = ${verificationId}::uuid
          ORDER BY created_at DESC
        `;

        return notes.map(this.mapNoteRecord);
      });
    } catch (err) {
      this.logger.error(`Failed to list notes for verification ${verificationId}: ${(err as Error).message}`);
      throw new InternalServerErrorException(
        `Failed to list notes. The verification_notes table may not exist — the service may need to restart to run migrations. Details: ${(err as Error).message}`
      );
    }
  }

  private mapNoteRecord(row: any): VerificationNoteRecord {
    return {
      id: row.id,
      verificationId: row.verificationId,
      authorId: row.authorId,
      authorName: row.authorName,
      content: row.content,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
    };
  }

  private mapStepExecutionRecord(row: any): StepExecutionRecord {
    return {
      id: row.id,
      verificationId: row.verificationId,
      stepId: row.stepId,
      stepIndex: row.stepIndex,
      providerCode: row.providerCode,
      checkType: row.checkType,
      status: row.status,
      response: row.response || {},
      ruleEvaluation: row.ruleEvaluation,
      decision: row.decision,
      decisionReason: row.decisionReason,
      latencyMs: row.latencyMs,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      completedAt: row.completedAt?.toISOString?.() || row.completedAt,
    };
  }

  private hashSubject(subject: any): string {
    // Create a hash of normalized subject data for deduplication
    const normalized = {
      type: subject.type,
      firstName: subject.firstName?.toLowerCase().trim(),
      lastName: subject.lastName?.toLowerCase().trim(),
      ssn: subject.ssn?.replace(/\D/g, ''),
      dateOfBirth: subject.dateOfBirth,
    };

    return crypto
      .createHash('sha256')
      .update(JSON.stringify(normalized))
      .digest('hex');
  }

  private mapVerificationRecord(row: any): VerificationRecord {
    return {
      id: row.id,
      externalId: row.externalId,
      workflowId: row.workflowId,
      status: row.status,
      subjectType: row.subjectType,
      finalDecision: row.finalDecision,
      decisionReasons: row.decisionReasons || [],
      riskScore: row.riskScore ? parseFloat(row.riskScore) : undefined,
      metadata: row.metadata || {},
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      startedAt: row.startedAt?.toISOString?.() || row.startedAt,
      completedAt: row.completedAt?.toISOString?.() || row.completedAt,
      originalDecision: row.originalDecision || undefined,
      overriddenBy: row.overriddenBy || undefined,
      overriddenAt: row.overriddenAt?.toISOString?.() || row.overriddenAt || undefined,
      overrideReason: row.overrideReason || undefined,
    };
  }

  private mapCheckRecord(row: any): VerificationCheckRecord {
    return {
      id: row.id,
      verificationId: row.verificationId,
      stepId: row.stepId,
      providerCode: row.providerCode,
      checkType: row.checkType,
      status: row.status,
      resultCode: row.resultCode,
      resultMessage: row.resultMessage,
      resultData: row.resultData || {},
      latencyMs: row.latencyMs,
      createdAt: row.createdAt?.toISOString?.() || row.createdAt,
      completedAt: row.completedAt?.toISOString?.() || row.completedAt,
    };
  }
}
