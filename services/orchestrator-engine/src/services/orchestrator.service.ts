import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import { ProviderExecutorService } from './provider-executor.service';
import { VerificationService, CreateVerificationDto, VerificationRecord, VerificationCheckRecord } from './verification.service';
import { WebhookDeliveryService } from './webhook-delivery.service';
import axios from 'axios';

// V1 Workflow Types
export interface WorkflowStep {
  id: string;
  name: string;
  providerCode: string;
  checkType: string;
  required: boolean;
  timeout: number;
  config?: Record<string, unknown>;
}

export interface WorkflowDefinition {
  steps: WorkflowStep[];
  settings?: {
    executeParallel?: boolean;
    stopOnFirstFailure?: boolean;
    timeoutSeconds?: number;
  };
}

/**
 * V2 Workflow Types — step-level rule evaluation.
 *
 * A `StepRule` defines a set of conditions that, when matched against a step's
 * provider response, produce a decision (continue / deny / review). Rules are
 * evaluated in descending `priority` order; the first match wins.
 */
export interface StepRule {
  id: string;
  name: string;
  priority: number;
  conditions: ConditionGroup;
  action: {
    decision: 'continue' | 'deny' | 'review';
    reason: string;
    riskScoreModifier?: number;
    createCase?: boolean;
    casePriority?: string;
  };
}

/** Recursive AND/OR group of rule conditions. Supports arbitrary nesting. */
export interface ConditionGroup {
  logic: 'AND' | 'OR';
  conditions: (RuleCondition | ConditionGroup)[];
}

export interface RuleCondition {
  field: string;
  operator: string;
  value: unknown;
}

/** V2 step — extends the V1 step with per-step rules and a connector type. */
export interface WorkflowStepV2 extends WorkflowStep {
  rules: StepRule[];
  connector?: 'AND' | 'OR' | 'THEN';
}

/** Top-level V2 workflow definition stored as JSONB in the `workflows` table. */
export interface WorkflowDefinitionV2 {
  version: 2;
  steps: WorkflowStepV2[];
  finalRules?: StepRule[];
  settings?: {
    timeoutSeconds?: number;
    defaultDecision?: 'approved' | 'denied' | 'review';
  };
}

/** Transient result for a single step during V2 execution (before DB persistence). */
export interface StepExecutionResult {
  stepId: string;
  stepIndex: number;
  providerCode: string;
  checkType: string;
  status: 'completed' | 'failed' | 'skipped';
  data: Record<string, unknown>;
  ruleEvaluation?: {
    evaluated: boolean;
    matchedRule?: { id: string; name: string; priority: number };
    decision: 'continue' | 'deny' | 'review';
    reason: string;
    riskScoreModifier?: number;
    conditionResults?: Array<{
      field: string;
      operator: string;
      expectedValue: unknown;
      actualValue: unknown;
      matched: boolean;
    }>;
  };
  latencyMs: number;
}

/** Final aggregated result returned by both V1 `execute()` and V2 `executeV2()`. */
export interface ExecutionResult {
  verification: VerificationRecord;
  checks: VerificationCheckRecord[];
  decision?: {
    decision: string;
    reasons: string[];
    riskScore: number;
    riskLevel: string;
  };
}

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);
  private readonly decisionEngineUrl: string;

  constructor(
    private readonly providerExecutor: ProviderExecutorService,
    private readonly verificationService: VerificationService,
    private readonly webhookDelivery: WebhookDeliveryService
  ) {
    this.decisionEngineUrl = process.env.DECISION_ENGINE_URL || 'http://localhost:3004';
  }

  /**
   * Execute a verification workflow
   */
  async execute(
    dto: CreateVerificationDto,
    tenantId: string
  ): Promise<ExecutionResult> {
    const startTime = Date.now();

    // Get workflow definition
    const workflow = await this.getWorkflowDefinition(dto.workflowId, tenantId);
    if (!workflow) {
      throw new BadRequestException(`Workflow ${dto.workflowId} not found`);
    }

    this.logger.log({
      message: 'Starting workflow execution',
      workflowId: dto.workflowId,
      steps: workflow.steps.length,
    });

    // Create verification record
    const verification = await this.verificationService.create(dto, tenantId);

    // Update status to in_progress
    await this.verificationService.updateStatus(verification.id, tenantId, 'in_progress');

    // Execute workflow steps
    const checkResults: Record<string, VerificationCheckRecord> = {};
    let hasFailure = false;

    try {
      if (workflow.settings?.executeParallel) {
        // Execute all steps in parallel
        const results = await Promise.all(
          workflow.steps.map(step => this.executeStep(step, verification, dto.subject, tenantId))
        );
        results.forEach(result => {
          checkResults[result.stepId] = result;
          if (result.status === 'failed' && workflow.steps.find(s => s.id === result.stepId)?.required) {
            hasFailure = true;
          }
        });
      } else {
        // Execute steps sequentially
        for (const step of workflow.steps) {
          const result = await this.executeStep(step, verification, dto.subject, tenantId);
          checkResults[result.stepId] = result;

          if (result.status === 'failed' && step.required) {
            hasFailure = true;
            if (workflow.settings?.stopOnFirstFailure) {
              this.logger.warn(`Stopping workflow due to required step failure: ${step.id}`);
              break;
            }
          }
        }
      }

      // Build context for decision engine
      const decisionContext = this.buildDecisionContext(verification, checkResults, dto.subject, dto.metadata);

      // Call decision engine
      const decision = await this.callDecisionEngine(decisionContext, tenantId);

      // Update verification with decision
      const finalStatus = hasFailure ? 'failed' : 'completed';
      const updatedVerification = await this.verificationService.updateStatus(
        verification.id,
        tenantId,
        decision.decision === 'review' ? 'review_required' : finalStatus,
        {
          finalDecision: decision.decision,
          decisionReasons: decision.reasons,
          riskScore: decision.riskScore,
        }
      );

      const latencyMs = Date.now() - startTime;

      this.logger.log({
        message: 'Workflow execution completed',
        verificationId: verification.id,
        decision: decision.decision,
        riskScore: decision.riskScore,
        latencyMs,
      });

      // Emit webhook event (non-blocking)
      const webhookEventType = this.mapDecisionToWebhookEvent(decision.decision);
      this.webhookDelivery.emitEvent(tenantId, webhookEventType, updatedVerification as any).catch(err => {
        this.logger.warn(`Failed to emit webhook event: ${(err as Error).message}`);
      });

      return {
        verification: updatedVerification,
        checks: Object.values(checkResults),
        decision,
      };

    } catch (error: any) {
      this.logger.error({
        message: 'Workflow execution failed',
        verificationId: verification.id,
        error: error.message,
      });

      await this.verificationService.updateStatus(verification.id, tenantId, 'failed');

      throw error;
    }
  }

  /**
   * Execute a single workflow step
   */
  private async executeStep(
    step: WorkflowStep,
    verification: VerificationRecord,
    subject: any,
    tenantId: string
  ): Promise<VerificationCheckRecord> {
    // Create check record
    const check = await this.verificationService.createCheck(
      verification.id,
      step.id,
      step.providerCode,
      step.checkType,
      tenantId
    );

    // Update check status to running
    await this.verificationService.updateCheck(check.id, tenantId, { status: 'running' });

    try {
      // Build input from subject data
      const input = this.buildProviderInput(step, subject);

      // Look up tenant's BYOK configuration for this provider
      const byokConfig = await this.getTenantProviderConfig(tenantId, step.providerCode);

      // Execute provider check
      const result = await this.providerExecutor.executeCheck({
        tenantId,
        providerCode: step.providerCode,
        checkType: step.checkType,
        input,
        timeout: step.timeout,
        // Pass BYOK info to use tenant's credentials when configured
        isByok: byokConfig?.isByok || false,
        providerConfigId: byokConfig?.providerConfigId,
      });

      // Update check with results
      return this.verificationService.updateCheck(check.id, tenantId, {
        status: result.status === 'success' ? 'completed' : 'failed',
        resultCode: result.resultCode,
        resultMessage: result.resultMessage,
        resultData: result.data,
        latencyMs: result.latencyMs,
      });

    } catch (error: any) {
      return this.verificationService.updateCheck(check.id, tenantId, {
        status: 'failed',
        resultCode: 'EXECUTION_ERROR',
        resultMessage: error.message,
        resultData: {},
      });
    }
  }

  /**
   * Build provider input from subject data
   */
  private buildProviderInput(step: WorkflowStep, subject: any): Record<string, unknown> {
    // Map common subject fields to provider-specific input
    return {
      firstName: subject.firstName,
      lastName: subject.lastName,
      middleName: subject.middleName,
      dateOfBirth: subject.dateOfBirth,
      ssn: subject.ssn,
      email: subject.email,
      phone: subject.phone,
      address: subject.address,
      businessName: subject.businessName,
      ein: subject.ein,
      // For Wathiq/CR lookups, map crNumber from subject
      id: subject.crNumber || subject.id,
      crNumber: subject.crNumber,
      ...step.config, // Include any step-specific config
    };
  }

  /**
   * Look up tenant's BYOK provider configuration
   */
  private async getTenantProviderConfig(
    tenantId: string,
    providerCode: string
  ): Promise<{ isByok: boolean; providerConfigId?: string } | null> {
    try {
      const schemaName = `tenant_${tenantId.replace(/-/g, '_')}`;

      const configs = await prisma.$queryRawUnsafe<any[]>(`
        SELECT id, is_byok as "isByok", status
        FROM "${schemaName}".provider_configs
        WHERE provider_code = $1 AND status = 'active'
        LIMIT 1
      `, providerCode);

      if (configs.length > 0 && configs[0].isByok) {
        return {
          isByok: true,
          providerConfigId: configs[0].id,
        };
      }

      return { isByok: false };
    } catch (error) {
      this.logger.debug({
        message: 'No BYOK config found for provider',
        tenantId,
        providerCode,
      });
      return { isByok: false };
    }
  }

  /**
   * Build context for decision engine
   */
  private buildDecisionContext(
    verification: VerificationRecord,
    checks: Record<string, VerificationCheckRecord>,
    subject: any,
    metadata?: Record<string, unknown>
  ): any {
    // Transform checks into decision engine format
    const formattedChecks: Record<string, any> = {};

    for (const [stepId, check] of Object.entries(checks)) {
      formattedChecks[stepId] = {
        providerCode: check.providerCode,
        checkType: check.checkType,
        status: check.status,
        data: check.resultData,
      };
    }

    return {
      verificationId: verification.id,
      workflowId: verification.workflowId,
      subject,
      checks: formattedChecks,
      metadata: metadata || {},
    };
  }

  /**
   * Call the Decision Engine to evaluate rules
   */
  private async callDecisionEngine(context: any, tenantId: string): Promise<any> {
    try {
      // For development, we can call the decision engine directly
      // In production with service mesh, this would be internal
      const response = await axios.post(
        `${this.decisionEngineUrl}/api/v1/decisions/evaluate`,
        context,
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 5000,
        }
      );

      return response.data;

    } catch (error: any) {
      this.logger.error({
        message: 'Decision engine call failed',
        error: error.message,
      });

      // Return default review decision if decision engine fails
      return {
        decision: 'review',
        reasons: ['Decision engine unavailable - defaulting to manual review'],
        riskScore: 50,
        riskLevel: 'medium',
      };
    }
  }

  /**
   * Get workflow definition by ID
   */
  private async getWorkflowDefinition(workflowId: string, tenantId: string): Promise<WorkflowDefinition | null> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT definition FROM workflows
        WHERE id = ${workflowId}::uuid AND status = 'active' AND deleted_at IS NULL
      `;

      if (!workflows.length) {
        return null;
      }

      const definition = workflows[0].definition;
      return typeof definition === 'string' ? JSON.parse(definition) : definition;
    });
  }

  /**
   * Get the default workflow for a tenant
   */
  async getDefaultWorkflowId(tenantId: string): Promise<string | null> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT id FROM workflows
        WHERE is_default = true AND status = 'active' AND deleted_at IS NULL
        LIMIT 1
      `;

      return workflows.length ? workflows[0].id : null;
    });
  }

  // ============================================================================
  // V2 WORKFLOW EXECUTION - STEP-LEVEL RULES
  // ============================================================================

  /**
   * Execute a V2 workflow with step-level rule evaluation.
   *
   * Steps run sequentially. After each provider call the step's rules are
   * evaluated in priority order. On a **deny** the workflow short-circuits
   * immediately; on **review** execution continues but the final decision
   * is escalated. If no rules trigger deny/review the workflow's
   * `settings.defaultDecision` is applied.
   *
   * Side effects: creates a `verification` row, one `step_execution` row per
   * step, and updates the verification with the final decision.
   */
  async executeV2(
    dto: CreateVerificationDto,
    tenantId: string
  ): Promise<ExecutionResult> {
    const startTime = Date.now();

    // Get V2 workflow definition
    const workflow = await this.getWorkflowDefinitionV2(dto.workflowId, tenantId);
    if (!workflow) {
      throw new BadRequestException(`Workflow ${dto.workflowId} not found`);
    }

    this.logger.log({
      message: 'Starting V2 workflow execution',
      workflowId: dto.workflowId,
      steps: workflow.steps.length,
      version: 2,
    });

    // Create verification record
    const verification = await this.verificationService.create(dto, tenantId);
    await this.verificationService.updateStatus(verification.id, tenantId, 'in_progress');

    const stepResults: StepExecutionResult[] = [];
    const checkResults: Record<string, VerificationCheckRecord> = {};
    let accumulatedRiskScore = 0;
    let finalDecision: 'approved' | 'denied' | 'review' = 'approved';
    let finalReason = 'All verification checks passed';

    try {
      // Execute steps sequentially with step-level rule evaluation
      for (let i = 0; i < workflow.steps.length; i++) {
        const step = workflow.steps[i];

        // 1. Execute the provider check
        const checkResult = await this.executeStep(step, verification, dto.subject, tenantId);
        checkResults[step.id] = checkResult;

        // 2. Build context for step-level rule evaluation
        const stepContext = this.buildStepContext(step, checkResult, stepResults, dto.subject);

        // 3. Evaluate step rules immediately
        const ruleResult = this.evaluateStepRules(step.rules || [], stepContext);

        // 4. Record step execution result
        const stepExecResult: StepExecutionResult = {
          stepId: step.id,
          stepIndex: i,
          providerCode: step.providerCode,
          checkType: step.checkType,
          status: checkResult.status === 'completed' ? 'completed' : 'failed',
          data: checkResult.resultData,
          ruleEvaluation: ruleResult,
          latencyMs: checkResult.latencyMs || 0,
        };
        stepResults.push(stepExecResult);

        // 5. PERSIST step execution to database
        await this.persistStepExecution(
          tenantId,
          verification.id,
          stepExecResult
        );

        // Apply risk score modifier
        if (ruleResult.riskScoreModifier) {
          accumulatedRiskScore += ruleResult.riskScoreModifier;
        }

        // 5. Handle step decision
        if (ruleResult.decision === 'deny') {
          // Short-circuit: Stop workflow immediately on DENY
          finalDecision = 'denied';
          finalReason = ruleResult.reason;
          this.logger.log({
            message: 'Workflow short-circuited on DENY',
            stepId: step.id,
            stepIndex: i,
            reason: ruleResult.reason,
          });
          break;
        } else if (ruleResult.decision === 'review') {
          // Mark for review but continue if there are more steps
          finalDecision = 'review';
          finalReason = ruleResult.reason;
          // Don't break - allow remaining steps to execute
        }

        // 6. Check connector logic for next step
        if (step.connector === 'OR' && ruleResult.decision === 'continue') {
          // OR connector with success - can skip remaining parallel steps in group
          // For now, treat OR as sequential with early success possible
        }
      }

      // If all steps passed and no review/deny, apply final rules or use default decision
      if (finalDecision === 'approved' && workflow.finalRules && workflow.finalRules.length > 0) {
        const finalContext = this.buildFinalContext(stepResults, dto.subject);
        const finalRuleResult = this.evaluateStepRules(workflow.finalRules, finalContext);
        if (finalRuleResult.matchedRule) {
          finalDecision = finalRuleResult.decision as 'approved' | 'denied' | 'review';
          finalReason = finalRuleResult.reason;
        }
      }

      // Apply the workflow's defaultDecision setting when all steps passed
      // Only apply if no deny/review was triggered during step/final rules
      if (finalDecision === 'approved' && workflow.settings?.defaultDecision && workflow.settings.defaultDecision !== 'approved') {
        finalDecision = workflow.settings.defaultDecision;
        finalReason = `Default decision: ${workflow.settings.defaultDecision}`;
      }

      // Clamp risk score to 0-100
      const clampedRiskScore = Math.max(0, Math.min(100, accumulatedRiskScore));
      const riskLevel = this.calculateRiskLevel(clampedRiskScore);

      // Update verification with final decision
      const finalStatus = finalDecision === 'review' ? 'review_required' : 'completed';
      const updatedVerification = await this.verificationService.updateStatus(
        verification.id,
        tenantId,
        finalStatus,
        {
          finalDecision,
          decisionReasons: [finalReason],
          riskScore: clampedRiskScore,
        }
      );

      const latencyMs = Date.now() - startTime;

      this.logger.log({
        message: 'V2 Workflow execution completed',
        verificationId: verification.id,
        decision: finalDecision,
        riskScore: clampedRiskScore,
        stepsExecuted: stepResults.length,
        latencyMs,
      });

      // Emit webhook event (non-blocking)
      const webhookEventType = this.mapDecisionToWebhookEvent(finalDecision);
      this.webhookDelivery.emitEvent(tenantId, webhookEventType, updatedVerification as any).catch(err => {
        this.logger.warn(`Failed to emit webhook event: ${(err as Error).message}`);
      });

      return {
        verification: updatedVerification,
        checks: Object.values(checkResults),
        decision: {
          decision: finalDecision,
          reasons: [finalReason],
          riskScore: clampedRiskScore,
          riskLevel,
        },
      };

    } catch (error: any) {
      this.logger.error({
        message: 'V2 Workflow execution failed',
        verificationId: verification.id,
        error: error.message,
      });

      await this.verificationService.updateStatus(verification.id, tenantId, 'failed');
      throw error;
    }
  }

  /**
   * Persist step execution to the step_executions table
   * This is critical for audit trails and step-level result retrieval
   */
  private async persistStepExecution(
    tenantId: string,
    verificationId: string,
    stepResult: StepExecutionResult
  ): Promise<void> {
    try {
      await withTenantContext(tenantId, async () => {
        await prisma.$executeRaw`
          INSERT INTO step_executions (
            id,
            verification_id,
            step_id,
            step_index,
            provider_code,
            check_type,
            status,
            provider_result,
            rule_evaluation,
            decision,
            decision_reason,
            latency_ms,
            created_at,
            completed_at
          ) VALUES (
            uuid_generate_v4(),
            ${verificationId}::uuid,
            ${stepResult.stepId},
            ${stepResult.stepIndex},
            ${stepResult.providerCode},
            ${stepResult.checkType},
            ${stepResult.status},
            ${JSON.stringify(stepResult.data || {})}::jsonb,
            ${stepResult.ruleEvaluation ? JSON.stringify(stepResult.ruleEvaluation) : null}::jsonb,
            ${stepResult.ruleEvaluation?.decision || null},
            ${stepResult.ruleEvaluation?.reason || null},
            ${stepResult.latencyMs},
            NOW(),
            ${stepResult.status === 'completed' || stepResult.status === 'failed' ? new Date() : null}
          )
        `;
      });

      this.logger.debug({
        message: 'Step execution persisted',
        verificationId,
        stepId: stepResult.stepId,
        status: stepResult.status,
      });
    } catch (error: any) {
      // Log but don't fail the workflow - step execution tracking is secondary
      this.logger.warn({
        message: 'Failed to persist step execution',
        verificationId,
        stepId: stepResult.stepId,
        error: error.message,
      });
    }
  }

  /**
   * Build context for step-level rule evaluation
   */
  private buildStepContext(
    step: WorkflowStepV2,
    checkResult: VerificationCheckRecord,
    previousSteps: StepExecutionResult[],
    subject: any
  ): Record<string, unknown> {
    // Build context with step data accessible
    const steps: Record<string, unknown> = {};
    for (const prev of previousSteps) {
      steps[prev.stepId] = {
        status: prev.status,
        data: prev.data,
        decision: prev.ruleEvaluation?.decision,
      };
    }

    return {
      // Current step data - accessible as "step.data.fieldName"
      step: {
        id: step.id,
        providerCode: step.providerCode,
        checkType: step.checkType,
        status: checkResult.status,
        data: checkResult.resultData,
      },
      // Previous steps - accessible as "steps.stepId.data.fieldName"
      steps,
      // Subject data - accessible as "subject.firstName"
      subject,
    };
  }

  /**
   * Build context for final rules
   */
  private buildFinalContext(
    stepResults: StepExecutionResult[],
    subject: any
  ): Record<string, unknown> {
    const steps: Record<string, unknown> = {};
    for (const result of stepResults) {
      steps[result.stepId] = {
        status: result.status,
        data: result.data,
        decision: result.ruleEvaluation?.decision,
      };
    }

    return { steps, subject };
  }

  /**
   * Evaluate an ordered list of step rules against a context object.
   *
   * Rules are sorted by descending `priority`. The first rule whose condition
   * group evaluates to `true` wins. If no rule matches, the default result is
   * `{ decision: 'continue' }`. Condition-level detail (actual vs. expected)
   * is included for transparency in test results and the dashboard UI.
   */
  private evaluateStepRules(
    rules: StepRule[],
    context: Record<string, unknown>
  ): {
    evaluated: boolean;
    matchedRule?: { id: string; name: string; priority: number };
    decision: 'continue' | 'deny' | 'review';
    reason: string;
    riskScoreModifier?: number;
    conditionResults?: Array<{
      field: string;
      operator: string;
      expectedValue: unknown;
      actualValue: unknown;
      matched: boolean;
    }>;
  } {
    if (!rules || rules.length === 0) {
      return {
        evaluated: false,
        decision: 'continue',
        reason: 'No step rules configured',
      };
    }

    // Sort rules by priority (highest first)
    const sortedRules = [...rules].sort((a, b) => (b.priority || 0) - (a.priority || 0));

    for (const rule of sortedRules) {
      const matched = this.evaluateConditionGroup(rule.conditions, context);
      // Get detailed condition results for the matched rule
      const conditionResults = this.evaluateConditionsWithDetails(rule.conditions, context);

      if (matched) {
        return {
          evaluated: true,
          matchedRule: { id: rule.id, name: rule.name, priority: rule.priority || 0 },
          decision: rule.action.decision,
          reason: rule.action.reason,
          riskScoreModifier: rule.action.riskScoreModifier,
          conditionResults,
        };
      }
    }

    // No rules matched - continue by default
    // Get condition results from the first rule to show why it didn't match
    const firstRuleConditions = sortedRules[0]?.conditions;
    const conditionResults = firstRuleConditions
      ? this.evaluateConditionsWithDetails(firstRuleConditions, context)
      : undefined;

    return {
      evaluated: true,
      decision: 'continue',
      reason: 'No rules matched - continuing',
      conditionResults,
    };
  }

  /**
   * Evaluate a condition group (AND/OR logic)
   */
  private evaluateConditionGroup(
    group: ConditionGroup,
    context: Record<string, unknown>
  ): boolean {
    if (!group || !group.conditions || group.conditions.length === 0) {
      return false;
    }

    const isAnd = group.logic === 'AND';

    for (const condition of group.conditions) {
      const result = this.isConditionGroup(condition)
        ? this.evaluateConditionGroup(condition as ConditionGroup, context)
        : this.evaluateCondition(condition as RuleCondition, context);

      // Short-circuit evaluation
      if (isAnd && !result) return false;  // AND: fail fast on false
      if (!isAnd && result) return true;    // OR: succeed fast on true
    }

    return isAnd; // AND: all passed, OR: none passed
  }

  /**
   * Evaluate conditions and return detailed results for each condition
   * Used for debugging and frontend display of why rules matched/didn't match
   */
  private evaluateConditionsWithDetails(
    group: ConditionGroup,
    context: Record<string, unknown>
  ): Array<{
    field: string;
    operator: string;
    expectedValue: unknown;
    actualValue: unknown;
    matched: boolean;
  }> {
    const results: Array<{
      field: string;
      operator: string;
      expectedValue: unknown;
      actualValue: unknown;
      matched: boolean;
    }> = [];

    if (!group || !group.conditions) {
      return results;
    }

    for (const condition of group.conditions) {
      if (this.isConditionGroup(condition)) {
        // Recursively get details from nested groups
        const nestedResults = this.evaluateConditionsWithDetails(
          condition as ConditionGroup,
          context
        );
        results.push(...nestedResults);
      } else {
        // Single condition - get details
        const cond = condition as RuleCondition;
        const actualValue = this.getValueByPath(context, cond.field);
        const matched = this.evaluateCondition(cond, context);

        // Debug log to diagnose empty actualValue issue
        this.logger.debug({
          message: 'Condition evaluation detail',
          field: cond.field,
          actualValue,
          actualValueType: typeof actualValue,
          contextKeys: Object.keys(context),
          stepKeys: (context as any).step ? Object.keys((context as any).step) : [],
          stepDataKeys: (context as any).step?.data ? Object.keys((context as any).step.data) : [],
          stepDataSample: (context as any).step?.data ? JSON.stringify((context as any).step.data).substring(0, 300) : 'no data',
        });

        results.push({
          field: cond.field,
          operator: cond.operator,
          expectedValue: cond.value,
          actualValue,
          matched,
        });
      }
    }

    return results;
  }

  /**
   * Check if an item is a ConditionGroup (has 'logic' property)
   */
  private isConditionGroup(item: any): boolean {
    return item && typeof item === 'object' && 'logic' in item;
  }

  /**
   * Evaluate a single rule condition against a context object.
   *
   * Supported operators: equals, not_equals, greater_than, greater_than_or_equals,
   * less_than, less_than_or_equals, contains, not_contains, in_list, not_in_list,
   * is_true, is_false, is_null, is_not_null, regex.
   *
   * Numeric comparisons coerce both sides via `Number()`. String operators
   * (`contains` / `not_contains`) are case-insensitive.
   */
  private evaluateCondition(
    condition: RuleCondition,
    context: Record<string, unknown>
  ): boolean {
    const actualValue = this.getValueByPath(context, condition.field);
    const expectedValue = condition.value;
    const operator = condition.operator;

    // Debug logging for rule evaluation
    this.logger.debug(
      `Rule Eval: field="${condition.field}" op="${operator}" ` +
      `actual=${JSON.stringify(actualValue)} (${typeof actualValue}) ` +
      `expected=${JSON.stringify(expectedValue)} (${typeof expectedValue})`
    );

    let result: boolean;
    switch (operator) {
      case 'equals':
        result = this.looseEquals(actualValue, expectedValue);
        break;
      case 'not_equals':
        result = !this.looseEquals(actualValue, expectedValue);
        break;
      case 'greater_than':
        result = Number(actualValue) > Number(expectedValue);
        break;
      case 'greater_than_or_equals':
        result = Number(actualValue) >= Number(expectedValue);
        break;
      case 'less_than':
        result = Number(actualValue) < Number(expectedValue);
        break;
      case 'less_than_or_equals':
        result = Number(actualValue) <= Number(expectedValue);
        break;
      case 'contains':
        if (Array.isArray(actualValue)) {
          result = actualValue.includes(expectedValue);
        } else {
          // Case-insensitive string comparison (matches frontend behavior)
          result = String(actualValue).toLowerCase().includes(String(expectedValue).toLowerCase());
        }
        break;
      case 'not_contains':
        if (Array.isArray(actualValue)) {
          result = !actualValue.includes(expectedValue);
        } else {
          // Case-insensitive string comparison (matches frontend behavior)
          result = !String(actualValue).toLowerCase().includes(String(expectedValue).toLowerCase());
        }
        break;
      case 'in_list':
        result = Array.isArray(expectedValue) && expectedValue.includes(actualValue);
        break;
      case 'not_in_list':
        result = !Array.isArray(expectedValue) || !expectedValue.includes(actualValue);
        break;
      case 'is_true':
        result = actualValue === true || actualValue === 'true' || actualValue === 1;
        break;
      case 'is_false':
        result = actualValue === false || actualValue === 'false' || actualValue === 0;
        break;
      case 'is_null':
        result = actualValue === null || actualValue === undefined || actualValue === '';
        break;
      case 'is_not_null':
        result = actualValue !== null && actualValue !== undefined && actualValue !== '';
        break;
      case 'regex':
        try {
          result = new RegExp(String(expectedValue)).test(String(actualValue));
        } catch {
          result = false;
        }
        break;
      default:
        result = false;
    }

    this.logger.debug(`Rule Eval Result: ${result ? 'MATCH' : 'NO MATCH'}`);
    return result;
  }

  /**
   * Resolve a dot-notation field path against a context object.
   *
   * Supports dot notation (`status.name`), array brackets (`parties[0].name`),
   * and plain field names (`capital`). Uses five resolution strategies so that
   * the same rule paths work in both `executeTest` (flat context) and
   * `executeV2` (nested `step.data.*` context):
   *
   * 1. Known-prefix nested path (e.g. `step.data.crCapital`).
   * 2. Flat literal key in `step.data` (for dot-notation keys stored as-is).
   * 3. Direct path on root object.
   * 4. Nested under `step.data.` as a path.
   * 5. Flat literal key with `step.data.` prefix.
   */
  private getValueByPath(obj: any, path: string): unknown {
    const knownPrefixes = ['step.', 'steps.', 'subject.'];

    // Helper to resolve a path
    const resolvePath = (targetPath: string): unknown => {
      // Handle array bracket notation: "items[0].name" -> "items.0.name"
      const normalizedPath = targetPath.replace(/\[(\d+)\]/g, '.$1');
      const parts = normalizedPath.split('.');
      let current = obj;
      for (const part of parts) {
        if (current === null || current === undefined) {
          return undefined;
        }
        current = current[part];
      }
      return current;
    };

    // Strategy 1: If path starts with known prefix, try resolving it as nested path
    if (knownPrefixes.some(prefix => path.startsWith(prefix))) {
      const value = resolvePath(path);
      if (value !== undefined) {
        this.logger.debug({ message: 'getValueByPath - known prefix (nested)', path, found: true, value: String(value).substring(0, 50) });
        return value;
      }

      // Strategy 2: Try as literal key in step.data (for flat dot-notation keys)
      // e.g., stepData["step.data.phone_type"] = "mobile"
      const stepData = obj?.step?.data;
      if (stepData && path in stepData) {
        const flatValue = stepData[path];
        this.logger.debug({ message: 'getValueByPath - flat key in step.data', path, found: true, value: String(flatValue).substring(0, 50) });
        return flatValue;
      }
    }

    // Strategy 3: Try direct path first (for executeTest flat context)
    const directValue = resolvePath(path);
    if (directValue !== undefined) {
      this.logger.debug({ message: 'getValueByPath - direct path', path, found: true, value: String(directValue).substring(0, 50) });
      return directValue;
    }

    // Strategy 4: Try under step.data as nested path
    const nestedValue = resolvePath(`step.data.${path}`);
    if (nestedValue !== undefined) {
      this.logger.debug({ message: 'getValueByPath - step.data nested', path, fullPath: `step.data.${path}`, found: true, value: String(nestedValue).substring(0, 50) });
      return nestedValue;
    }

    // Strategy 5: Try as literal key with step.data prefix (flat dot-notation)
    const stepData = obj?.step?.data;
    if (stepData) {
      const fullKey = `step.data.${path}`;
      if (fullKey in stepData) {
        const flatValue = stepData[fullKey];
        this.logger.debug({ message: 'getValueByPath - flat key with prefix', path, fullKey, found: true, value: String(flatValue).substring(0, 50) });
        return flatValue;
      }
    }

    this.logger.debug({ message: 'getValueByPath - not found', path });
    return undefined;
  }

  /**
   * Loose equality comparison with type coercion
   * Handles string/number comparisons more robustly
   */
  private looseEquals(a: unknown, b: unknown): boolean {
    // Exact match
    if (a === b) return true;

    // Both null/undefined
    if ((a === null || a === undefined) && (b === null || b === undefined)) {
      return true;
    }

    // One is null/undefined, other is not
    if (a === null || a === undefined || b === null || b === undefined) {
      return false;
    }

    // Boolean handling
    if (typeof a === 'boolean' || typeof b === 'boolean') {
      const boolA = a === true || a === 'true' || a === 1;
      const boolB = b === true || b === 'true' || b === 1;
      return boolA === boolB;
    }

    // Number comparison - be more careful with type coercion
    // If either is a number, try to compare as numbers
    if (typeof a === 'number' && typeof b === 'string') {
      const numB = parseFloat(b);
      if (!isNaN(numB)) {
        return a === numB;
      }
    }

    if (typeof a === 'string' && typeof b === 'number') {
      const numA = parseFloat(a);
      if (!isNaN(numA)) {
        return numA === b;
      }
    }

    // Both are strings that look like numbers - compare as numbers
    if (typeof a === 'string' && typeof b === 'string') {
      const numA = parseFloat(a);
      const numB = parseFloat(b);
      if (!isNaN(numA) && !isNaN(numB) && a.trim() !== '' && b.trim() !== '') {
        return numA === numB;
      }
      // Otherwise compare as strings
      return a === b;
    }

    // Both are numbers
    if (typeof a === 'number' && typeof b === 'number') {
      return a === b;
    }

    // Fallback to string comparison
    return String(a) === String(b);
  }

  /**
   * Calculate risk level from score
   */
  private calculateRiskLevel(score: number): string {
    if (score >= 70) return 'critical';
    if (score >= 50) return 'high';
    if (score >= 30) return 'medium';
    return 'low';
  }

  /** Map a verification decision to the corresponding webhook event type. */
  private mapDecisionToWebhookEvent(decision: string): string {
    switch (decision) {
      case 'approved': return 'verification.approved';
      case 'denied': return 'verification.denied';
      case 'review': return 'verification.review_required';
      default: return 'verification.completed';
    }
  }

  /**
   * Get V2 workflow definition by ID
   */
  private async getWorkflowDefinitionV2(workflowId: string, tenantId: string): Promise<WorkflowDefinitionV2 | null> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT definition FROM workflows
        WHERE id = ${workflowId}::uuid AND status = 'active' AND deleted_at IS NULL
      `;

      if (!workflows.length) {
        return null;
      }

      const definition = workflows[0].definition;
      const parsed = typeof definition === 'string' ? JSON.parse(definition) : definition;

      // Check if this is a V2 workflow
      if (parsed.version === 2) {
        return parsed as WorkflowDefinitionV2;
      }

      // Convert V1 to V2 format for backward compatibility
      return {
        version: 2,
        steps: (parsed.steps || []).map((step: any) => ({
          ...step,
          rules: [], // V1 workflows have no step-level rules
        })),
        settings: {
          timeoutSeconds: parsed.settings?.timeoutSeconds || 300,
          defaultDecision: parsed.settings?.defaultDecision || 'approved',
        },
      };
    });
  }

  /**
   * Get workflow by endpoint slug
   */
  async getWorkflowBySlug(slug: string, tenantId: string): Promise<{ id: string; definition: WorkflowDefinitionV2 } | null> {
    return withTenantContext(tenantId, async () => {
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT id, definition FROM workflows
        WHERE endpoint_slug = ${slug} AND status = 'active' AND deleted_at IS NULL
        LIMIT 1
      `;

      if (!workflows.length) {
        return null;
      }

      const definition = workflows[0].definition;
      const parsed = typeof definition === 'string' ? JSON.parse(definition) : definition;

      return {
        id: workflows[0].id,
        definition: parsed.version === 2 ? parsed : {
          version: 2,
          steps: (parsed.steps || []).map((step: any) => ({ ...step, rules: [] })),
          settings: { timeoutSeconds: 300, defaultDecision: 'approved' },
        },
      };
    });
  }

  // ============================================================================
  // WORKFLOW TESTING - For dashboard testing with real API calls
  // ============================================================================

  /**
   * Execute a workflow in **test mode** (called from the dashboard "Test" button).
   *
   * Key differences from production `executeV2()`:
   * - Includes **draft** workflows (not just active).
   * - Does **not** create verification or step_execution DB records.
   * - Returns per-rule condition details (actual vs. expected) for the UI.
   * - Provider errors immediately short-circuit to a `denied` decision.
   */
  async executeTest(
    workflowId: string,
    input: Record<string, unknown>,
    tenantId: string
  ): Promise<{
    id: string;
    status: 'completed' | 'failed' | 'partial';
    decision: string;
    riskScore: number;
    steps: Array<{
      stepId: string;
      stepName: string;
      provider: string;
      checkType: string;
      status: 'success' | 'error' | 'skipped';
      duration: number;
      response: Record<string, unknown>;
      error?: string;
      rulesEvaluated: Array<{
        ruleName: string;
        matched: boolean;
        decision?: string;
        reason?: string;
      }>;
    }>;
  }> {
    const startTime = Date.now();

    // Get workflow (including draft status)
    const workflow = await this.getWorkflowDefinitionForTest(workflowId, tenantId);
    if (!workflow) {
      throw new BadRequestException(`Workflow ${workflowId} not found`);
    }

    this.logger.log({
      message: 'Starting workflow test execution',
      workflowId,
      steps: workflow.steps.length,
      testMode: true,
    });

    const stepResults: Array<{
      stepId: string;
      stepName: string;
      provider: string;
      checkType: string;
      status: 'success' | 'error' | 'skipped';
      duration: number;
      response: Record<string, unknown>;
      error?: string;
      rulesEvaluated: Array<{
        ruleName: string;
        matched: boolean;
        decision?: string;
        reason?: string;
      }>;
    }> = [];

    let finalDecision: 'approved' | 'denied' | 'review' = 'approved';
    let accumulatedRiskScore = 0;
    let workflowStatus: 'completed' | 'failed' | 'partial' = 'completed';

    // Execute steps sequentially
    for (let i = 0; i < workflow.steps.length; i++) {
      const step = workflow.steps[i];
      const stepStartTime = Date.now();

      try {
        // Build input for provider - ensure id is mapped from crNumber for Wathiq-style providers
        const providerInput = {
          ...input,
          // Map crNumber to id for path placeholder substitution
          id: input.crNumber || input.id,
        };

        // Look up tenant's BYOK configuration for this provider
        const byokConfig = await this.getTenantProviderConfig(tenantId, step.providerCode);

        // Execute provider check
        const result = await this.providerExecutor.executeCheck({
          tenantId,
          providerCode: step.providerCode,
          checkType: step.checkType,
          input: providerInput,
          timeout: step.timeout || 60,
          isByok: byokConfig?.isByok || false,
          providerConfigId: byokConfig?.providerConfigId,
        });

        const stepDuration = Date.now() - stepStartTime;
        const stepData = result.data || {};

        // Check if provider returned an error
        const isProviderError = result.status === 'error' ||
                               result.resultCode?.includes('ERROR') ||
                               result.resultCode?.includes('NOT_FOUND') ||
                               result.resultCode === 'PROVIDER_FAILURE' ||
                               result.resultCode === 'REQUEST_FAILED';

        if (isProviderError) {
          // Provider returned an error - mark step as failed and deny workflow
          this.logger.warn({
            message: 'Provider returned error during test execution',
            stepId: step.id,
            providerCode: step.providerCode,
            resultCode: result.resultCode,
            resultMessage: result.resultMessage,
          });

          stepResults.push({
            stepId: step.id,
            stepName: step.name || `Step ${i + 1}`,
            provider: step.providerCode,
            checkType: step.checkType,
            status: 'error',
            duration: stepDuration,
            response: stepData,
            error: result.resultMessage || result.resultCode || 'Provider error',
            rulesEvaluated: [],
          });

          // Provider errors should deny the workflow
          workflowStatus = 'failed';
          finalDecision = 'denied';
          break;
        }

        // Evaluate rules for this step
        const rulesEvaluated: Array<{
          ruleName: string;
          matched: boolean;
          decision?: string;
          reason?: string;
          conditionResults?: Array<{
            field: string;
            operator: string;
            expectedValue: unknown;
            actualValue: unknown;
            matched: boolean;
          }>;
        }> = [];

        if (step.rules && step.rules.length > 0) {
          // Build context for rule evaluation
          // IMPORTANT: Structure must match executeV2's buildStepContext for consistent rule evaluation
          // Data is nested under step.data, so rules use paths like "step.data.crCapital"
          const stepContext = {
            step: {
              id: step.id,
              status: result.status === 'success' ? 'completed' : 'failed',
              latencyMs: result.latencyMs,
              resultCode: result.resultCode,
              data: stepData, // Nested under step.data to match production execution
            },
          };

          // Debug logging to understand rule evaluation
          this.logger.debug({
            message: 'Evaluating step rules in executeTest',
            stepId: step.id,
            rulesCount: step.rules.length,
            ruleNames: step.rules.map(r => r.name),
            stepDataKeys: Object.keys(stepData),
          });

          // Evaluate each rule with detailed condition results
          for (const rule of step.rules) {
            // Get detailed condition results for debugging and frontend display
            const conditionResults = this.evaluateConditionsWithDetails(rule.conditions, stepContext);
            const matched = this.evaluateConditionGroup(rule.conditions, stepContext);

            this.logger.debug({
              message: 'Rule evaluation result',
              ruleName: rule.name,
              matched,
              conditionResults,
            });

            rulesEvaluated.push({
              ruleName: rule.name,
              matched,
              decision: matched ? rule.action.decision : undefined,
              reason: matched ? rule.action.reason : undefined,
              conditionResults, // Include for frontend to show actual vs expected
            });

            if (matched) {
              if (rule.action.decision === 'deny') {
                finalDecision = 'denied';
              } else if (rule.action.decision === 'review' && finalDecision !== 'denied') {
                finalDecision = 'review';
              }
              // 'continue' means step passed - don't change finalDecision
              // The workflow's defaultDecision setting will determine final outcome
              if (rule.action.riskScoreModifier) {
                accumulatedRiskScore += rule.action.riskScoreModifier;
              }
            }
          }
        }

        stepResults.push({
          stepId: step.id,
          stepName: step.name || `Step ${i + 1}`,
          provider: step.providerCode,
          checkType: step.checkType,
          status: result.status === 'success' ? 'success' : 'error',
          duration: stepDuration,
          response: stepData,
          rulesEvaluated,
          // Debug info to help diagnose actualValue issues
          _debug: {
            stepDataKeys: Object.keys(stepData || {}),
            sampleValues: Object.fromEntries(
              Object.entries(stepData || {}).slice(0, 10).map(([k, v]) => [k, typeof v === 'object' ? `[${Array.isArray(v) ? 'array' : 'object'}]` : v])
            ),
          },
        } as any);

        // Short-circuit on deny
        if (finalDecision === 'denied') {
          break;
        }

      } catch (error: any) {
        const stepDuration = Date.now() - stepStartTime;
        workflowStatus = 'partial';

        stepResults.push({
          stepId: step.id,
          stepName: step.name || `Step ${i + 1}`,
          provider: step.providerCode,
          checkType: step.checkType,
          status: 'error',
          duration: stepDuration,
          response: {},
          error: error.message,
          rulesEvaluated: [],
        });

        // If step is required, stop execution
        if (step.required) {
          workflowStatus = 'failed';
          finalDecision = 'denied';
          break;
        }
      }
    }

    // Apply the workflow's defaultDecision setting when all steps passed
    // This is the user-configured final outcome: "Default decision if all steps pass"
    // Only apply if no deny/review was triggered during execution
    if (finalDecision === 'approved' && workflow.settings?.defaultDecision) {
      finalDecision = workflow.settings.defaultDecision;
    }

    const totalDuration = Date.now() - startTime;

    this.logger.log({
      message: 'Workflow test execution completed',
      workflowId,
      decision: finalDecision,
      stepsExecuted: stepResults.length,
      latencyMs: totalDuration,
    });

    return {
      id: `test_${Date.now()}`,
      status: workflowStatus,
      decision: finalDecision,
      riskScore: Math.max(0, Math.min(100, accumulatedRiskScore)),
      steps: stepResults,
    };
  }

  /**
   * Get workflow definition for testing (includes draft status)
   */
  private async getWorkflowDefinitionForTest(workflowId: string, tenantId: string): Promise<WorkflowDefinitionV2 | null> {
    return withTenantContext(tenantId, async () => {
      // For testing, include both active AND draft workflows
      const workflows = await prisma.$queryRaw<any[]>`
        SELECT definition FROM workflows
        WHERE id = ${workflowId}::uuid AND status IN ('active', 'draft') AND deleted_at IS NULL
      `;

      if (!workflows.length) {
        return null;
      }

      const definition = workflows[0].definition;
      const parsed = typeof definition === 'string' ? JSON.parse(definition) : definition;

      if (parsed.version === 2) {
        return parsed as WorkflowDefinitionV2;
      }

      // Convert V1 to V2
      return {
        version: 2,
        steps: (parsed.steps || []).map((step: any) => ({
          ...step,
          rules: [],
        })),
        settings: {
          timeoutSeconds: parsed.settings?.timeoutSeconds || 300,
          defaultDecision: parsed.settings?.defaultDecision || 'approved',
        },
      };
    });
  }
}
