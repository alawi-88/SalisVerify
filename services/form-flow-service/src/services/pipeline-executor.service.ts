import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

// ============================================================================
// Types
// ============================================================================

export type ConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'greater_than_or_equals'
  | 'less_than'
  | 'less_than_or_equals'
  | 'contains'
  | 'not_contains'
  | 'exists'
  | 'not_exists'
  | 'is_error'
  | 'is_success'
  | 'in'
  | 'not_in';

/**
 * Three-valued logic result for condition evaluation (Kleene logic).
 * - true: condition definitively met
 * - false: condition definitively not met
 * - 'unknown': condition cannot be evaluated (field missing/null)
 */
export type TriState = true | false | 'unknown';

export interface RuleCondition {
  field: string;
  operator: ConditionOperator;
  value?: unknown;
}

export interface Enrichment {
  id: string;
  name: string;
  provider: string;
  checkType: string;
  workflowId?: string; // Hybrid: can reference workflow instead of provider
  inputMapping: Record<string, string>; // provider input field -> context path
  outputKey: string;
  parallel?: boolean;
  optional?: boolean;
  timeout?: number;
  condition?: RuleCondition;
}

export interface PipelineRuleAction {
  type: 'goto_section' | 'run_pipeline' | 'continue';
  sectionId?: string;
  pipelineId?: string;
  reason?: string;
}

export interface PipelineRule {
  id: string;
  name: string;
  priority: number;
  conditions: RuleCondition[];
  action: PipelineRuleAction;
}

export interface DecisionRuleAction {
  type: 'approve' | 'deny' | 'review' | 'goto_section';
  message?: string;
  reason?: string;
  sectionId?: string;
}

export interface DecisionRuleConditions {
  logic: 'AND' | 'OR';
  conditions: RuleCondition[];
}

export interface DecisionRule {
  id: string;
  name: string;
  priority: number;
  conditions: DecisionRuleConditions | RuleCondition[]; // Support both formats for backwards compatibility
  action: DecisionRuleAction;
}

export interface EnrichmentPipeline {
  id: string;
  name: string;
  triggerAfterSections: string[];
  enrichments: Enrichment[];
  postRules?: PipelineRule[];
  onComplete: {
    type: 'evaluate_decision_rules' | 'run_pipeline' | 'goto_section';
    pipelineId?: string;
    sectionId?: string;
  };
}

export interface EnrichmentResult {
  status: 'success' | 'error' | 'pending' | 'skipped';
  data?: Record<string, unknown>;
  error?: string;
  latencyMs?: number;
}

export interface DataContext {
  input: Record<string, unknown>;
  [enrichmentKey: string]: EnrichmentResult | Record<string, unknown>;
}

// ============================================================================
// Audit Types
// ============================================================================

export interface EnrichmentAuditEntry {
  enrichmentId: string;
  name: string;
  provider: string;
  checkType: string;
  outputKey: string;
  status: 'success' | 'error' | 'skipped';
  latencyMs?: number;
  inputMapping: Record<string, string>;
  resolvedInputs: Record<string, unknown>;
  responseData?: Record<string, unknown>;
  error?: string;
}

export interface PipelineAudit {
  pipelineId: string;
  pipelineName: string;
  startedAt: string;
  completedAt: string;
  enrichments: EnrichmentAuditEntry[];
}

export interface ConditionAuditResult {
  field: string;
  operator: string;
  expectedValue: unknown;
  actualValue: unknown;
  matched: boolean;
  /** Three-valued result: 'pass' | 'fail' | 'unknown' (unknown = field missing/null) */
  result?: 'pass' | 'fail' | 'unknown';
}

export interface DecisionRuleAuditEntry {
  ruleId: string;
  ruleName: string;
  priority: number;
  matched: boolean;
  /** True when rule matched due to inconclusive (unknown) evaluation and was escalated to review */
  escalatedToReview?: boolean;
  /** The rule's originally configured action (before escalation), only present when escalated */
  originalAction?: DecisionRuleAction;
  action: DecisionRuleAction;
  logic: 'AND' | 'OR';
  conditionResults: ConditionAuditResult[];
  /** Field paths that resolved to null/undefined, causing unknown evaluation */
  unknownFields?: string[];
}

export interface PipelineExecutionResult {
  context: DataContext;
  action:
    | { type: 'goto_section'; sectionId: string; reason?: string }
    | { type: 'run_pipeline'; pipelineId: string }
    | { type: 'evaluate_decision_rules' }
    | { type: 'decision'; decision: 'approve' | 'deny' | 'review'; message?: string };
  audit?: PipelineAudit;
}

// ============================================================================
// Service
// ============================================================================

@Injectable()
export class PipelineExecutorService {
  private readonly logger = new Logger(PipelineExecutorService.name);
  private readonly providerGatewayUrl: string;
  private readonly orchestratorUrl: string;

  /** Throttle map: "providerCode:checkType" -> last update timestamp (ms) */
  private readonly sampleResponseLastUpdated = new Map<string, number>();
  private static readonly SAMPLE_UPDATE_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

  constructor() {
    this.providerGatewayUrl = process.env.PROVIDER_GATEWAY_URL || 'http://localhost:3011';
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
  }

  /**
   * Fire-and-forget: update the provider's sample response with real enrichment data.
   * Throttled to once per hour per provider+checkType combo.
   */
  private tryUpdateSampleResponse(
    providerCode: string,
    checkType: string,
    responseData: Record<string, unknown> | undefined,
  ): void {
    if (!responseData || Object.keys(responseData).length === 0) return;

    const key = `${providerCode}:${checkType}`;
    const lastUpdated = this.sampleResponseLastUpdated.get(key) || 0;
    const now = Date.now();

    if (now - lastUpdated < PipelineExecutorService.SAMPLE_UPDATE_INTERVAL_MS) return;

    // Update timestamp immediately to prevent concurrent updates
    this.sampleResponseLastUpdated.set(key, now);

    // Fire-and-forget
    axios
      .put(
        `${this.providerGatewayUrl}/api/v1/internal/providers/${providerCode}/check-types/${checkType}/sample-response`,
        { sampleResponse: responseData },
        {
          timeout: 5000,
          headers: {
            'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET || '',
          },
        },
      )
      .then(() => {
        this.logger.log({
          message: 'Auto-updated sample response from enrichment result',
          providerCode,
          checkType,
        });
      })
      .catch((err: any) => {
        this.logger.warn({
          message: 'Failed to auto-update sample response',
          providerCode,
          checkType,
          error: err.message,
        });
        // Reset timestamp so it retries next time
        this.sampleResponseLastUpdated.delete(key);
      });
  }

  // ============================================================================
  // Pipeline Execution
  // ============================================================================

  /**
   * Execute a full enrichment pipeline
   * 1. Run all enrichments (parallel where specified)
   * 2. Evaluate post-rules
   * 3. Return action (goto_section, run_pipeline, or evaluate_decision_rules)
   */
  async executePipeline(
    tenantId: string,
    pipeline: EnrichmentPipeline,
    context: DataContext
  ): Promise<PipelineExecutionResult> {
    this.logger.log({
      message: 'Starting pipeline execution',
      pipelineId: pipeline.id,
      pipelineName: pipeline.name,
      enrichmentCount: pipeline.enrichments.length,
      tenantId,
    });

    const pipelineStartedAt = new Date().toISOString();
    const enrichmentAudits: EnrichmentAuditEntry[] = [];

    // Group enrichments by parallel flag
    const parallelEnrichments = pipeline.enrichments.filter((e) => e.parallel !== false);
    const sequentialEnrichments = pipeline.enrichments.filter((e) => e.parallel === false);

    // Execute parallel enrichments concurrently
    if (parallelEnrichments.length > 0) {
      // Capture resolved inputs before execution for audit
      const parallelInputs = parallelEnrichments.map((enrichment) =>
        this.resolveEnrichmentInputs(enrichment, context)
      );

      const parallelResults = await Promise.allSettled(
        parallelEnrichments.map((enrichment) =>
          this.executeEnrichment(tenantId, enrichment, context)
        )
      );

      // Collect results into context and audit
      for (let i = 0; i < parallelEnrichments.length; i++) {
        const enrichment = parallelEnrichments[i];
        const result = parallelResults[i];

        if (result.status === 'fulfilled') {
          context[enrichment.outputKey] = result.value;
          enrichmentAudits.push({
            enrichmentId: enrichment.id,
            name: enrichment.name,
            provider: enrichment.provider,
            checkType: enrichment.checkType,
            outputKey: enrichment.outputKey,
            status: result.value.status === 'error' ? 'error' : 'success',
            latencyMs: result.value.latencyMs,
            inputMapping: enrichment.inputMapping,
            resolvedInputs: parallelInputs[i],
            responseData: result.value.data,
            error: result.value.error,
          });

          // Auto-update sample response on success
          if (result.value.status !== 'error') {
            this.tryUpdateSampleResponse(enrichment.provider, enrichment.checkType, result.value.data);
          }
        } else {
          context[enrichment.outputKey] = {
            status: 'error',
            error: result.reason?.message || 'Unknown error',
          };
          enrichmentAudits.push({
            enrichmentId: enrichment.id,
            name: enrichment.name,
            provider: enrichment.provider,
            checkType: enrichment.checkType,
            outputKey: enrichment.outputKey,
            status: 'error',
            inputMapping: enrichment.inputMapping,
            resolvedInputs: parallelInputs[i],
            error: result.reason?.message || 'Unknown error',
          });
        }
      }
    }

    // Execute sequential enrichments one by one
    for (const enrichment of sequentialEnrichments) {
      // Check condition before executing
      if (enrichment.condition && !this.evaluateCondition(enrichment.condition, context)) {
        context[enrichment.outputKey] = { status: 'skipped' };
        enrichmentAudits.push({
          enrichmentId: enrichment.id,
          name: enrichment.name,
          provider: enrichment.provider,
          checkType: enrichment.checkType,
          outputKey: enrichment.outputKey,
          status: 'skipped',
          inputMapping: enrichment.inputMapping,
          resolvedInputs: {},
        });
        continue;
      }

      const resolvedInputs = this.resolveEnrichmentInputs(enrichment, context);

      try {
        const result = await this.executeEnrichment(tenantId, enrichment, context);
        context[enrichment.outputKey] = result;
        enrichmentAudits.push({
          enrichmentId: enrichment.id,
          name: enrichment.name,
          provider: enrichment.provider,
          checkType: enrichment.checkType,
          outputKey: enrichment.outputKey,
          status: result.status === 'error' ? 'error' : 'success',
          latencyMs: result.latencyMs,
          inputMapping: enrichment.inputMapping,
          resolvedInputs,
          responseData: result.data,
          error: result.error,
        });

        // Auto-update sample response on success
        if (result.status !== 'error') {
          this.tryUpdateSampleResponse(enrichment.provider, enrichment.checkType, result.data);
        }
      } catch (error: any) {
        context[enrichment.outputKey] = {
          status: 'error',
          error: error.message,
        };
        enrichmentAudits.push({
          enrichmentId: enrichment.id,
          name: enrichment.name,
          provider: enrichment.provider,
          checkType: enrichment.checkType,
          outputKey: enrichment.outputKey,
          status: 'error',
          inputMapping: enrichment.inputMapping,
          resolvedInputs,
          error: error.message,
        });
      }
    }

    const audit: PipelineAudit = {
      pipelineId: pipeline.id,
      pipelineName: pipeline.name,
      startedAt: pipelineStartedAt,
      completedAt: new Date().toISOString(),
      enrichments: enrichmentAudits,
    };

    this.logger.debug({
      message: 'Enrichments completed',
      pipelineId: pipeline.id,
      contextKeys: Object.keys(context),
    });

    // Evaluate post-rules
    if (pipeline.postRules && pipeline.postRules.length > 0) {
      const matchedRule = this.evaluatePipelineRules(pipeline.postRules, context);
      if (matchedRule) {
        this.logger.log({
          message: 'Post-rule matched',
          pipelineId: pipeline.id,
          ruleId: matchedRule.id,
          ruleName: matchedRule.name,
          action: matchedRule.action,
        });

        return {
          context,
          action: matchedRule.action as PipelineExecutionResult['action'],
          audit,
        };
      }
    }

    // No rules matched, use pipeline's onComplete action
    this.logger.log({
      message: 'Pipeline completed, using onComplete action',
      pipelineId: pipeline.id,
      onComplete: pipeline.onComplete,
    });

    // Cast onComplete to the proper action type
    const onCompleteAction = pipeline.onComplete as PipelineExecutionResult['action'];

    return {
      context,
      action: onCompleteAction,
      audit,
    };
  }

  // ============================================================================
  // Enrichment Execution
  // ============================================================================

  /**
   * Execute a single enrichment (provider check or workflow)
   */
  async executeEnrichment(
    tenantId: string,
    enrichment: Enrichment,
    context: DataContext
  ): Promise<EnrichmentResult> {
    const startTime = Date.now();

    this.logger.debug({
      message: 'Executing enrichment',
      enrichmentId: enrichment.id,
      enrichmentName: enrichment.name,
      provider: enrichment.provider,
      checkType: enrichment.checkType,
      workflowId: enrichment.workflowId,
    });

    // Check condition if present
    if (enrichment.condition && !this.evaluateCondition(enrichment.condition, context)) {
      return { status: 'skipped' };
    }

    // Build input from context using inputMapping
    const input: Record<string, unknown> = {};
    const missingInputs: string[] = [];

    for (const [providerField, contextPath] of Object.entries(enrichment.inputMapping)) {
      const value = this.resolveContextPath(contextPath, context);
      if (value !== undefined) {
        input[providerField] = value;
      } else if (contextPath && contextPath.trim() !== '') {
        // Path was specified but couldn't resolve — upstream enrichment may have failed
        missingInputs.push(`${providerField} (from ${contextPath})`);
      }
      // Empty contextPath = optional/unused field, skip silently
    }

    // If required inputs are missing (paths specified but unresolvable), fail early
    if (missingInputs.length > 0) {
      const latencyMs = Date.now() - startTime;
      this.logger.warn({
        message: 'Enrichment skipped: missing required inputs',
        enrichmentId: enrichment.id,
        enrichmentName: enrichment.name,
        missingInputs,
        latencyMs,
      });

      return {
        status: 'error',
        error: `Missing required inputs: ${missingInputs.join(', ')}. Upstream enrichment may have failed.`,
        latencyMs,
      };
    }

    try {
      // If workflowId is set, execute via orchestrator (hybrid mode)
      if (enrichment.workflowId) {
        return await this.executeWorkflowEnrichment(
          tenantId,
          enrichment.workflowId,
          input,
          startTime
        );
      }

      // Otherwise execute provider check directly
      return await this.executeProviderCheck(
        tenantId,
        enrichment.provider,
        enrichment.checkType,
        input,
        enrichment.timeout,
        startTime
      );
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;

      this.logger.error({
        message: 'Enrichment execution failed',
        enrichmentId: enrichment.id,
        error: error.message,
        latencyMs,
      });

      // If optional, return error status instead of throwing
      if (enrichment.optional) {
        return {
          status: 'error',
          error: error.message,
          latencyMs,
        };
      }

      throw error;
    }
  }

  /**
   * Execute a provider check via Provider Gateway
   */
  private async executeProviderCheck(
    tenantId: string,
    providerCode: string,
    checkType: string,
    input: Record<string, unknown>,
    timeout?: number,
    startTime?: number
  ): Promise<EnrichmentResult> {
    const start = startTime || Date.now();

    try {
      const response = await axios.post(
        `${this.providerGatewayUrl}/api/v1/internal/execute`,
        {
          tenantId,
          providerCode,
          operation: checkType,
          input,
          /** @todo Support BYOK in pipelines — look up tenant provider config and pass credentials. */
          isByok: false,
        },
        {
          timeout: timeout ? timeout * 1000 : 30000,
          headers: {
            'Content-Type': 'application/json',
            'x-tenant-id': tenantId,
            'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET || '',
          },
        }
      );

      const latencyMs = Date.now() - start;
      const result = response.data.data || response.data;

      this.logger.debug({
        message: 'Provider check completed',
        providerCode,
        checkType,
        status: result.status || 'success',
        latencyMs,
      });

      return {
        status: result.status || 'success',
        data: result.data || result,
        latencyMs,
      };
    } catch (error: any) {
      const latencyMs = Date.now() - start;

      // Check for specific error types
      if (error.response?.status === 404) {
        return {
          status: 'error',
          error: `Provider not found: ${providerCode}`,
          latencyMs,
        };
      }

      return {
        status: 'error',
        error: error.response?.data?.message || error.message,
        latencyMs,
      };
    }
  }

  /**
   * Execute a workflow via Orchestrator (hybrid mode)
   */
  private async executeWorkflowEnrichment(
    tenantId: string,
    workflowId: string,
    input: Record<string, unknown>,
    startTime: number
  ): Promise<EnrichmentResult> {
    try {
      const response = await axios.post(
        `${this.orchestratorUrl}/api/v1/orchestrator/execute-v2`,
        {
          workflowId,
          subject: {
            type: 'business',
            ...input,
          },
          metadata: {
            source: 'pipeline_enrichment',
          },
        },
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 60000,
        }
      );

      const latencyMs = Date.now() - startTime;
      const payload = response.data.data || response.data;

      // Extract response data from checks
      const data: Record<string, unknown> = {};
      if (payload.checks) {
        for (const check of payload.checks) {
          if (check.resultData) {
            Object.assign(data, check.resultData);
          }
        }
      }

      // Include decision info
      const decision = payload.decision?.decision || payload.verification?.finalDecision;
      data._decision = decision;
      data._verificationId = payload.verification?.id;

      return {
        status: decision === 'denied' ? 'error' : 'success',
        data,
        latencyMs,
      };
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;
      return {
        status: 'error',
        error: error.response?.data?.message || error.message,
        latencyMs,
      };
    }
  }

  // ============================================================================
  // Rule Evaluation
  // ============================================================================

  /**
   * Evaluate pipeline post-rules and return first matching rule
   */
  evaluatePipelineRules(rules: PipelineRule[], context: DataContext): PipelineRule | null {
    // Sort by priority (lower = higher priority)
    const sortedRules = [...rules].sort((a, b) => a.priority - b.priority);

    for (const rule of sortedRules) {
      if (this.evaluateConditions(rule.conditions, context)) {
        return rule;
      }
    }

    return null;
  }

  /**
   * Evaluate decision rules and return the matching action.
   * Uses three-valued (Kleene) logic: when conditions evaluate to 'unknown'
   * due to missing fields, the rule is escalated to 'review'.
   */
  evaluateDecisionRules(
    rules: DecisionRule[],
    context: DataContext
  ): DecisionRuleAction | null {
    // Sort by priority (lower = higher priority)
    const sortedRules = [...rules].sort((a, b) => a.priority - b.priority);

    for (const rule of sortedRules) {
      // Handle both old (array) and new (object with logic) formats
      const conditions = Array.isArray(rule.conditions)
        ? rule.conditions
        : rule.conditions?.conditions || [];
      const logic = Array.isArray(rule.conditions)
        ? 'AND' as const
        : (rule.conditions?.logic || 'AND') as 'AND' | 'OR';

      // Empty conditions = always match (default rule)
      if (conditions.length === 0) {
        this.logger.debug({
          message: 'Decision rule matched (default/catch-all)',
          ruleId: rule.id,
          ruleName: rule.name,
          action: rule.action,
        });
        return rule.action;
      }

      const triResult = this.evaluateConditionsWithKleeneLogic(conditions, logic, context);

      if (triResult === true) {
        this.logger.debug({
          message: 'Decision rule matched',
          ruleId: rule.id,
          ruleName: rule.name,
          action: rule.action,
          logic,
        });
        return rule.action;
      }

      if (triResult === 'unknown') {
        // Escalate to review: missing data makes evaluation inconclusive
        const unknownFields = conditions
          .filter(c => this.evaluateConditionTriState(c, context) === 'unknown')
          .map(c => c.field);

        const escalatedAction: DecisionRuleAction = rule.action.type === 'review'
          ? rule.action
          : {
              type: 'review',
              reason: `Auto-escalated from "${rule.action.type}" to "review": missing/null fields [${unknownFields.join(', ')}]`,
            };

        this.logger.debug({
          message: 'Decision rule matched (ESCALATED to review due to unknown fields)',
          ruleId: rule.id,
          ruleName: rule.name,
          originalAction: rule.action,
          escalatedAction,
          unknownFields,
          logic,
        });
        return escalatedAction;
      }

      // triResult === false: rule definitively does not match, continue to next
    }

    return null;
  }

  /**
   * Evaluate all conditions (AND logic) - kept for backwards compatibility with pipeline rules
   */
  private evaluateConditions(conditions: RuleCondition[], context: DataContext): boolean {
    return this.evaluateConditionsWithLogic(conditions, 'AND', context);
  }

  /**
   * Evaluate conditions with specified logic (AND or OR)
   */
  private evaluateConditionsWithLogic(
    conditions: RuleCondition[],
    logic: 'AND' | 'OR',
    context: DataContext
  ): boolean {
    if (conditions.length === 0) return true;

    if (logic === 'AND') {
      // All conditions must be true
      for (const condition of conditions) {
        if (!this.evaluateCondition(condition, context)) {
          return false;
        }
      }
      return true;
    } else {
      // OR: At least one condition must be true
      for (const condition of conditions) {
        if (this.evaluateCondition(condition, context)) {
          return true;
        }
      }
      return false;
    }
  }

  /**
   * Evaluate a single condition
   */
  private evaluateCondition(condition: RuleCondition, context: DataContext): boolean {
    // Check if the enrichment referenced by this condition's field path had an error
    // (skip for is_error/is_success operators which intentionally check status)
    if (condition.operator !== 'is_error' && condition.operator !== 'is_success') {
      const topLevelKey = condition.field.split('.')[0];
      const enrichmentResult = this.getEnrichmentResult(topLevelKey, context);
      if (enrichmentResult && enrichmentResult.status === 'error') {
        return false; // Enrichment failed — condition cannot be meaningfully evaluated
      }
    }

    const actualValue = this.resolveContextPath(condition.field, context);
    const expectedValue = condition.value;

    switch (condition.operator) {
      case 'equals':
        return actualValue === expectedValue;

      case 'not_equals':
        return actualValue !== expectedValue;

      case 'greater_than':
        return Number(actualValue) > Number(expectedValue);

      case 'greater_than_or_equals':
        return Number(actualValue) >= Number(expectedValue);

      case 'less_than':
        return Number(actualValue) < Number(expectedValue);

      case 'less_than_or_equals':
        return Number(actualValue) <= Number(expectedValue);

      case 'contains':
        return String(actualValue).toLowerCase().includes(String(expectedValue).toLowerCase());

      case 'not_contains':
        return !String(actualValue).toLowerCase().includes(String(expectedValue).toLowerCase());

      case 'exists':
        return actualValue !== undefined && actualValue !== null;

      case 'not_exists':
        return actualValue === undefined || actualValue === null;

      case 'is_error':
        // Check if the enrichment result has error status
        const errorResult = this.getEnrichmentResult(condition.field.split('.')[0], context);
        return errorResult?.status === 'error';

      case 'is_success':
        // Check if the enrichment result has success status
        const successResult = this.getEnrichmentResult(condition.field.split('.')[0], context);
        return successResult?.status === 'success';

      case 'in':
        return Array.isArray(expectedValue) && expectedValue.includes(actualValue);

      case 'not_in':
        return Array.isArray(expectedValue) && !expectedValue.includes(actualValue);

      default:
        this.logger.warn({
          message: 'Unknown condition operator',
          operator: condition.operator,
        });
        return false;
    }
  }

  // ============================================================================
  // Three-Valued (Kleene) Logic for Decision Rules
  // ============================================================================

  /**
   * Evaluate a single condition using three-valued logic (Kleene).
   * Returns 'unknown' when a field is null/undefined instead of false,
   * allowing the system to escalate to review rather than silently failing.
   *
   * Operators designed to check presence/absence (exists, not_exists, is_error, is_success)
   * always return boolean — they are not affected by missing data.
   */
  private evaluateConditionTriState(condition: RuleCondition, context: DataContext): TriState {
    // Check if the enrichment referenced by this condition's field path had an error
    if (condition.operator !== 'is_error' && condition.operator !== 'is_success') {
      const topLevelKey = condition.field.split('.')[0];
      const enrichmentResult = this.getEnrichmentResult(topLevelKey, context);
      if (enrichmentResult && enrichmentResult.status === 'error') {
        return 'unknown'; // Enrichment failed — genuinely inconclusive
      }
    }

    const actualValue = this.resolveContextPath(condition.field, context);
    const expectedValue = condition.value;
    const isNullish = actualValue === null || actualValue === undefined;

    switch (condition.operator) {
      // Existence/status operators: designed to check for null/undefined/status
      // These always return boolean, never unknown
      case 'exists':
        return actualValue !== undefined && actualValue !== null;

      case 'not_exists':
        return actualValue === undefined || actualValue === null;

      case 'is_error': {
        const errorResult = this.getEnrichmentResult(condition.field.split('.')[0], context);
        return errorResult?.status === 'error' ? true : false;
      }

      case 'is_success': {
        const successResult = this.getEnrichmentResult(condition.field.split('.')[0], context);
        return successResult?.status === 'success' ? true : false;
      }

      // All comparison operators: return 'unknown' when field is null/undefined
      case 'equals':
        if (isNullish) return 'unknown';
        return actualValue === expectedValue;

      case 'not_equals':
        if (isNullish) return 'unknown';
        return actualValue !== expectedValue;

      case 'greater_than':
        if (isNullish) return 'unknown';
        return Number(actualValue) > Number(expectedValue);

      case 'greater_than_or_equals':
        if (isNullish) return 'unknown';
        return Number(actualValue) >= Number(expectedValue);

      case 'less_than':
        if (isNullish) return 'unknown';
        return Number(actualValue) < Number(expectedValue);

      case 'less_than_or_equals':
        if (isNullish) return 'unknown';
        return Number(actualValue) <= Number(expectedValue);

      case 'contains':
        if (isNullish) return 'unknown';
        return String(actualValue).toLowerCase().includes(String(expectedValue).toLowerCase());

      case 'not_contains':
        if (isNullish) return 'unknown';
        return !String(actualValue).toLowerCase().includes(String(expectedValue).toLowerCase());

      case 'in':
        if (isNullish) return 'unknown';
        return Array.isArray(expectedValue) && expectedValue.includes(actualValue);

      case 'not_in':
        if (isNullish) return 'unknown';
        return Array.isArray(expectedValue) && !expectedValue.includes(actualValue);

      default:
        this.logger.warn({
          message: 'Unknown condition operator (tri-state)',
          operator: condition.operator,
        });
        return false;
    }
  }

  /**
   * Evaluate conditions with Kleene three-valued AND/OR logic.
   *
   * Kleene AND:
   *   - false AND anything = false (short-circuit)
   *   - true AND unknown = unknown
   *   - true AND true = true
   *
   * Kleene OR:
   *   - true OR anything = true (short-circuit)
   *   - false OR unknown = unknown
   *   - false OR false = false
   */
  private evaluateConditionsWithKleeneLogic(
    conditions: RuleCondition[],
    logic: 'AND' | 'OR',
    context: DataContext
  ): TriState {
    if (conditions.length === 0) return true;

    if (logic === 'AND') {
      let hasUnknown = false;
      for (const condition of conditions) {
        const result = this.evaluateConditionTriState(condition, context);
        if (result === false) return false;        // Short-circuit: false wins in AND
        if (result === 'unknown') hasUnknown = true;
      }
      return hasUnknown ? 'unknown' : true;
    } else {
      // OR logic
      let hasUnknown = false;
      for (const condition of conditions) {
        const result = this.evaluateConditionTriState(condition, context);
        if (result === true) return true;          // Short-circuit: true wins in OR
        if (result === 'unknown') hasUnknown = true;
      }
      return hasUnknown ? 'unknown' : false;
    }
  }

  /**
   * Resolve enrichment input mappings to actual values (for audit)
   */
  private resolveEnrichmentInputs(
    enrichment: Enrichment,
    context: DataContext
  ): Record<string, unknown> {
    const resolved: Record<string, unknown> = {};
    for (const [providerField, contextPath] of Object.entries(enrichment.inputMapping)) {
      resolved[providerField] = this.resolveContextPath(contextPath, context);
    }
    return resolved;
  }

  /**
   * Evaluate decision rules with full audit trail using three-valued (Kleene) logic.
   * Returns both the matching action AND audit data for all rules evaluated.
   *
   * When a rule evaluates to 'unknown' (some conditions had null/missing fields),
   * it is treated as a match but the action is escalated to 'review' with an
   * explanation of which fields were missing. This follows the fail-closed principle:
   * missing data should never result in auto-approval or auto-denial.
   */
  evaluateDecisionRulesWithAudit(
    rules: DecisionRule[],
    context: DataContext
  ): { action: DecisionRuleAction | null; audit: DecisionRuleAuditEntry[] } {
    const sortedRules = [...rules].sort((a, b) => a.priority - b.priority);
    const auditEntries: DecisionRuleAuditEntry[] = [];
    let matchedAction: DecisionRuleAction | null = null;

    for (const rule of sortedRules) {
      const conditions = Array.isArray(rule.conditions)
        ? rule.conditions
        : rule.conditions?.conditions || [];
      const logic = Array.isArray(rule.conditions)
        ? 'AND' as const
        : (rule.conditions?.logic || 'AND') as 'AND' | 'OR';

      // Evaluate each condition individually for audit (using tri-state)
      const conditionResults: ConditionAuditResult[] = conditions.map((condition) => {
        // Check if the enrichment referenced by this condition had an error
        const topLevelKey = condition.field.split('.')[0];
        const enrichmentResult = this.getEnrichmentResult(topLevelKey, context);
        const enrichmentFailed = enrichmentResult && enrichmentResult.status === 'error' &&
          condition.operator !== 'is_error' && condition.operator !== 'is_success';

        const actualValue = enrichmentFailed
          ? 'ERROR - enrichment failed'
          : this.resolveContextPath(condition.field, context);

        const triResult = this.evaluateConditionTriState(condition, context);

        return {
          field: condition.field,
          operator: condition.operator,
          expectedValue: condition.value,
          actualValue,
          matched: triResult === true,  // backward compat: only true when definitively matched
          result: triResult === true ? 'pass' as const
                : triResult === false ? 'fail' as const
                : 'unknown' as const,
        };
      });

      // Evaluate the rule using Kleene three-valued logic
      const ruleTriResult: TriState = conditions.length === 0
        ? true  // Empty conditions = always match (default/catch-all rule)
        : this.evaluateConditionsWithKleeneLogic(conditions, logic, context);

      // Determine match status and potential escalation
      const ruleMatched = ruleTriResult === true || ruleTriResult === 'unknown';
      const escalatedToReview = ruleTriResult === 'unknown';

      // Collect unknown fields for audit trail
      const unknownFields = conditionResults
        .filter(cr => cr.result === 'unknown')
        .map(cr => cr.field);

      // Determine effective action (escalate to review if inconclusive)
      let effectiveAction = rule.action;
      if (escalatedToReview && rule.action.type !== 'review') {
        // Override to review: we cannot confirm the rule's intended action with missing data
        effectiveAction = {
          type: 'review',
          reason: `Auto-escalated from "${rule.action.type}" to "review": missing/null fields [${unknownFields.join(', ')}] made evaluation inconclusive`,
        };
      }

      auditEntries.push({
        ruleId: rule.id,
        ruleName: rule.name,
        priority: rule.priority,
        matched: ruleMatched,
        escalatedToReview,
        originalAction: escalatedToReview ? rule.action : undefined,
        action: effectiveAction,
        logic,
        conditionResults,
        unknownFields: unknownFields.length > 0 ? unknownFields : undefined,
      });

      // First matching rule wins (including unknown-escalated rules)
      if (ruleMatched && !matchedAction) {
        matchedAction = effectiveAction;
        this.logger.debug({
          message: escalatedToReview
            ? 'Decision rule matched (ESCALATED to review due to unknown fields)'
            : 'Decision rule matched (with audit)',
          ruleId: rule.id,
          ruleName: rule.name,
          action: effectiveAction,
          escalatedToReview,
          unknownFields: unknownFields.length > 0 ? unknownFields : undefined,
          logic,
        });
      }
    }

    return { action: matchedAction, audit: auditEntries };
  }

  // ============================================================================
  // Context Resolution
  // ============================================================================

  /**
   * Resolve a path in the data context
   * Supports dot notation and array indexing:
   *   - "input.crNumber" -> context.input.crNumber
   *   - "wathiq.data.crCapital" -> context.wathiq.data.crCapital
   *   - "credit.status" -> context.credit.status
   *   - "cr_ubos.data.ubos[0].nameEn" -> context.cr_ubos.data.ubos[0].nameEn
   *   - "items[2].value" -> context.items[2].value
   */
  private resolveContextPath(path: string, context: DataContext): unknown {
    // Tokenize: split on '.' but also extract array indices like [0], [1], etc.
    // "cr_ubos.data.ubos[0].nameEn" -> ["cr_ubos", "data", "ubos", 0, "nameEn"]
    const tokens: (string | number)[] = [];
    for (const part of path.split('.')) {
      // Check for array index notation e.g. "ubos[0]" or "items[12]"
      const arrayMatch = part.match(/^([^[]*)\[(\d+)\]$/);
      if (arrayMatch) {
        if (arrayMatch[1]) {
          tokens.push(arrayMatch[1]); // property name before bracket
        }
        tokens.push(parseInt(arrayMatch[2], 10)); // numeric index
      } else {
        tokens.push(part);
      }
    }

    let current: unknown = context;

    for (const token of tokens) {
      if (current === null || current === undefined) {
        return undefined;
      }

      if (typeof token === 'number') {
        // Array index access
        if (Array.isArray(current) && token < current.length) {
          current = current[token];
        } else {
          return undefined;
        }
      } else {
        // Object property access
        if (typeof current === 'object' && token in current) {
          current = (current as Record<string, unknown>)[token];
        } else {
          return undefined;
        }
      }
    }

    return current;
  }

  /**
   * Get enrichment result from context
   */
  private getEnrichmentResult(key: string, context: DataContext): EnrichmentResult | undefined {
    const result = context[key];
    if (result && typeof result === 'object' && 'status' in result) {
      return result as EnrichmentResult;
    }
    return undefined;
  }
}
