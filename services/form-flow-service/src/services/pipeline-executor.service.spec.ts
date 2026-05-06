jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

import {
  PipelineExecutorService,
  DataContext,
  RuleCondition,
  PipelineRule,
  DecisionRule,
  DecisionRuleAction,
  Enrichment,
  EnrichmentPipeline,
  EnrichmentResult,
} from './pipeline-executor.service';

// Helper: access private methods
const svc = () => new PipelineExecutorService();

describe('PipelineExecutorService', () => {
  let service: PipelineExecutorService;

  beforeEach(() => {
    service = new PipelineExecutorService();
    jest.clearAllMocks();
  });

  // ==========================================================================
  // resolveContextPath
  // ==========================================================================
  describe('resolveContextPath (private)', () => {
    const resolve = (path: string, context: DataContext) =>
      (service as any).resolveContextPath(path, context);

    it('should resolve simple dot notation: "input.name"', () => {
      const ctx: DataContext = { input: { name: 'Acme Corp' } };
      expect(resolve('input.name', ctx)).toBe('Acme Corp');
    });

    it('should resolve nested path: "wathiq.data.crCapital"', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'success' as const, data: { crCapital: 500000 } },
      };
      expect(resolve('wathiq.data.crCapital', ctx)).toBe(500000);
    });

    it('should resolve array indexing: "cr_ubos.data.ubos[0].nameEn"', () => {
      const ctx: DataContext = {
        input: {},
        cr_ubos: {
          status: 'success' as const,
          data: {
            ubos: [
              { nameEn: 'Ahmed', nameAr: 'احمد' },
              { nameEn: 'Mohammed', nameAr: 'محمد' },
            ],
          },
        },
      };
      expect(resolve('cr_ubos.data.ubos[0].nameEn', ctx)).toBe('Ahmed');
      expect(resolve('cr_ubos.data.ubos[1].nameEn', ctx)).toBe('Mohammed');
    });

    it('should return undefined for missing path', () => {
      const ctx: DataContext = { input: { name: 'test' } };
      expect(resolve('input.nonexistent', ctx)).toBeUndefined();
    });

    it('should return undefined when null is in chain', () => {
      const ctx: DataContext = { input: { nested: null } };
      expect(resolve('input.nested.deep', ctx)).toBeUndefined();
    });

    it('should return undefined for array index out of bounds', () => {
      const ctx: DataContext = {
        input: {},
        items: { status: 'success' as const, data: { list: [1, 2] } },
      };
      expect(resolve('items.data.list[99]', ctx)).toBeUndefined();
    });

    it('should handle empty string property', () => {
      const ctx: DataContext = { input: { field: '' } };
      expect(resolve('input.field', ctx)).toBe('');
    });

    it('should handle deep nesting with mixed arrays and objects', () => {
      const ctx: DataContext = {
        input: {},
        deep: {
          status: 'success' as const,
          data: {
            level1: {
              items: [
                { sub: { values: [10, 20, 30] } },
              ],
            },
          },
        },
      };
      expect(resolve('deep.data.level1.items[0].sub.values[2]', ctx)).toBe(30);
    });
  });

  // ==========================================================================
  // evaluateCondition
  // ==========================================================================
  describe('evaluateCondition (private)', () => {
    const evaluate = (condition: RuleCondition, context: DataContext) =>
      (service as any).evaluateCondition(condition, context);

    const baseCtx = (overrides: Record<string, unknown> = {}): DataContext => ({
      input: { value: 100, text: 'Hello World', ...overrides },
    });

    // equals
    it('equals: exact match returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'equals', value: 100 },
        baseCtx(),
      )).toBe(true);
    });

    it('equals: mismatch returns false', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'equals', value: 999 },
        baseCtx(),
      )).toBe(false);
    });

    // not_equals
    it('not_equals: different values returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'not_equals', value: 50 },
        baseCtx(),
      )).toBe(true);
    });

    it('not_equals: same values returns false', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'not_equals', value: 100 },
        baseCtx(),
      )).toBe(false);
    });

    // greater_than
    it('greater_than: 100 > 50 returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'greater_than', value: 50 },
        baseCtx(),
      )).toBe(true);
    });

    it('greater_than: 100 > 200 returns false', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'greater_than', value: 200 },
        baseCtx(),
      )).toBe(false);
    });

    // greater_than_or_equals
    it('greater_than_or_equals: 100 >= 100 returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'greater_than_or_equals', value: 100 },
        baseCtx(),
      )).toBe(true);
    });

    // less_than
    it('less_than: 100 < 200 returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'less_than', value: 200 },
        baseCtx(),
      )).toBe(true);
    });

    it('less_than: 100 < 50 returns false', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'less_than', value: 50 },
        baseCtx(),
      )).toBe(false);
    });

    // less_than_or_equals
    it('less_than_or_equals: 100 <= 100 returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'less_than_or_equals', value: 100 },
        baseCtx(),
      )).toBe(true);
    });

    // contains
    it('contains: case insensitive substring match returns true', () => {
      expect(evaluate(
        { field: 'input.text', operator: 'contains', value: 'hello' },
        baseCtx(),
      )).toBe(true);
    });

    // not_contains
    it('not_contains: substring not present returns true', () => {
      expect(evaluate(
        { field: 'input.text', operator: 'not_contains', value: 'foobar' },
        baseCtx(),
      )).toBe(true);
    });

    // exists
    it('exists: value present returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'exists' },
        baseCtx(),
      )).toBe(true);
    });

    it('exists: null value returns false', () => {
      expect(evaluate(
        { field: 'input.nullField', operator: 'exists' },
        { input: { nullField: null } },
      )).toBe(false);
    });

    // not_exists
    it('not_exists: undefined value returns true', () => {
      expect(evaluate(
        { field: 'input.missing', operator: 'not_exists' },
        baseCtx(),
      )).toBe(true);
    });

    it('not_exists: value present returns false', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'not_exists' },
        baseCtx(),
      )).toBe(false);
    });

    // is_error
    it('is_error: enrichment with error status returns true', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'error' as const, error: 'Provider timeout' },
      };
      expect(evaluate(
        { field: 'wathiq.status', operator: 'is_error' },
        ctx,
      )).toBe(true);
    });

    // is_success
    it('is_success: enrichment with success status returns true', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'success' as const, data: { cr: '123' } },
      };
      expect(evaluate(
        { field: 'wathiq.status', operator: 'is_success' },
        ctx,
      )).toBe(true);
    });

    // in
    it('in: value in array returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'in', value: [50, 100, 200] },
        baseCtx(),
      )).toBe(true);
    });

    // not_in
    it('not_in: value not in array returns true', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'not_in', value: [1, 2, 3] },
        baseCtx(),
      )).toBe(true);
    });

    // unknown operator
    it('unknown operator returns false', () => {
      expect(evaluate(
        { field: 'input.value', operator: 'banana' as any },
        baseCtx(),
      )).toBe(false);
    });

    // enrichment error status returns false for non-status operators
    it('enrichment error returns false for non-status operators', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'error' as const, error: 'timeout' },
      };
      expect(evaluate(
        { field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 },
        ctx,
      )).toBe(false);
    });
  });

  // ==========================================================================
  // evaluateConditionTriState
  // ==========================================================================
  describe('evaluateConditionTriState (private)', () => {
    const evaluateTri = (condition: RuleCondition, context: DataContext) =>
      (service as any).evaluateConditionTriState(condition, context);

    const ctxWithMissing: DataContext = { input: {} };
    const ctxWithValue: DataContext = {
      input: { score: 80, label: 'active' },
    };

    // Comparison operators return 'unknown' when field is null/undefined
    it('equals returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'equals', value: 80 },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('not_equals returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'not_equals', value: 50 },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('greater_than returns unknown when field is null', () => {
      expect(evaluateTri(
        { field: 'input.val', operator: 'greater_than', value: 10 },
        { input: { val: null } },
      )).toBe('unknown');
    });

    it('greater_than_or_equals returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'greater_than_or_equals', value: 10 },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('less_than returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'less_than', value: 10 },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('less_than_or_equals returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'less_than_or_equals', value: 10 },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('contains returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.label', operator: 'contains', value: 'act' },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('not_contains returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.label', operator: 'not_contains', value: 'xyz' },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('in returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'in', value: [80, 90] },
        ctxWithMissing,
      )).toBe('unknown');
    });

    it('not_in returns unknown when field is undefined', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'not_in', value: [80, 90] },
        ctxWithMissing,
      )).toBe('unknown');
    });

    // exists/not_exists always return boolean, never unknown
    it('exists returns false (not unknown) when field is undefined', () => {
      const result = evaluateTri(
        { field: 'input.missing', operator: 'exists' },
        ctxWithMissing,
      );
      expect(result).toBe(false);
      expect(result).not.toBe('unknown');
    });

    it('not_exists returns true (not unknown) when field is undefined', () => {
      const result = evaluateTri(
        { field: 'input.missing', operator: 'not_exists' },
        ctxWithMissing,
      );
      expect(result).toBe(true);
      expect(result).not.toBe('unknown');
    });

    // is_error/is_success always return boolean, never unknown
    it('is_error returns false (not unknown) when enrichment missing', () => {
      const result = evaluateTri(
        { field: 'wathiq.status', operator: 'is_error' },
        ctxWithMissing,
      );
      expect(result).toBe(false);
      expect(result).not.toBe('unknown');
    });

    it('is_success returns true when enrichment is success', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'success' as const, data: {} },
      };
      expect(evaluateTri(
        { field: 'wathiq.status', operator: 'is_success' },
        ctx,
      )).toBe(true);
    });

    // Enrichment error status returns 'unknown' for non-status operators
    it('enrichment error returns unknown for non-status operators', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'error' as const, error: 'fail' },
      };
      expect(evaluateTri(
        { field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 },
        ctx,
      )).toBe('unknown');
    });

    // Normal true/false returns for present values
    it('equals returns true when values match', () => {
      expect(evaluateTri(
        { field: 'input.score', operator: 'equals', value: 80 },
        ctxWithValue,
      )).toBe(true);
    });
  });

  // ==========================================================================
  // evaluateConditionsWithKleeneLogic
  // ==========================================================================
  describe('evaluateConditionsWithKleeneLogic (private)', () => {
    const evaluateKleene = (
      conditions: RuleCondition[],
      logic: 'AND' | 'OR',
      context: DataContext,
    ) => (service as any).evaluateConditionsWithKleeneLogic(conditions, logic, context);

    const ctx: DataContext = { input: { a: 10, b: 20 } };

    // AND logic
    it('AND: all true returns true', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 10 },
        { field: 'input.b', operator: 'equals', value: 20 },
      ];
      expect(evaluateKleene(conditions, 'AND', ctx)).toBe(true);
    });

    it('AND: one false returns false (short circuit)', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 10 },
        { field: 'input.b', operator: 'equals', value: 999 },
      ];
      expect(evaluateKleene(conditions, 'AND', ctx)).toBe(false);
    });

    it('AND: true + unknown returns unknown', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 10 },
        { field: 'input.missing', operator: 'equals', value: 'x' },
      ];
      expect(evaluateKleene(conditions, 'AND', ctx)).toBe('unknown');
    });

    it('AND: false + unknown returns false (false wins)', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 999 },
        { field: 'input.missing', operator: 'equals', value: 'x' },
      ];
      expect(evaluateKleene(conditions, 'AND', ctx)).toBe(false);
    });

    // OR logic
    it('OR: all false returns false', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 999 },
        { field: 'input.b', operator: 'equals', value: 999 },
      ];
      expect(evaluateKleene(conditions, 'OR', ctx)).toBe(false);
    });

    it('OR: one true returns true (short circuit)', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 10 },
        { field: 'input.b', operator: 'equals', value: 999 },
      ];
      expect(evaluateKleene(conditions, 'OR', ctx)).toBe(true);
    });

    it('OR: false + unknown returns unknown', () => {
      const conditions: RuleCondition[] = [
        { field: 'input.a', operator: 'equals', value: 999 },
        { field: 'input.missing', operator: 'equals', value: 'x' },
      ];
      expect(evaluateKleene(conditions, 'OR', ctx)).toBe('unknown');
    });

    it('empty conditions returns true', () => {
      expect(evaluateKleene([], 'AND', ctx)).toBe(true);
      expect(evaluateKleene([], 'OR', ctx)).toBe(true);
    });
  });

  // ==========================================================================
  // evaluatePipelineRules
  // ==========================================================================
  describe('evaluatePipelineRules', () => {
    const ctx: DataContext = {
      input: { score: 90 },
      wathiq: { status: 'success' as const, data: { crCapital: 500000 } },
    };

    const makeRule = (id: string, priority: number, conditions: RuleCondition[]): PipelineRule => ({
      id,
      name: `Rule ${id}`,
      priority,
      conditions,
      action: { type: 'goto_section', sectionId: `section-${id}` },
    });

    it('returns first matching rule by priority (lower = higher)', () => {
      const rules = [
        makeRule('low', 10, [{ field: 'input.score', operator: 'greater_than', value: 50 }]),
        makeRule('high', 1, [{ field: 'input.score', operator: 'greater_than', value: 50 }]),
      ];
      const result = service.evaluatePipelineRules(rules, ctx);
      expect(result).not.toBeNull();
      expect(result!.id).toBe('high');
    });

    it('returns null when no rules match', () => {
      const rules = [
        makeRule('r1', 1, [{ field: 'input.score', operator: 'greater_than', value: 9000 }]),
      ];
      expect(service.evaluatePipelineRules(rules, ctx)).toBeNull();
    });

    it('sorts rules by priority before evaluation', () => {
      const rules = [
        makeRule('third', 30, [{ field: 'input.score', operator: 'greater_than', value: 50 }]),
        makeRule('first', 1, [{ field: 'input.score', operator: 'greater_than', value: 50 }]),
        makeRule('second', 15, [{ field: 'input.score', operator: 'greater_than', value: 50 }]),
      ];
      expect(service.evaluatePipelineRules(rules, ctx)!.id).toBe('first');
    });

    it('first match wins (stops evaluating)', () => {
      const rules = [
        makeRule('r1', 1, [{ field: 'input.score', operator: 'greater_than', value: 80 }]),
        makeRule('r2', 2, [{ field: 'input.score', operator: 'greater_than', value: 50 }]),
      ];
      expect(service.evaluatePipelineRules(rules, ctx)!.id).toBe('r1');
    });
  });

  // ==========================================================================
  // evaluateDecisionRules
  // ==========================================================================
  describe('evaluateDecisionRules', () => {
    const ctx: DataContext = {
      input: { crNumber: '1234' },
      wathiq: { status: 'success' as const, data: { crCapital: 500000 } },
    };

    const makeDecisionRule = (
      id: string,
      priority: number,
      conditions: DecisionRule['conditions'],
      action: DecisionRuleAction,
    ): DecisionRule => ({
      id,
      name: `Decision ${id}`,
      priority,
      conditions,
      action,
    });

    it('returns action for matching rule', () => {
      const rules = [
        makeDecisionRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 100000 }],
          { type: 'approve' },
        ),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).toEqual({ type: 'approve' });
    });

    it('returns action for highest priority matching rule', () => {
      const rules = [
        makeDecisionRule('r2', 10,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 }],
          { type: 'deny', reason: 'low priority' },
        ),
        makeDecisionRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 }],
          { type: 'approve' },
        ),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).toEqual({ type: 'approve' });
    });

    it('escalates to review when conditions evaluate to unknown', () => {
      const rules = [
        makeDecisionRule('r1', 1,
          [{ field: 'wathiq.data.missingField', operator: 'equals', value: 'something' }],
          { type: 'approve' },
        ),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).not.toBeNull();
      expect(result!.type).toBe('review');
      expect(result!.reason).toContain('Auto-escalated');
    });

    it('empty conditions = catch-all rule always matches', () => {
      const rules = [
        makeDecisionRule('catch-all', 100, [], { type: 'review', message: 'default' }),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).toEqual({ type: 'review', message: 'default' });
    });

    it('returns null when no rules match', () => {
      const rules = [
        makeDecisionRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'less_than', value: 0 }],
          { type: 'deny' },
        ),
      ];
      expect(service.evaluateDecisionRules(rules, ctx)).toBeNull();
    });

    it('supports old format (array) conditions', () => {
      const rules = [
        makeDecisionRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 100000 }],
          { type: 'approve' },
        ),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).toEqual({ type: 'approve' });
    });

    it('supports new format (object with logic) conditions', () => {
      const rules = [
        makeDecisionRule('r1', 1,
          {
            logic: 'OR',
            conditions: [
              { field: 'wathiq.data.crCapital', operator: 'less_than', value: 100 },
              { field: 'wathiq.data.crCapital', operator: 'greater_than', value: 400000 },
            ],
          },
          { type: 'approve' },
        ),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).toEqual({ type: 'approve' });
    });

    it('already-review action does not double-escalate', () => {
      const rules = [
        makeDecisionRule('r1', 1,
          [{ field: 'wathiq.data.missingField', operator: 'equals', value: 'x' }],
          { type: 'review', reason: 'original review reason' },
        ),
      ];
      const result = service.evaluateDecisionRules(rules, ctx);
      expect(result).not.toBeNull();
      expect(result!.type).toBe('review');
      // Should keep the original review action, not create a new escalation message
      expect(result!.reason).toBe('original review reason');
    });
  });

  // ==========================================================================
  // evaluateDecisionRulesWithAudit
  // ==========================================================================
  describe('evaluateDecisionRulesWithAudit', () => {
    const ctx: DataContext = {
      input: { crNumber: '1234' },
      wathiq: { status: 'success' as const, data: { crCapital: 500000, status: 'active' } },
    };

    const makeRule = (
      id: string,
      priority: number,
      conditions: DecisionRule['conditions'],
      action: DecisionRuleAction,
    ): DecisionRule => ({
      id,
      name: `Rule ${id}`,
      priority,
      conditions,
      action,
    });

    it('returns audit entries for all rules evaluated', () => {
      const rules = [
        makeRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 100000 }],
          { type: 'approve' },
        ),
        makeRule('r2', 2,
          [{ field: 'wathiq.data.crCapital', operator: 'less_than', value: 100 }],
          { type: 'deny' },
        ),
      ];
      const { audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(audit).toHaveLength(2);
      expect(audit[0].ruleId).toBe('r1');
      expect(audit[1].ruleId).toBe('r2');
    });

    it('matched rule has matched: true', () => {
      const rules = [
        makeRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 100000 }],
          { type: 'approve' },
        ),
      ];
      const { action, audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(action).toEqual({ type: 'approve' });
      expect(audit[0].matched).toBe(true);
    });

    it('escalated rules have escalatedToReview: true and originalAction', () => {
      const rules = [
        makeRule('r1', 1,
          [{ field: 'wathiq.data.missingField', operator: 'equals', value: 'x' }],
          { type: 'approve' },
        ),
      ];
      const { action, audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(action!.type).toBe('review');
      expect(audit[0].escalatedToReview).toBe(true);
      expect(audit[0].originalAction).toEqual({ type: 'approve' });
    });

    it('condition results include field, operator, expectedValue, actualValue, matched, result', () => {
      const rules = [
        makeRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 100000 }],
          { type: 'approve' },
        ),
      ];
      const { audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      const cr = audit[0].conditionResults[0];
      expect(cr.field).toBe('wathiq.data.crCapital');
      expect(cr.operator).toBe('greater_than');
      expect(cr.expectedValue).toBe(100000);
      expect(cr.actualValue).toBe(500000);
      expect(cr.matched).toBe(true);
      expect(cr.result).toBe('pass');
    });

    it('unknown fields listed in audit', () => {
      const rules = [
        makeRule('r1', 1,
          [
            { field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 },
            { field: 'wathiq.data.missingField', operator: 'equals', value: 'x' },
          ],
          { type: 'approve' },
        ),
      ];
      const { audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(audit[0].unknownFields).toContain('wathiq.data.missingField');
    });

    it('first match wins but later rules are still audited', () => {
      const rules = [
        makeRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 }],
          { type: 'approve' },
        ),
        makeRule('r2', 2,
          [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 }],
          { type: 'deny' },
        ),
      ];
      const { action, audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(action).toEqual({ type: 'approve' });
      // Both rules audited
      expect(audit).toHaveLength(2);
      expect(audit[0].matched).toBe(true);
      expect(audit[1].matched).toBe(true);
    });

    it('empty conditions = catch-all rule', () => {
      const rules = [
        makeRule('catch-all', 100, [], { type: 'review', message: 'default' }),
      ];
      const { action, audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(action).toEqual({ type: 'review', message: 'default' });
      expect(audit[0].matched).toBe(true);
      expect(audit[0].conditionResults).toHaveLength(0);
    });

    it('no match returns null action', () => {
      const rules = [
        makeRule('r1', 1,
          [{ field: 'wathiq.data.crCapital', operator: 'less_than', value: 0 }],
          { type: 'deny' },
        ),
      ];
      const { action, audit } = service.evaluateDecisionRulesWithAudit(rules, ctx);
      expect(action).toBeNull();
      expect(audit[0].matched).toBe(false);
    });
  });

  // ==========================================================================
  // executePipeline
  // ==========================================================================
  describe('executePipeline', () => {
    const tenantId = '00000000-0000-0000-0000-000000000001';

    const makeEnrichment = (overrides: Partial<Enrichment> = {}): Enrichment => ({
      id: 'enr-1',
      name: 'Test Enrichment',
      provider: 'wathiq',
      checkType: 'cr_info',
      inputMapping: { crNumber: 'input.crNumber' },
      outputKey: 'wathiq',
      parallel: true,
      optional: false,
      ...overrides,
    });

    const makePipeline = (overrides: Partial<EnrichmentPipeline> = {}): EnrichmentPipeline => ({
      id: 'pipe-1',
      name: 'Test Pipeline',
      triggerAfterSections: ['section-1'],
      enrichments: [makeEnrichment()],
      onComplete: { type: 'evaluate_decision_rules' },
      ...overrides,
    });

    const baseCtx = (): DataContext => ({
      input: { crNumber: '1234567890' },
    });

    beforeEach(() => {
      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            status: 'success',
            data: { crCapital: 500000, crStatus: 'active' },
          },
        },
      });
      mockedAxios.put.mockResolvedValue({ data: { success: true } });
    });

    it('executes parallel enrichments concurrently', async () => {
      const pipeline = makePipeline({
        enrichments: [
          makeEnrichment({ id: 'e1', outputKey: 'wathiq', parallel: true }),
          makeEnrichment({ id: 'e2', outputKey: 'simah', parallel: true, provider: 'simah', checkType: 'credit' }),
        ],
      });

      const result = await service.executePipeline(tenantId, pipeline, baseCtx());

      // Both enrichments should have been called
      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
      expect(result.context['wathiq']).toBeDefined();
      expect(result.context['simah']).toBeDefined();
    });

    it('skips sequential enrichment when condition is false', async () => {
      const pipeline = makePipeline({
        enrichments: [
          makeEnrichment({
            id: 'e1',
            parallel: false,
            condition: { field: 'input.nonexistent', operator: 'equals', value: 'something' },
          }),
        ],
      });

      const result = await service.executePipeline(tenantId, pipeline, baseCtx());

      expect(mockedAxios.post).not.toHaveBeenCalled();
      expect((result.context['wathiq'] as EnrichmentResult).status).toBe('skipped');
    });

    it('post-rules override onComplete action', async () => {
      const pipeline = makePipeline({
        postRules: [
          {
            id: 'pr-1',
            name: 'Error check',
            priority: 1,
            conditions: [{ field: 'wathiq.data.crCapital', operator: 'greater_than', value: 0 }],
            action: { type: 'goto_section', sectionId: 'section-review' },
          },
        ],
      });

      const result = await service.executePipeline(tenantId, pipeline, baseCtx());

      expect(result.action).toEqual({ type: 'goto_section', sectionId: 'section-review' });
    });

    it('uses onComplete action when no post-rules match', async () => {
      const pipeline = makePipeline({
        postRules: [
          {
            id: 'pr-1',
            name: 'Never match',
            priority: 1,
            conditions: [{ field: 'wathiq.data.crCapital', operator: 'less_than', value: -1 }],
            action: { type: 'goto_section', sectionId: 'section-review' },
          },
        ],
        onComplete: { type: 'evaluate_decision_rules' },
      });

      const result = await service.executePipeline(tenantId, pipeline, baseCtx());

      expect(result.action).toEqual({ type: 'evaluate_decision_rules' });
    });

    it('handles enrichment errors via Promise.allSettled', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('Network timeout'));

      const pipeline = makePipeline({
        enrichments: [
          makeEnrichment({ id: 'e1', outputKey: 'failing', optional: true }),
        ],
      });

      const result = await service.executePipeline(tenantId, pipeline, baseCtx());

      const failingResult = result.context['failing'] as EnrichmentResult;
      expect(failingResult.status).toBe('error');
    });

    it('includes audit trail in result', async () => {
      const result = await service.executePipeline(tenantId, makePipeline(), baseCtx());

      expect(result.audit).toBeDefined();
      expect(result.audit!.pipelineId).toBe('pipe-1');
      expect(result.audit!.pipelineName).toBe('Test Pipeline');
      expect(result.audit!.enrichments).toHaveLength(1);
      expect(result.audit!.startedAt).toBeDefined();
      expect(result.audit!.completedAt).toBeDefined();
    });

    it('calls tryUpdateSampleResponse on success', async () => {
      const spy = jest.spyOn(service as any, 'tryUpdateSampleResponse');

      await service.executePipeline(tenantId, makePipeline(), baseCtx());

      expect(spy).toHaveBeenCalledWith('wathiq', 'cr_info', expect.any(Object));
      spy.mockRestore();
    });

    it('handles sequential enrichment that throws (non-optional)', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('Provider down'));

      const pipeline = makePipeline({
        enrichments: [
          makeEnrichment({ id: 'e1', parallel: false, optional: false }),
        ],
      });

      // The error from executeEnrichment is caught in executePipeline's try/catch
      const result = await service.executePipeline(tenantId, pipeline, baseCtx());

      const enrichResult = result.context['wathiq'] as EnrichmentResult;
      expect(enrichResult.status).toBe('error');
      expect(enrichResult.error).toBe('Provider down');
    });
  });

  // ==========================================================================
  // executeEnrichment
  // ==========================================================================
  describe('executeEnrichment', () => {
    const tenantId = '00000000-0000-0000-0000-000000000001';

    const makeEnrichment = (overrides: Partial<Enrichment> = {}): Enrichment => ({
      id: 'enr-1',
      name: 'Test Enrichment',
      provider: 'wathiq',
      checkType: 'cr_info',
      inputMapping: { crNumber: 'input.crNumber' },
      outputKey: 'wathiq',
      ...overrides,
    });

    const baseCtx = (): DataContext => ({
      input: { crNumber: '1234567890' },
    });

    beforeEach(() => {
      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            status: 'success',
            data: { crCapital: 500000 },
          },
        },
      });
    });

    it('provider check calls axios.post to provider gateway', async () => {
      await service.executeEnrichment(tenantId, makeEnrichment(), baseCtx());

      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:3011/api/v1/internal/execute',
        expect.objectContaining({
          tenantId,
          providerCode: 'wathiq',
          operation: 'cr_info',
          input: { crNumber: '1234567890' },
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-tenant-id': tenantId,
            'x-internal-secret': 'test-internal-secret',
          }),
        }),
      );
    });

    it('workflow enrichment calls orchestrator', async () => {
      mockedAxios.post.mockResolvedValueOnce({
        data: {
          data: {
            checks: [{ resultData: { verified: true } }],
            decision: { decision: 'approved' },
            verification: { id: 'ver-1', finalDecision: 'approved' },
          },
        },
      });

      const enrichment = makeEnrichment({ workflowId: 'wf-1' });
      const result = await service.executeEnrichment(tenantId, enrichment, baseCtx());

      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:3003/api/v1/orchestrator/execute-v2',
        expect.objectContaining({
          workflowId: 'wf-1',
          subject: expect.objectContaining({ type: 'business' }),
        }),
        expect.any(Object),
      );
      expect(result.status).toBe('success');
      expect(result.data).toEqual(expect.objectContaining({ verified: true }));
    });

    it('optional enrichment returns error instead of throwing', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('Provider timeout'));

      const enrichment = makeEnrichment({ optional: true });
      const result = await service.executeEnrichment(tenantId, enrichment, baseCtx());

      expect(result.status).toBe('error');
      expect(result.error).toBe('Provider timeout');
    });

    it('missing inputs returns error status', async () => {
      const enrichment = makeEnrichment({
        inputMapping: { crNumber: 'input.nonExistentField' },
      });
      const result = await service.executeEnrichment(tenantId, enrichment, baseCtx());

      expect(result.status).toBe('error');
      expect(result.error).toContain('Missing required inputs');
    });

    it('condition false returns skipped', async () => {
      const enrichment = makeEnrichment({
        condition: { field: 'input.crNumber', operator: 'equals', value: 'WRONG' },
      });
      const result = await service.executeEnrichment(tenantId, enrichment, baseCtx());

      expect(result.status).toBe('skipped');
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });

    it('non-optional enrichment returns error status (executeProviderCheck catches internally)', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('Fatal error'));

      const enrichment = makeEnrichment({ optional: false });

      // executeProviderCheck has its own try-catch that returns { status: 'error' }
      const result = await service.executeEnrichment(tenantId, enrichment, baseCtx());
      expect(result.status).toBe('error');
      expect(result.error).toContain('Fatal error');
    });
  });

  // ==========================================================================
  // getEnrichmentResult
  // ==========================================================================
  describe('getEnrichmentResult (private)', () => {
    const getResult = (key: string, context: DataContext) =>
      (service as any).getEnrichmentResult(key, context);

    it('returns EnrichmentResult when key exists with status', () => {
      const ctx: DataContext = {
        input: {},
        wathiq: { status: 'success' as const, data: { cr: '123' } },
      };
      const result = getResult('wathiq', ctx);
      expect(result).toBeDefined();
      expect(result!.status).toBe('success');
    });

    it('returns undefined for non-enrichment values', () => {
      const ctx: DataContext = { input: { name: 'test' } };
      expect(getResult('input', ctx)).toBeUndefined();
    });

    it('returns undefined for missing keys', () => {
      const ctx: DataContext = { input: {} };
      expect(getResult('nonexistent', ctx)).toBeUndefined();
    });
  });

  // ==========================================================================
  // resolveEnrichmentInputs
  // ==========================================================================
  describe('resolveEnrichmentInputs (private)', () => {
    const resolveInputs = (enrichment: Enrichment, context: DataContext) =>
      (service as any).resolveEnrichmentInputs(enrichment, context);

    const makeEnrichment = (inputMapping: Record<string, string>): Enrichment => ({
      id: 'e1',
      name: 'Test',
      provider: 'p',
      checkType: 'c',
      inputMapping,
      outputKey: 'out',
    });

    it('resolves all input mappings to values', () => {
      const ctx: DataContext = {
        input: { crNumber: '1234', nationalId: '5678' },
      };
      const enrichment = makeEnrichment({
        crNumber: 'input.crNumber',
        nationalId: 'input.nationalId',
      });
      const result = resolveInputs(enrichment, ctx);
      expect(result).toEqual({
        crNumber: '1234',
        nationalId: '5678',
      });
    });

    it('returns undefined for unresolvable paths', () => {
      const ctx: DataContext = { input: {} };
      const enrichment = makeEnrichment({ crNumber: 'input.missing' });
      const result = resolveInputs(enrichment, ctx);
      expect(result.crNumber).toBeUndefined();
    });
  });

  // ==========================================================================
  // tryUpdateSampleResponse
  // ==========================================================================
  describe('tryUpdateSampleResponse (private)', () => {
    const tryUpdate = (
      providerCode: string,
      checkType: string,
      responseData: Record<string, unknown> | undefined,
    ) => (service as any).tryUpdateSampleResponse(providerCode, checkType, responseData);

    beforeEach(() => {
      mockedAxios.put.mockResolvedValue({ data: { success: true } });
      // Reset the throttle map between tests
      (service as any).sampleResponseLastUpdated.clear();
    });

    it('calls axios.put with correct URL and headers', () => {
      tryUpdate('wathiq', 'cr_info', { crCapital: 500000 });

      expect(mockedAxios.put).toHaveBeenCalledWith(
        'http://localhost:3011/api/v1/internal/providers/wathiq/check-types/cr_info/sample-response',
        { sampleResponse: { crCapital: 500000 } },
        expect.objectContaining({
          timeout: 5000,
          headers: expect.objectContaining({
            'x-internal-secret': 'test-internal-secret',
          }),
        }),
      );
    });

    it('throttles to once per hour per provider+checkType', () => {
      tryUpdate('wathiq', 'cr_info', { crCapital: 500000 });
      tryUpdate('wathiq', 'cr_info', { crCapital: 600000 });

      // Only the first call should go through
      expect(mockedAxios.put).toHaveBeenCalledTimes(1);
    });

    it('skips when responseData is empty', () => {
      tryUpdate('wathiq', 'cr_info', {});
      tryUpdate('wathiq', 'cr_info', undefined);

      expect(mockedAxios.put).not.toHaveBeenCalled();
    });
  });
});
