import { Test, TestingModule } from '@nestjs/testing';
import { DecisionService, DecisionContext, DecisionResult } from './decision.service';
import { RuleEvaluatorService } from './rule-evaluator.service';
import { RiskCalculatorService } from './risk-calculator.service';

// ─── Helpers ────────────────────────────────────────────────────────────────

const TENANT_ID = '00000000-0000-0000-0000-000000000001';

function makeContext(overrides: Partial<DecisionContext> = {}): DecisionContext {
  return {
    verificationId: 'ver-001',
    workflowId: 'wf-001',
    subject: { name: 'Test User', nationalId: '1234567890' },
    checks: {
      step_identity: {
        providerCode: 'yakeen',
        checkType: 'identity',
        status: 'completed',
        data: { verified: true },
      },
    },
    ...overrides,
  };
}

function makeRule(overrides: Record<string, any> = {}) {
  return {
    id: overrides.id ?? 'rule-1',
    name: overrides.name ?? 'Default Rule',
    priority: overrides.priority ?? 100,
    conditions: overrides.conditions ?? {
      logic: 'AND',
      conditions: [{ field: 'checks.step_identity.data.verified', operator: 'is_true' }],
    },
    action: {
      decision: 'approved',
      reason: 'All checks passed',
      riskScoreModifier: undefined as number | undefined,
      createCase: false,
      casePriority: undefined as string | undefined,
      stopProcessing: true,
      ...overrides.action,
    },
  };
}

// ─── Test Suite ─────────────────────────────────────────────────────────────

describe('DecisionService', () => {
  let service: DecisionService;
  let ruleEvaluator: jest.Mocked<RuleEvaluatorService>;
  let riskCalculator: jest.Mocked<RiskCalculatorService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DecisionService,
        {
          provide: RuleEvaluatorService,
          useValue: {
            evaluateConditionGroup: jest.fn(),
          },
        },
        {
          provide: RiskCalculatorService,
          useValue: {
            calculateFromChecks: jest.fn(),
            applyModifier: jest.fn(),
            getRiskLevel: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<DecisionService>(DecisionService);
    ruleEvaluator = module.get(RuleEvaluatorService);
    riskCalculator = module.get(RiskCalculatorService);

    // Default risk calculator behaviour
    riskCalculator.calculateFromChecks.mockReturnValue({
      score: 15,
      signals: [],
      level: 'low',
    });
    riskCalculator.getRiskLevel.mockReturnValue('low');
    riskCalculator.applyModifier.mockImplementation(
      (current: number, modifier: number) => Math.min(100, Math.max(0, current + modifier)),
    );
  });

  // ─── evaluate() ─────────────────────────────────────────────────────────

  describe('evaluate()', () => {
    it('should return review decision when no rules are configured', async () => {
      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue([]);

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(result.decision).toBe('review');
      expect(result.reasons).toContain('No decision rules configured - manual review required');
      expect(result.createCase).toBe(true);
      expect(result.casePriority).toBe('normal');
      expect(result.evaluationDetails).toEqual([]);
      expect(result.riskScore).toBe(15);
      expect(result.riskLevel).toBe('low');
    });

    it('should return the matched rule decision and reason', async () => {
      const rule = makeRule({
        action: { decision: 'approved', reason: 'Identity verified' },
      });
      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue([rule]);
      ruleEvaluator.evaluateConditionGroup.mockReturnValue({ matched: true, reason: 'Condition passed' });

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(result.decision).toBe('approved');
      expect(result.reasons).toEqual(['Identity verified']);
      expect(result.matchedRule).toEqual({
        id: 'rule-1',
        name: 'Default Rule',
        priority: 100,
      });
    });

    it('should apply riskScoreModifier when a rule matches', async () => {
      const rule = makeRule({
        action: {
          decision: 'approved',
          reason: 'OK',
          riskScoreModifier: 10,
        },
      });
      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue([rule]);
      ruleEvaluator.evaluateConditionGroup.mockReturnValue({ matched: true });

      // applyModifier returns 25 (15 + 10)
      riskCalculator.applyModifier.mockReturnValue(25);
      riskCalculator.getRiskLevel.mockReturnValue('low');

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(riskCalculator.applyModifier).toHaveBeenCalledWith(15, 10);
      expect(result.riskScore).toBe(25);
    });

    it('should evaluate rules in the order provided (highest priority first)', async () => {
      const highPriorityRule = makeRule({
        id: 'rule-high',
        name: 'High Priority',
        priority: 200,
        action: { decision: 'denied', reason: 'High priority deny' },
      });
      const lowPriorityRule = makeRule({
        id: 'rule-low',
        name: 'Low Priority',
        priority: 50,
        action: { decision: 'approved', reason: 'Low priority approve' },
      });

      // getRulesForWorkflow should already return them sorted DESC by priority
      jest
        .spyOn(service as any, 'getRulesForWorkflow')
        .mockResolvedValue([highPriorityRule, lowPriorityRule]);

      // High-priority rule matches, low-priority rule never evaluated due to stopProcessing
      ruleEvaluator.evaluateConditionGroup.mockReturnValueOnce({ matched: true, reason: 'match' });

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(result.decision).toBe('denied');
      expect(result.matchedRule!.id).toBe('rule-high');
      // The low-priority rule should never have been evaluated (stopProcessing defaults true)
      expect(ruleEvaluator.evaluateConditionGroup).toHaveBeenCalledTimes(1);
    });

    it('should stop at first match when stopProcessing is true (default)', async () => {
      const rules = [
        makeRule({
          id: 'rule-1',
          name: 'First',
          priority: 100,
          action: { decision: 'denied', reason: 'Denied', stopProcessing: true },
        }),
        makeRule({
          id: 'rule-2',
          name: 'Second',
          priority: 90,
          action: { decision: 'approved', reason: 'Approved' },
        }),
      ];

      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue(rules);
      ruleEvaluator.evaluateConditionGroup
        .mockReturnValueOnce({ matched: true, reason: 'match' })
        .mockReturnValueOnce({ matched: true, reason: 'also match' });

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(result.decision).toBe('denied');
      expect(ruleEvaluator.evaluateConditionGroup).toHaveBeenCalledTimes(1);
      // Only one entry in evaluationDetails because processing stopped
      expect(result.evaluationDetails).toHaveLength(1);
    });

    it('should continue evaluating when stopProcessing is false', async () => {
      const rules = [
        makeRule({
          id: 'rule-1',
          name: 'First',
          priority: 100,
          action: {
            decision: 'review',
            reason: 'Needs review',
            stopProcessing: false,
            riskScoreModifier: 5,
          },
        }),
        makeRule({
          id: 'rule-2',
          name: 'Second',
          priority: 90,
          action: { decision: 'denied', reason: 'Final deny', stopProcessing: true },
        }),
      ];

      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue(rules);
      ruleEvaluator.evaluateConditionGroup
        .mockReturnValueOnce({ matched: true, reason: 'first match' })
        .mockReturnValueOnce({ matched: true, reason: 'second match' });

      riskCalculator.applyModifier.mockReturnValue(20);

      const result = await service.evaluate(makeContext(), TENANT_ID);

      // Both rules were evaluated
      expect(ruleEvaluator.evaluateConditionGroup).toHaveBeenCalledTimes(2);
      // The last matched rule becomes the matchedRule
      expect(result.decision).toBe('denied');
      expect(result.matchedRule!.id).toBe('rule-2');
      expect(result.evaluationDetails).toHaveLength(2);
    });

    it('should default to review when no rules match', async () => {
      const rules = [
        makeRule({ id: 'rule-1', name: 'Strict Rule', priority: 100 }),
      ];

      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue(rules);
      ruleEvaluator.evaluateConditionGroup.mockReturnValue({ matched: false, reason: 'did not match' });
      riskCalculator.getRiskLevel.mockReturnValue('low');

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(result.decision).toBe('review');
      expect(result.reasons).toContain('No rules matched - defaulting to manual review');
      expect(result.createCase).toBe(true);
      expect(result.casePriority).toBe('normal');
      expect(result.matchedRule).toBeUndefined();
    });

    it('should populate evaluationDetails for every evaluated rule', async () => {
      const rules = [
        makeRule({ id: 'rule-1', name: 'Rule A', priority: 100 }),
        makeRule({ id: 'rule-2', name: 'Rule B', priority: 90 }),
        makeRule({ id: 'rule-3', name: 'Rule C', priority: 80 }),
      ];

      jest.spyOn(service as any, 'getRulesForWorkflow').mockResolvedValue(rules);
      ruleEvaluator.evaluateConditionGroup
        .mockReturnValueOnce({ matched: false, reason: 'A failed' })
        .mockReturnValueOnce({ matched: false, reason: 'B failed' })
        .mockReturnValueOnce({ matched: false, reason: 'C failed' });

      const result = await service.evaluate(makeContext(), TENANT_ID);

      expect(result.evaluationDetails).toHaveLength(3);
      expect(result.evaluationDetails).toEqual([
        { ruleId: 'rule-1', ruleName: 'Rule A', matched: false, reason: 'A failed' },
        { ruleId: 'rule-2', ruleName: 'Rule B', matched: false, reason: 'B failed' },
        { ruleId: 'rule-3', ruleName: 'Rule C', matched: false, reason: 'C failed' },
      ]);
    });
  });

  // ─── testRule() ─────────────────────────────────────────────────────────

  describe('testRule()', () => {
    it('should pass conditions and context to ruleEvaluator and return the result', async () => {
      const conditions = {
        logic: 'AND' as const,
        conditions: [{ field: 'subject.age', operator: 'greater_than', value: 18 }],
      };
      const sampleContext = { subject: { age: 25 } };

      ruleEvaluator.evaluateConditionGroup.mockReturnValue({
        matched: true,
        reason: 'subject.age (25) greater_than 18',
        field: 'subject.age',
        operator: 'greater_than',
        actualValue: 25,
        expectedValue: 18,
      });

      const result = await service.testRule(conditions, sampleContext);

      expect(ruleEvaluator.evaluateConditionGroup).toHaveBeenCalledWith(conditions, sampleContext);
      expect(result.matched).toBe(true);
      expect(result.reason).toBe('subject.age (25) greater_than 18');
      expect(result.details).toBeDefined();
    });

    it('should return matched false with reason when conditions do not match', async () => {
      const conditions = {
        logic: 'AND' as const,
        conditions: [{ field: 'subject.age', operator: 'greater_than', value: 30 }],
      };
      const sampleContext = { subject: { age: 20 } };

      ruleEvaluator.evaluateConditionGroup.mockReturnValue({
        matched: false,
        reason: 'subject.age (20) failed greater_than 30',
      });

      const result = await service.testRule(conditions, sampleContext);

      expect(result.matched).toBe(false);
      expect(result.reason).toBe('subject.age (20) failed greater_than 30');
    });
  });
});
