import { Injectable, Logger } from '@nestjs/common';
import { RuleOperator } from '@salis/shared';

export interface RuleCondition {
  field: string;
  operator: string;
  value?: unknown;
}

export interface ConditionGroup {
  logic: 'AND' | 'OR';
  conditions: (RuleCondition | ConditionGroup)[];
}

export interface EvaluationResult {
  matched: boolean;
  field?: string;
  operator?: string;
  actualValue?: unknown;
  expectedValue?: unknown;
  reason?: string;
}

@Injectable()
export class RuleEvaluatorService {
  private readonly logger = new Logger(RuleEvaluatorService.name);

  /**
   * Evaluate a condition group against the execution context
   */
  evaluateConditionGroup(conditionGroup: ConditionGroup, context: Record<string, unknown>): EvaluationResult {
    const { logic, conditions } = conditionGroup;

    if (!conditions || conditions.length === 0) {
      return { matched: true, reason: 'Empty condition group matches by default' };
    }

    const results: EvaluationResult[] = [];

    for (const condition of conditions) {
      let result: EvaluationResult;

      if (this.isConditionGroup(condition)) {
        // Nested condition group
        result = this.evaluateConditionGroup(condition as ConditionGroup, context);
      } else {
        // Single condition
        result = this.evaluateSingleCondition(condition as RuleCondition, context);
      }

      results.push(result);

      // Short-circuit evaluation
      if (logic === 'AND' && !result.matched) {
        return {
          matched: false,
          reason: `AND condition failed: ${result.reason || `${result.field} ${result.operator} check failed`}`,
          ...result
        };
      }

      if (logic === 'OR' && result.matched) {
        return {
          matched: true,
          reason: `OR condition passed: ${result.reason || `${result.field} ${result.operator} check passed`}`,
          ...result
        };
      }
    }

    // All conditions evaluated
    if (logic === 'AND') {
      return { matched: true, reason: 'All AND conditions passed' };
    } else {
      return { matched: false, reason: 'No OR conditions matched' };
    }
  }

  /**
   * Evaluate a single condition
   */
  evaluateSingleCondition(condition: RuleCondition, context: Record<string, unknown>): EvaluationResult {
    const { field, operator, value } = condition;

    // Get the actual value from context using the field path
    const actualValue = this.getValueByPath(context, field);

    // Evaluate based on operator
    const matched = this.evaluateOperator(operator, actualValue, value);

    return {
      matched,
      field,
      operator,
      actualValue,
      expectedValue: value,
      reason: matched
        ? `${field} (${actualValue}) ${operator} ${value}`
        : `${field} (${actualValue}) failed ${operator} ${value}`
    };
  }

  /**
   * Get a value from a nested object using dot notation path
   * e.g., "checks.step_credit.data.creditScore" -> context.checks.step_credit.data.creditScore
   */
  getValueByPath(obj: Record<string, unknown>, path: string): unknown {
    const parts = path.split('.');
    let current: unknown = obj;

    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined;
      }

      if (typeof current === 'object') {
        current = (current as Record<string, unknown>)[part];
      } else {
        return undefined;
      }
    }

    return current;
  }

  /**
   * Evaluate a specific operator
   */
  private evaluateOperator(operator: string, actual: unknown, expected: unknown): boolean {
    switch (operator) {
      case 'equals':
        return this.equals(actual, expected);

      case 'not_equals':
        return !this.equals(actual, expected);

      case 'greater_than':
        return this.toNumber(actual) > this.toNumber(expected);

      case 'greater_than_or_equals':
        return this.toNumber(actual) >= this.toNumber(expected);

      case 'less_than':
        return this.toNumber(actual) < this.toNumber(expected);

      case 'less_than_or_equals':
        return this.toNumber(actual) <= this.toNumber(expected);

      case 'contains':
        return this.contains(actual, expected);

      case 'not_contains':
        return !this.contains(actual, expected);

      case 'in_list':
        return this.inList(actual, expected);

      case 'not_in_list':
        return !this.inList(actual, expected);

      case 'is_true':
        return actual === true || actual === 'true' || actual === 1;

      case 'is_false':
        return actual === false || actual === 'false' || actual === 0;

      case 'is_null':
        return actual === null || actual === undefined || actual === '';

      case 'is_not_null':
        return actual !== null && actual !== undefined && actual !== '';

      case 'regex':
        return this.matchesRegex(actual, expected);

      default:
        this.logger.warn(`Unknown operator: ${operator}, defaulting to false`);
        return false;
    }
  }

  private equals(a: unknown, b: unknown): boolean {
    // Handle null/undefined
    if (a === null || a === undefined) {
      return b === null || b === undefined;
    }

    // Type coercion for common cases
    if (typeof a === 'number' && typeof b === 'string') {
      return a === parseFloat(b);
    }
    if (typeof a === 'string' && typeof b === 'number') {
      return parseFloat(a) === b;
    }
    if (typeof a === 'boolean' && typeof b === 'string') {
      return a === (b === 'true');
    }
    if (typeof a === 'string' && typeof b === 'boolean') {
      return (a === 'true') === b;
    }

    return a === b;
  }

  private toNumber(value: unknown): number {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') return parseFloat(value) || 0;
    return 0;
  }

  private contains(actual: unknown, expected: unknown): boolean {
    if (typeof actual === 'string' && typeof expected === 'string') {
      return actual.toLowerCase().includes(expected.toLowerCase());
    }
    if (Array.isArray(actual)) {
      return actual.some(item => this.equals(item, expected));
    }
    return false;
  }

  private inList(actual: unknown, expected: unknown): boolean {
    if (!Array.isArray(expected)) {
      return false;
    }
    return expected.some(item => this.equals(actual, item));
  }

  private matchesRegex(actual: unknown, pattern: unknown): boolean {
    if (typeof actual !== 'string' || typeof pattern !== 'string') {
      return false;
    }
    try {
      const regex = new RegExp(pattern);
      return regex.test(actual);
    } catch {
      this.logger.warn(`Invalid regex pattern: ${pattern}`);
      return false;
    }
  }

  private isConditionGroup(obj: unknown): boolean {
    return obj !== null &&
           typeof obj === 'object' &&
           'logic' in obj &&
           'conditions' in obj;
  }
}
