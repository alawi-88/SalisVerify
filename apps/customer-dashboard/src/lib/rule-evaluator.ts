/**
 * Frontend Rule Evaluator
 *
 * Evaluates rules against sample data for instant testing in the UI.
 * This is a pure frontend implementation that mirrors the backend logic
 * but with better type safety and debugging capabilities.
 */

// ============================================
// Types
// ============================================

export interface RuleCondition {
  field: string;
  operator: string;
  value?: unknown;
}

export interface ConditionGroup {
  logic: 'AND' | 'OR';
  conditions: (RuleCondition | ConditionGroup)[];
}

export interface StepRule {
  id: string;
  name: string;
  priority?: number;
  conditions: ConditionGroup;
  action: {
    decision: 'continue' | 'deny' | 'review';
    reason?: string;
    stopProcessing?: boolean;
  };
}

export interface RuleTestResult {
  ruleId: string;
  ruleName: string;
  matched: boolean;
  decision?: string;
  reason?: string;
  conditionResults: ConditionResult[];
}

export interface ConditionResult {
  field: string;
  operator: string;
  expectedValue: unknown;
  actualValue: unknown;
  matched: boolean;
  error?: string;
}

export interface RuleCardTestResult {
  matched: boolean;
  actualValue: unknown;
  expectedValue: unknown;
  operator: string;
  fieldPath: string;
  outcome: string; // 'verified', 'not_verified', etc.
}

// ============================================
// Field Path Resolution
// ============================================

/**
 * Get value from nested object using dot notation path.
 *
 * Supports paths like:
 * - "crNumber" (looks at root)
 * - "step.data.crNumber" (nested path)
 * - "parties[0].name" (array access)
 */
export function getValueByPath(obj: Record<string, unknown>, path: string): unknown {
  if (!path || !obj) return undefined;

  // Handle array bracket notation: "items[0].name" -> "items.0.name"
  const normalizedPath = path.replace(/\[(\d+)\]/g, '.$1');
  const parts = normalizedPath.split('.');

  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return undefined;
    }

    if (typeof current !== 'object') {
      return undefined;
    }

    current = (current as Record<string, unknown>)[part];
  }

  return current;
}

/**
 * Smart field path resolution for different context types.
 *
 * For UI rule testing, we have flat sample response data.
 * For backend, data might be under "step.data" or at root.
 */
export function resolveFieldValue(
  data: Record<string, unknown>,
  fieldPath: string
): unknown {
  if (!data || !fieldPath) return undefined;

  // Strategy 1: Try the exact path as given
  let value = getValueByPath(data, fieldPath);
  if (value !== undefined) {
    return value;
  }

  // Strategy 2: If path starts with "step.data.", try without that prefix
  // This handles flat sample responses where data is at root level
  if (fieldPath.startsWith('step.data.')) {
    const fieldName = fieldPath.replace('step.data.', '');
    value = getValueByPath(data, fieldName);
    if (value !== undefined) {
      return value;
    }
  }

  // Strategy 3: If path starts with "step.", try without "step." prefix
  // This handles cases like step.status where status might be at root
  if (fieldPath.startsWith('step.')) {
    const withoutStep = fieldPath.replace('step.', '');
    value = getValueByPath(data, withoutStep);
    if (value !== undefined) {
      return value;
    }
  }

  // Strategy 4: Try wrapping in step.data (for simple field names)
  if (!fieldPath.includes('.')) {
    value = getValueByPath(data, `step.data.${fieldPath}`);
    if (value !== undefined) {
      return value;
    }
  }

  return undefined;
}

// ============================================
// Value Comparison Operators
// ============================================

/**
 * Compare two values for equality with sensible type coercion.
 *
 * Rules:
 * - Exact match always wins (a === b)
 * - Numbers compared as numbers
 * - Strings compared as strings (case-sensitive)
 * - String-number comparison: coerce only if both look like numbers
 */
export function compareEquals(actual: unknown, expected: unknown): boolean {
  // Exact match
  if (actual === expected) return true;

  // Both null/undefined
  if ((actual === null || actual === undefined) && (expected === null || expected === undefined)) {
    return true;
  }

  // One is null/undefined, other is not
  if (actual === null || actual === undefined || expected === null || expected === undefined) {
    return false;
  }

  // Number comparison with type coercion
  if (typeof actual === 'number' && typeof expected === 'string') {
    const parsedExpected = parseFloat(expected);
    if (!isNaN(parsedExpected)) {
      return actual === parsedExpected;
    }
  }

  if (typeof actual === 'string' && typeof expected === 'number') {
    const parsedActual = parseFloat(actual);
    if (!isNaN(parsedActual)) {
      return parsedActual === expected;
    }
  }

  // Both strings that look like numbers - compare as numbers
  if (typeof actual === 'string' && typeof expected === 'string') {
    const numActual = parseFloat(actual);
    const numExpected = parseFloat(expected);
    if (!isNaN(numActual) && !isNaN(numExpected) && actual.trim() !== '' && expected.trim() !== '') {
      return numActual === numExpected;
    }
    // Otherwise compare as strings
    return actual === expected;
  }

  // Boolean comparison
  if (typeof actual === 'boolean' || typeof expected === 'boolean') {
    const boolActual = actual === true || actual === 'true' || actual === 1;
    const boolExpected = expected === true || expected === 'true' || expected === 1;
    return boolActual === boolExpected;
  }

  // Fallback to string comparison
  return String(actual) === String(expected);
}

/**
 * Numeric comparison with proper type handling.
 */
function compareNumeric(actual: unknown, expected: unknown, comparator: (a: number, b: number) => boolean): boolean {
  const numActual = typeof actual === 'number' ? actual : parseFloat(String(actual));
  const numExpected = typeof expected === 'number' ? expected : parseFloat(String(expected));

  if (isNaN(numActual) || isNaN(numExpected)) {
    return false;
  }

  return comparator(numActual, numExpected);
}

// ============================================
// Condition Evaluation
// ============================================

/**
 * Evaluate a single condition against data.
 */
export function evaluateCondition(
  condition: RuleCondition,
  data: Record<string, unknown>
): ConditionResult {
  const actualValue = resolveFieldValue(data, condition.field);
  const expectedValue = condition.value;
  const operator = condition.operator;

  let matched = false;
  let error: string | undefined;

  try {
    switch (operator) {
      case 'equals':
        matched = compareEquals(actualValue, expectedValue);
        break;

      case 'not_equals':
        matched = !compareEquals(actualValue, expectedValue);
        break;

      case 'greater_than':
        matched = compareNumeric(actualValue, expectedValue, (a, b) => a > b);
        break;

      case 'greater_than_or_equals':
        matched = compareNumeric(actualValue, expectedValue, (a, b) => a >= b);
        break;

      case 'less_than':
        matched = compareNumeric(actualValue, expectedValue, (a, b) => a < b);
        break;

      case 'less_than_or_equals':
        matched = compareNumeric(actualValue, expectedValue, (a, b) => a <= b);
        break;

      case 'contains':
        if (Array.isArray(actualValue)) {
          matched = actualValue.some(item => compareEquals(item, expectedValue));
        } else if (typeof actualValue === 'string' && (typeof expectedValue === 'string' || typeof expectedValue === 'number')) {
          matched = actualValue.toLowerCase().includes(String(expectedValue).toLowerCase());
        } else {
          matched = false;
        }
        break;

      case 'not_contains':
        if (Array.isArray(actualValue)) {
          matched = !actualValue.some(item => compareEquals(item, expectedValue));
        } else if (typeof actualValue === 'string' && (typeof expectedValue === 'string' || typeof expectedValue === 'number')) {
          matched = !actualValue.toLowerCase().includes(String(expectedValue).toLowerCase());
        } else {
          matched = true;
        }
        break;

      case 'in_list':
        if (Array.isArray(expectedValue)) {
          matched = expectedValue.some(item => compareEquals(actualValue, item));
        } else {
          matched = false;
          error = 'in_list operator requires an array value';
        }
        break;

      case 'not_in_list':
        if (Array.isArray(expectedValue)) {
          matched = !expectedValue.some(item => compareEquals(actualValue, item));
        } else {
          matched = true;
        }
        break;

      case 'is_true':
        matched = actualValue === true || actualValue === 'true' || actualValue === 1;
        break;

      case 'is_false':
        matched = actualValue === false || actualValue === 'false' || actualValue === 0;
        break;

      case 'is_null':
      case 'is_empty':
        matched = actualValue === null || actualValue === undefined || actualValue === '';
        break;

      case 'is_not_null':
      case 'is_not_empty':
        matched = actualValue !== null && actualValue !== undefined && actualValue !== '';
        break;

      case 'regex':
        try {
          if (typeof expectedValue === 'string') {
            const regex = new RegExp(expectedValue);
            matched = regex.test(String(actualValue ?? ''));
          } else {
            matched = false;
            error = 'regex operator requires a string pattern';
          }
        } catch (e) {
          matched = false;
          error = `Invalid regex pattern: ${expectedValue}`;
        }
        break;

      case 'starts_with':
        matched = typeof actualValue === 'string' &&
                  typeof expectedValue === 'string' &&
                  actualValue.toLowerCase().startsWith(expectedValue.toLowerCase());
        break;

      case 'ends_with':
        matched = typeof actualValue === 'string' &&
                  typeof expectedValue === 'string' &&
                  actualValue.toLowerCase().endsWith(expectedValue.toLowerCase());
        break;

      default:
        matched = false;
        error = `Unknown operator: ${operator}`;
    }
  } catch (e) {
    matched = false;
    error = `Evaluation error: ${e instanceof Error ? e.message : String(e)}`;
  }

  return {
    field: condition.field,
    operator,
    expectedValue,
    actualValue,
    matched,
    error,
  };
}

/**
 * Check if an item is a ConditionGroup (has 'logic' property).
 */
function isConditionGroup(item: RuleCondition | ConditionGroup): item is ConditionGroup {
  return item && typeof item === 'object' && 'logic' in item;
}

/**
 * Evaluate a condition group (AND/OR logic).
 */
export function evaluateConditionGroup(
  group: ConditionGroup,
  data: Record<string, unknown>
): { matched: boolean; results: ConditionResult[] } {
  if (!group || !group.conditions || group.conditions.length === 0) {
    return { matched: false, results: [] };
  }

  const isAnd = group.logic === 'AND';
  const results: ConditionResult[] = [];

  for (const condition of group.conditions) {
    if (isConditionGroup(condition)) {
      const groupResult = evaluateConditionGroup(condition, data);
      results.push(...groupResult.results);

      // Short-circuit evaluation
      if (isAnd && !groupResult.matched) {
        return { matched: false, results };
      }
      if (!isAnd && groupResult.matched) {
        return { matched: true, results };
      }
    } else {
      const result = evaluateCondition(condition, data);
      results.push(result);

      // Short-circuit evaluation
      if (isAnd && !result.matched) {
        return { matched: false, results };
      }
      if (!isAnd && result.matched) {
        return { matched: true, results };
      }
    }
  }

  // AND: all passed, OR: none passed
  return { matched: isAnd, results };
}

// ============================================
// Full Rule Evaluation
// ============================================

/**
 * Evaluate a single rule against data.
 */
export function evaluateRule(
  rule: StepRule,
  data: Record<string, unknown>
): RuleTestResult {
  const { matched, results } = evaluateConditionGroup(rule.conditions, data);

  return {
    ruleId: rule.id,
    ruleName: rule.name,
    matched,
    decision: matched ? rule.action.decision : undefined,
    reason: matched ? rule.action.reason : undefined,
    conditionResults: results,
  };
}

/**
 * Evaluate all rules in priority order and return the first matching result.
 */
export function evaluateRules(
  rules: StepRule[],
  data: Record<string, unknown>
): {
  matchedRule: RuleTestResult | null;
  allResults: RuleTestResult[];
  finalDecision: string | null;
} {
  // Sort by priority (lower number = higher priority)
  const sortedRules = [...rules].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));

  const allResults: RuleTestResult[] = [];
  let matchedRule: RuleTestResult | null = null;

  for (const rule of sortedRules) {
    const result = evaluateRule(rule, data);
    allResults.push(result);

    if (result.matched && !matchedRule) {
      matchedRule = result;
      // Continue evaluating to show all results, but we have our answer
    }
  }

  return {
    matchedRule,
    allResults,
    finalDecision: matchedRule?.decision ?? null,
  };
}

// ============================================
// RuleCard Testing (for Simple Mode UI)
// ============================================

export interface RuleCard {
  id: string;
  fieldPath: string;
  fieldLabel: string;
  operator: string;
  value?: unknown;
  thenOutcome: string;
  elseOutcome: string;
}

/**
 * Evaluate a RuleCard (Simple Mode) against sample data.
 * Returns which outcome would apply (THEN or ELSE).
 */
export function evaluateRuleCard(
  card: RuleCard,
  sampleData: Record<string, unknown>
): RuleCardTestResult {
  const condition: RuleCondition = {
    field: card.fieldPath,
    operator: card.operator,
    value: card.value,
  };

  const result = evaluateCondition(condition, sampleData);

  return {
    matched: result.matched,
    actualValue: result.actualValue,
    expectedValue: result.expectedValue,
    operator: card.operator,
    fieldPath: card.fieldPath,
    outcome: result.matched ? card.thenOutcome : card.elseOutcome,
  };
}

// ============================================
// Debug Utilities
// ============================================

/**
 * Generate a human-readable explanation of a condition result.
 */
export function explainConditionResult(result: ConditionResult): string {
  const { field, operator, expectedValue, actualValue, matched, error } = result;

  if (error) {
    return `❌ Error evaluating "${field}": ${error}`;
  }

  const actualStr = actualValue === undefined ? 'undefined' : JSON.stringify(actualValue);
  const expectedStr = expectedValue === undefined ? '(none)' : JSON.stringify(expectedValue);

  const operatorExplanations: Record<string, (actual: string, expected: string) => string> = {
    equals: (a, e) => `"${field}" (${a}) equals ${e}`,
    not_equals: (a, e) => `"${field}" (${a}) does not equal ${e}`,
    greater_than: (a, e) => `"${field}" (${a}) is greater than ${e}`,
    less_than: (a, e) => `"${field}" (${a}) is less than ${e}`,
    contains: (a, e) => `"${field}" (${a}) contains ${e}`,
    in_list: (a, e) => `"${field}" (${a}) is in list ${e}`,
    is_true: (a) => `"${field}" (${a}) is true`,
    is_false: (a) => `"${field}" (${a}) is false`,
    is_null: (a) => `"${field}" (${a}) is null/empty`,
    is_not_null: (a) => `"${field}" (${a}) is not null/empty`,
  };

  const explain = operatorExplanations[operator] || ((a, e) => `"${field}" ${operator} ${e} (actual: ${a})`);
  const explanation = explain(actualStr, expectedStr);

  return `${matched ? '✓' : '✗'} ${explanation}`;
}
