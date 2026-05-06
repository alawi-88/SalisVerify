import { RuleEvaluatorService, RuleCondition, ConditionGroup } from './rule-evaluator.service';

describe('RuleEvaluatorService', () => {
  let service: RuleEvaluatorService;

  beforeEach(() => {
    service = new RuleEvaluatorService();
  });

  // ==========================================================================
  // evaluateConditionGroup
  // ==========================================================================
  describe('evaluateConditionGroup', () => {
    it('should return matched: true when AND logic and all conditions are true', () => {
      const group: ConditionGroup = {
        logic: 'AND',
        conditions: [
          { field: 'age', operator: 'greater_than', value: 18 },
          { field: 'status', operator: 'equals', value: 'active' },
        ],
      };
      const context = { age: 25, status: 'active' };

      const result = service.evaluateConditionGroup(group, context);

      expect(result.matched).toBe(true);
      expect(result.reason).toBe('All AND conditions passed');
    });

    it('should return matched: false and short-circuit when AND logic and one condition fails', () => {
      const group: ConditionGroup = {
        logic: 'AND',
        conditions: [
          { field: 'age', operator: 'greater_than', value: 30 },
          { field: 'status', operator: 'equals', value: 'active' },
        ],
      };
      const context = { age: 25, status: 'active' };

      const result = service.evaluateConditionGroup(group, context);

      expect(result.matched).toBe(false);
      // Spread in evaluateConditionGroup overwrites reason with the inner result's reason
      expect(result.reason).toContain('age');
      expect(result.reason).toContain('failed');
      expect(result.field).toBe('age');
    });

    it('should return matched: true and short-circuit when OR logic and one condition is true', () => {
      const group: ConditionGroup = {
        logic: 'OR',
        conditions: [
          { field: 'status', operator: 'equals', value: 'active' },
          { field: 'age', operator: 'greater_than', value: 100 },
        ],
      };
      const context = { status: 'active', age: 25 };

      const result = service.evaluateConditionGroup(group, context);

      expect(result.matched).toBe(true);
      // Spread in evaluateConditionGroup overwrites reason with the inner result's reason
      expect(result.reason).toContain('status');
      expect(result.field).toBe('status');
    });

    it('should return matched: false when OR logic and all conditions fail', () => {
      const group: ConditionGroup = {
        logic: 'OR',
        conditions: [
          { field: 'age', operator: 'greater_than', value: 50 },
          { field: 'status', operator: 'equals', value: 'banned' },
        ],
      };
      const context = { age: 25, status: 'active' };

      const result = service.evaluateConditionGroup(group, context);

      expect(result.matched).toBe(false);
      expect(result.reason).toBe('No OR conditions matched');
    });

    it('should return matched: true when conditions array is empty', () => {
      const group: ConditionGroup = {
        logic: 'AND',
        conditions: [],
      };

      const result = service.evaluateConditionGroup(group, {});

      expect(result.matched).toBe(true);
      expect(result.reason).toBe('Empty condition group matches by default');
    });

    it('should handle nested condition groups (group inside group)', () => {
      const group: ConditionGroup = {
        logic: 'AND',
        conditions: [
          { field: 'status', operator: 'equals', value: 'active' },
          {
            logic: 'OR',
            conditions: [
              { field: 'role', operator: 'equals', value: 'admin' },
              { field: 'role', operator: 'equals', value: 'manager' },
            ],
          } as ConditionGroup,
        ],
      };
      const context = { status: 'active', role: 'manager' };

      const result = service.evaluateConditionGroup(group, context);

      expect(result.matched).toBe(true);
    });

    it('should return appropriate reason strings for failing nested groups', () => {
      const group: ConditionGroup = {
        logic: 'AND',
        conditions: [
          { field: 'status', operator: 'equals', value: 'active' },
          {
            logic: 'OR',
            conditions: [
              { field: 'role', operator: 'equals', value: 'admin' },
              { field: 'role', operator: 'equals', value: 'manager' },
            ],
          } as ConditionGroup,
        ],
      };
      const context = { status: 'active', role: 'viewer' };

      const result = service.evaluateConditionGroup(group, context);

      expect(result.matched).toBe(false);
      // The nested OR group's reason ("No OR conditions matched") gets spread into the AND result
      expect(result.reason).toBe('No OR conditions matched');
    });

    it('should handle mixed conditions and nested groups together', () => {
      const group: ConditionGroup = {
        logic: 'OR',
        conditions: [
          { field: 'score', operator: 'greater_than', value: 90 },
          {
            logic: 'AND',
            conditions: [
              { field: 'score', operator: 'greater_than', value: 70 },
              { field: 'verified', operator: 'is_true' },
            ],
          } as ConditionGroup,
        ],
      };
      const context = { score: 80, verified: true };

      const result = service.evaluateConditionGroup(group, context);

      // First condition (score > 90) fails, but nested AND group passes
      expect(result.matched).toBe(true);
    });
  });

  // ==========================================================================
  // evaluateSingleCondition
  // ==========================================================================
  describe('evaluateSingleCondition', () => {
    it('should return EvaluationResult with all fields populated', () => {
      const condition: RuleCondition = { field: 'age', operator: 'equals', value: 25 };
      const context = { age: 25 };

      const result = service.evaluateSingleCondition(condition, context);

      expect(result).toEqual({
        matched: true,
        field: 'age',
        operator: 'equals',
        actualValue: 25,
        expectedValue: 25,
        reason: expect.any(String),
      });
    });

    it('should return matched: true with reason including field and value when condition matches', () => {
      const condition: RuleCondition = { field: 'status', operator: 'equals', value: 'active' };
      const context = { status: 'active' };

      const result = service.evaluateSingleCondition(condition, context);

      expect(result.matched).toBe(true);
      expect(result.reason).toContain('status');
      expect(result.reason).toContain('active');
    });

    it('should return matched: false when condition does not match', () => {
      const condition: RuleCondition = { field: 'age', operator: 'greater_than', value: 30 };
      const context = { age: 20 };

      const result = service.evaluateSingleCondition(condition, context);

      expect(result.matched).toBe(false);
      expect(result.reason).toContain('failed');
    });

    it('should use getValueByPath for nested field resolution', () => {
      const condition: RuleCondition = {
        field: 'checks.credit.data.score',
        operator: 'greater_than',
        value: 600,
      };
      const context = {
        checks: {
          credit: {
            data: { score: 750 },
          },
        },
      };

      const result = service.evaluateSingleCondition(condition, context);

      expect(result.matched).toBe(true);
      expect(result.actualValue).toBe(750);
      expect(result.expectedValue).toBe(600);
    });
  });

  // ==========================================================================
  // getValueByPath
  // ==========================================================================
  describe('getValueByPath', () => {
    it('should resolve a simple top-level path', () => {
      const result = service.getValueByPath({ name: 'John' }, 'name');
      expect(result).toBe('John');
    });

    it('should resolve a nested dot-notation path', () => {
      const obj = { a: { b: { c: 42 } } };
      const result = service.getValueByPath(obj, 'a.b.c');
      expect(result).toBe(42);
    });

    it('should return undefined for a missing path', () => {
      const result = service.getValueByPath({ name: 'John' }, 'age');
      expect(result).toBeUndefined();
    });

    it('should return undefined when null appears in the chain', () => {
      const obj = { a: null } as Record<string, unknown>;
      const result = service.getValueByPath(obj, 'a.b.c');
      expect(result).toBeUndefined();
    });

    it('should return undefined when a non-object appears in the chain', () => {
      const obj = { a: 'not-an-object' };
      const result = service.getValueByPath(obj, 'a.b.c');
      expect(result).toBeUndefined();
    });

    it('should handle single-level access correctly', () => {
      const obj = { key: [1, 2, 3] };
      const result = service.getValueByPath(obj, 'key');
      expect(result).toEqual([1, 2, 3]);
    });
  });

  // ==========================================================================
  // evaluateOperator (private — accessed via (service as any))
  // ==========================================================================
  describe('evaluateOperator (private)', () => {
    const evaluate = (operator: string, actual: unknown, expected: unknown): boolean => {
      return (service as any).evaluateOperator(operator, actual, expected);
    };

    // --- equals ---
    describe('equals operator', () => {
      it('should match identical values', () => {
        expect(evaluate('equals', 'hello', 'hello')).toBe(true);
      });

      it('should coerce number vs string', () => {
        expect(evaluate('equals', 42, '42')).toBe(true);
        expect(evaluate('equals', '42', 42)).toBe(true);
      });

      it('should match null == null and null == undefined', () => {
        expect(evaluate('equals', null, null)).toBe(true);
        expect(evaluate('equals', null, undefined)).toBe(true);
        expect(evaluate('equals', undefined, null)).toBe(true);
      });

      it('should coerce boolean vs string', () => {
        expect(evaluate('equals', true, 'true')).toBe(true);
        expect(evaluate('equals', 'true', true)).toBe(true);
        expect(evaluate('equals', false, 'false')).toBe(true);
      });
    });

    // --- not_equals ---
    describe('not_equals operator', () => {
      it('should return true for different values', () => {
        expect(evaluate('not_equals', 'a', 'b')).toBe(true);
        expect(evaluate('not_equals', 1, 2)).toBe(true);
      });
    });

    // --- greater_than ---
    describe('greater_than operator', () => {
      it('should compare numbers correctly', () => {
        expect(evaluate('greater_than', 10, 5)).toBe(true);
        expect(evaluate('greater_than', 5, 10)).toBe(false);
      });

      it('should handle string numbers', () => {
        expect(evaluate('greater_than', '100', '50')).toBe(true);
      });
    });

    // --- greater_than_or_equals ---
    describe('greater_than_or_equals operator', () => {
      it('should match when equal', () => {
        expect(evaluate('greater_than_or_equals', 10, 10)).toBe(true);
      });

      it('should match when greater', () => {
        expect(evaluate('greater_than_or_equals', 15, 10)).toBe(true);
      });
    });

    // --- less_than ---
    describe('less_than operator', () => {
      it('should compare numbers correctly', () => {
        expect(evaluate('less_than', 3, 10)).toBe(true);
        expect(evaluate('less_than', 10, 3)).toBe(false);
      });
    });

    // --- less_than_or_equals ---
    describe('less_than_or_equals operator', () => {
      it('should match when equal or less', () => {
        expect(evaluate('less_than_or_equals', 10, 10)).toBe(true);
        expect(evaluate('less_than_or_equals', 5, 10)).toBe(true);
        expect(evaluate('less_than_or_equals', 15, 10)).toBe(false);
      });
    });

    // --- contains ---
    describe('contains operator', () => {
      it('should find substring (case insensitive)', () => {
        expect(evaluate('contains', 'Hello World', 'hello')).toBe(true);
        expect(evaluate('contains', 'Hello World', 'WORLD')).toBe(true);
      });

      it('should check if array contains value', () => {
        expect(evaluate('contains', ['a', 'b', 'c'], 'b')).toBe(true);
        expect(evaluate('contains', ['a', 'b', 'c'], 'd')).toBe(false);
      });
    });

    // --- not_contains ---
    describe('not_contains operator', () => {
      it('should return true when substring is not found', () => {
        expect(evaluate('not_contains', 'Hello World', 'xyz')).toBe(true);
        expect(evaluate('not_contains', 'Hello World', 'hello')).toBe(false);
      });
    });

    // --- in_list ---
    describe('in_list operator', () => {
      it('should return true when value is in the expected array', () => {
        expect(evaluate('in_list', 'active', ['active', 'pending', 'banned'])).toBe(true);
      });

      it('should return false when value is not in the expected array', () => {
        expect(evaluate('in_list', 'deleted', ['active', 'pending', 'banned'])).toBe(false);
      });
    });

    // --- not_in_list ---
    describe('not_in_list operator', () => {
      it('should return true when value is not in the expected array', () => {
        expect(evaluate('not_in_list', 'deleted', ['active', 'pending'])).toBe(true);
      });
    });

    // --- is_true ---
    describe('is_true operator', () => {
      it('should match boolean true, string "true", and number 1', () => {
        expect(evaluate('is_true', true, undefined)).toBe(true);
        expect(evaluate('is_true', 'true', undefined)).toBe(true);
        expect(evaluate('is_true', 1, undefined)).toBe(true);
        expect(evaluate('is_true', false, undefined)).toBe(false);
      });
    });

    // --- is_false ---
    describe('is_false operator', () => {
      it('should match boolean false, string "false", and number 0', () => {
        expect(evaluate('is_false', false, undefined)).toBe(true);
        expect(evaluate('is_false', 'false', undefined)).toBe(true);
        expect(evaluate('is_false', 0, undefined)).toBe(true);
        expect(evaluate('is_false', true, undefined)).toBe(false);
      });
    });

    // --- is_null ---
    describe('is_null operator', () => {
      it('should match null, undefined, and empty string', () => {
        expect(evaluate('is_null', null, undefined)).toBe(true);
        expect(evaluate('is_null', undefined, undefined)).toBe(true);
        expect(evaluate('is_null', '', undefined)).toBe(true);
        expect(evaluate('is_null', 'something', undefined)).toBe(false);
      });
    });

    // --- is_not_null ---
    describe('is_not_null operator', () => {
      it('should match non-null, non-undefined, non-empty values', () => {
        expect(evaluate('is_not_null', 'text', undefined)).toBe(true);
        expect(evaluate('is_not_null', 0, undefined)).toBe(true);
        expect(evaluate('is_not_null', null, undefined)).toBe(false);
        expect(evaluate('is_not_null', '', undefined)).toBe(false);
      });
    });

    // --- regex ---
    describe('regex operator', () => {
      it('should match a valid regex pattern', () => {
        expect(evaluate('regex', 'abc123', '^[a-z]+\\d+$')).toBe(true);
        expect(evaluate('regex', '123abc', '^[a-z]+\\d+$')).toBe(false);
      });

      it('should return false for an invalid regex pattern', () => {
        expect(evaluate('regex', 'test', '[')).toBe(false);
      });
    });

    // --- unknown operator ---
    describe('unknown operator', () => {
      it('should return false for an unrecognized operator', () => {
        expect(evaluate('banana_compare', 1, 2)).toBe(false);
      });
    });
  });

  // ==========================================================================
  // isConditionGroup (private)
  // ==========================================================================
  describe('isConditionGroup (private)', () => {
    const isGroup = (obj: unknown): boolean => {
      return (service as any).isConditionGroup(obj);
    };

    it('should return true for an object with logic and conditions properties', () => {
      expect(isGroup({ logic: 'AND', conditions: [] })).toBe(true);
      expect(isGroup({ logic: 'OR', conditions: [{ field: 'x', operator: 'equals', value: 1 }] })).toBe(true);
    });

    it('should return false for objects without those properties', () => {
      expect(isGroup({ field: 'age', operator: 'equals', value: 25 })).toBe(false);
      expect(isGroup(null)).toBe(false);
      expect(isGroup({ logic: 'AND' })).toBe(false);
      expect(isGroup({ conditions: [] })).toBe(false);
    });
  });
});
