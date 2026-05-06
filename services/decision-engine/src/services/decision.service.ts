import { Injectable, Logger } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import { RuleEvaluatorService, ConditionGroup } from './rule-evaluator.service';
import { RiskCalculatorService, RiskCalculationResult } from './risk-calculator.service';

export interface DecisionContext {
  verificationId: string;
  workflowId: string;
  subject: Record<string, unknown>;
  checks: Record<string, {
    providerCode: string;
    checkType: string;
    status: string;
    data: Record<string, unknown>;
  }>;
  metadata?: Record<string, unknown>;
}

export interface DecisionResult {
  decision: 'approved' | 'denied' | 'review' | 'manual';
  reasons: string[];
  riskScore: number;
  riskLevel: string;
  matchedRule?: {
    id: string;
    name: string;
    priority: number;
  };
  createCase: boolean;
  casePriority?: string;
  evaluationDetails: Array<{
    ruleId: string;
    ruleName: string;
    matched: boolean;
    reason: string;
  }>;
}

interface DecisionRule {
  id: string;
  name: string;
  priority: number;
  conditions: ConditionGroup;
  action: {
    decision: string;
    reason: string;
    riskScoreModifier?: number;
    createCase?: boolean;
    casePriority?: string;
    stopProcessing?: boolean;
  };
}

@Injectable()
export class DecisionService {
  private readonly logger = new Logger(DecisionService.name);

  constructor(
    private readonly ruleEvaluator: RuleEvaluatorService,
    private readonly riskCalculator: RiskCalculatorService
  ) {}

  /**
   * Evaluate all rules and return a decision
   */
  async evaluate(context: DecisionContext, tenantId: string): Promise<DecisionResult> {
    const startTime = Date.now();

    // Calculate initial risk score from check results
    const riskResult = this.riskCalculator.calculateFromChecks(context.checks);
    let riskScore = riskResult.score;

    this.logger.debug(`Initial risk score: ${riskScore} (${riskResult.level})`);

    // Get active rules for this workflow, sorted by priority (highest first)
    const rules = await this.getRulesForWorkflow(context.workflowId, tenantId);

    if (rules.length === 0) {
      this.logger.warn(`No decision rules found for workflow ${context.workflowId}`);
      return {
        decision: 'review',
        reasons: ['No decision rules configured - manual review required'],
        riskScore,
        riskLevel: riskResult.level,
        createCase: true,
        casePriority: 'normal',
        evaluationDetails: [],
      };
    }

    // Build context for rule evaluation
    const evaluationContext: Record<string, unknown> = {
      subject: context.subject,
      checks: context.checks,
      metadata: context.metadata || {},
      riskScore,
    };

    // Evaluate rules in priority order
    const evaluationDetails: DecisionResult['evaluationDetails'] = [];
    let matchedRule: DecisionRule | null = null;

    for (const rule of rules) {
      this.logger.debug(`Evaluating rule: ${rule.name} (priority: ${rule.priority})`);

      const evalResult = this.ruleEvaluator.evaluateConditionGroup(
        rule.conditions,
        evaluationContext
      );

      evaluationDetails.push({
        ruleId: rule.id,
        ruleName: rule.name,
        matched: evalResult.matched,
        reason: evalResult.reason || '',
      });

      if (evalResult.matched) {
        this.logger.log(`Rule matched: ${rule.name}`);
        matchedRule = rule;

        // Apply risk score modifier if present
        if (rule.action.riskScoreModifier) {
          riskScore = this.riskCalculator.applyModifier(riskScore, rule.action.riskScoreModifier);
          this.logger.debug(`Risk score adjusted to: ${riskScore}`);
        }

        // Stop if this rule says to stop processing
        if (rule.action.stopProcessing !== false) {
          break;
        }
      }
    }

    const latencyMs = Date.now() - startTime;

    // Build final result
    if (matchedRule) {
      const result: DecisionResult = {
        decision: matchedRule.action.decision as any,
        reasons: [matchedRule.action.reason],
        riskScore: Math.round(riskScore * 100) / 100,
        riskLevel: this.riskCalculator.getRiskLevel(riskScore),
        matchedRule: {
          id: matchedRule.id,
          name: matchedRule.name,
          priority: matchedRule.priority,
        },
        createCase: matchedRule.action.createCase || false,
        casePriority: matchedRule.action.casePriority,
        evaluationDetails,
      };

      this.logger.log({
        message: 'Decision made',
        verificationId: context.verificationId,
        decision: result.decision,
        riskScore: result.riskScore,
        matchedRule: matchedRule.name,
        latencyMs,
      });

      return result;
    }

    // No rule matched - default to review
    return {
      decision: 'review',
      reasons: ['No rules matched - defaulting to manual review'],
      riskScore: Math.round(riskScore * 100) / 100,
      riskLevel: this.riskCalculator.getRiskLevel(riskScore),
      createCase: true,
      casePriority: 'normal',
      evaluationDetails,
    };
  }

  /**
   * Get active rules for a workflow
   */
  private async getRulesForWorkflow(workflowId: string, tenantId: string): Promise<DecisionRule[]> {
    return withTenantContext(tenantId, async () => {
      // Get rules specific to this workflow AND global rules (workflow_id IS NULL)
      const rules = await prisma.$queryRaw<any[]>`
        SELECT id, name, priority, conditions, action
        FROM decision_rules
        WHERE (workflow_id = ${workflowId}::uuid OR workflow_id IS NULL)
          AND is_active = true
          AND deleted_at IS NULL
        ORDER BY priority DESC
      `;

      return rules.map(rule => ({
        id: rule.id,
        name: rule.name,
        priority: rule.priority,
        conditions: typeof rule.conditions === 'string' ? JSON.parse(rule.conditions) : rule.conditions,
        action: typeof rule.action === 'string' ? JSON.parse(rule.action) : rule.action,
      }));
    });
  }

  /**
   * Test rule evaluation without persisting (for rule builder UI)
   */
  async testRule(
    conditions: ConditionGroup,
    sampleContext: Record<string, unknown>
  ): Promise<{ matched: boolean; reason: string; details: any }> {
    const evalResult = this.ruleEvaluator.evaluateConditionGroup(conditions, sampleContext);
    return {
      matched: evalResult.matched,
      reason: evalResult.reason || '',
      details: evalResult,
    };
  }
}
