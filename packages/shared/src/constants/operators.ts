/**
 * Unified Condition Operators
 *
 * Consolidates operator definitions from:
 * - StepRulesBuilder (workflow rules)
 * - PipelineBuilder (pipeline rules)
 * - DecisionRulesBuilder (form flow decision rules)
 * - RuleCard (simple mode rules)
 */

// Condition operator type
export type ConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'greater_than_or_equals'
  | 'less_than'
  | 'less_than_or_equals'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'in'
  | 'not_in'
  | 'in_list'
  | 'not_in_list'
  | 'exists'
  | 'not_exists'
  | 'is_null'
  | 'is_not_null'
  | 'is_empty'
  | 'is_not_empty'
  | 'is_true'
  | 'is_false'
  | 'is_error'
  | 'is_success'
  | 'is_past'
  | 'is_future'
  | 'within_days'
  | 'between'
  | 'count_equals'
  | 'count_greater_than'
  | 'count_less_than';

// Operator definition with metadata
export interface OperatorDefinition {
  value: ConditionOperator;
  label: string;
  shortLabel: string; // Compact label for tight UIs
  requiresValue: boolean;
  category: 'common' | 'advanced';
}

// Simple list for compact UIs (pipelines, decision rules)
export const CONDITION_OPERATORS: OperatorDefinition[] = [
  { value: 'equals', label: 'equals', shortLabel: '=', requiresValue: true, category: 'common' },
  { value: 'not_equals', label: 'does not equal', shortLabel: '!=', requiresValue: true, category: 'common' },
  { value: 'greater_than', label: 'is greater than', shortLabel: '>', requiresValue: true, category: 'common' },
  { value: 'greater_than_or_equals', label: 'is at least', shortLabel: '>=', requiresValue: true, category: 'advanced' },
  { value: 'less_than', label: 'is less than', shortLabel: '<', requiresValue: true, category: 'common' },
  { value: 'less_than_or_equals', label: 'is at most', shortLabel: '<=', requiresValue: true, category: 'advanced' },
  { value: 'contains', label: 'contains', shortLabel: 'contains', requiresValue: true, category: 'common' },
  { value: 'not_contains', label: 'does not contain', shortLabel: 'not contains', requiresValue: true, category: 'advanced' },
  { value: 'exists', label: 'exists', shortLabel: 'exists', requiresValue: false, category: 'advanced' },
  { value: 'not_exists', label: 'does not exist', shortLabel: 'not exists', requiresValue: false, category: 'advanced' },
  { value: 'is_error', label: 'is error', shortLabel: 'is error', requiresValue: false, category: 'advanced' },
  { value: 'is_success', label: 'is success', shortLabel: 'is success', requiresValue: false, category: 'advanced' },
  { value: 'in', label: 'is one of', shortLabel: 'in', requiresValue: true, category: 'advanced' },
  { value: 'not_in', label: 'is not one of', shortLabel: 'not in', requiresValue: true, category: 'advanced' },
];

// Type-aware operators for workflow rules
export const OPERATORS_BY_TYPE: Record<string, OperatorDefinition[]> = {
  number: [
    { value: 'equals', label: 'equals', shortLabel: '=', requiresValue: true, category: 'common' },
    { value: 'greater_than', label: 'is greater than', shortLabel: '>', requiresValue: true, category: 'common' },
    { value: 'less_than', label: 'is less than', shortLabel: '<', requiresValue: true, category: 'common' },
    { value: 'not_equals', label: 'does not equal', shortLabel: '!=', requiresValue: true, category: 'advanced' },
    { value: 'greater_than_or_equals', label: 'is at least', shortLabel: '>=', requiresValue: true, category: 'advanced' },
    { value: 'less_than_or_equals', label: 'is at most', shortLabel: '<=', requiresValue: true, category: 'advanced' },
    { value: 'between', label: 'is between', shortLabel: 'between', requiresValue: true, category: 'advanced' },
    { value: 'is_null', label: 'is missing', shortLabel: 'missing', requiresValue: false, category: 'advanced' },
    { value: 'is_not_null', label: 'has a value', shortLabel: 'has value', requiresValue: false, category: 'advanced' },
  ],
  string: [
    { value: 'equals', label: 'is exactly', shortLabel: '=', requiresValue: true, category: 'common' },
    { value: 'contains', label: 'contains', shortLabel: 'contains', requiresValue: true, category: 'common' },
    { value: 'in_list', label: 'is one of', shortLabel: 'in', requiresValue: true, category: 'common' },
    { value: 'not_equals', label: 'is not', shortLabel: '!=', requiresValue: true, category: 'advanced' },
    { value: 'not_contains', label: 'does not contain', shortLabel: 'not contains', requiresValue: true, category: 'advanced' },
    { value: 'starts_with', label: 'starts with', shortLabel: 'starts', requiresValue: true, category: 'advanced' },
    { value: 'ends_with', label: 'ends with', shortLabel: 'ends', requiresValue: true, category: 'advanced' },
    { value: 'not_in_list', label: 'is not one of', shortLabel: 'not in', requiresValue: true, category: 'advanced' },
    { value: 'is_empty', label: 'is empty', shortLabel: 'empty', requiresValue: false, category: 'advanced' },
    { value: 'is_not_empty', label: 'is not empty', shortLabel: 'not empty', requiresValue: false, category: 'advanced' },
    { value: 'is_null', label: 'is missing', shortLabel: 'missing', requiresValue: false, category: 'advanced' },
  ],
  boolean: [
    { value: 'is_true', label: 'is true / yes', shortLabel: 'true', requiresValue: false, category: 'common' },
    { value: 'is_false', label: 'is false / no', shortLabel: 'false', requiresValue: false, category: 'common' },
    { value: 'is_null', label: 'is not set', shortLabel: 'not set', requiresValue: false, category: 'advanced' },
  ],
  date: [
    { value: 'greater_than', label: 'is after', shortLabel: 'after', requiresValue: true, category: 'common' },
    { value: 'less_than', label: 'is before', shortLabel: 'before', requiresValue: true, category: 'common' },
    { value: 'equals', label: 'is on', shortLabel: 'on', requiresValue: true, category: 'common' },
    { value: 'not_equals', label: 'is not on', shortLabel: 'not on', requiresValue: true, category: 'advanced' },
    { value: 'greater_than_or_equals', label: 'is on or after', shortLabel: 'on/after', requiresValue: true, category: 'advanced' },
    { value: 'less_than_or_equals', label: 'is on or before', shortLabel: 'on/before', requiresValue: true, category: 'advanced' },
    { value: 'is_past', label: 'is in the past', shortLabel: 'past', requiresValue: false, category: 'advanced' },
    { value: 'is_future', label: 'is in the future', shortLabel: 'future', requiresValue: false, category: 'advanced' },
    { value: 'within_days', label: 'is within last X days', shortLabel: 'within days', requiresValue: true, category: 'advanced' },
    { value: 'is_null', label: 'is missing', shortLabel: 'missing', requiresValue: false, category: 'advanced' },
  ],
  array: [
    { value: 'contains', label: 'contains', shortLabel: 'contains', requiresValue: true, category: 'common' },
    { value: 'is_empty', label: 'is empty', shortLabel: 'empty', requiresValue: false, category: 'common' },
    { value: 'is_not_empty', label: 'has items', shortLabel: 'has items', requiresValue: false, category: 'common' },
    { value: 'not_contains', label: 'does not contain', shortLabel: 'not contains', requiresValue: true, category: 'advanced' },
    { value: 'count_equals', label: 'has exactly X items', shortLabel: 'count =', requiresValue: true, category: 'advanced' },
    { value: 'count_greater_than', label: 'has more than X items', shortLabel: 'count >', requiresValue: true, category: 'advanced' },
    { value: 'count_less_than', label: 'has fewer than X items', shortLabel: 'count <', requiresValue: true, category: 'advanced' },
  ],
  object: [
    { value: 'is_null', label: 'is missing', shortLabel: 'missing', requiresValue: false, category: 'common' },
    { value: 'is_not_null', label: 'exists', shortLabel: 'exists', requiresValue: false, category: 'common' },
  ],
};

// Simple operators for compact UIs (subset by type)
export const SIMPLE_OPERATORS_BY_TYPE: Record<string, OperatorDefinition[]> = {
  number: OPERATORS_BY_TYPE.number.filter(op => op.category === 'common'),
  string: OPERATORS_BY_TYPE.string.filter(op => op.category === 'common'),
  boolean: OPERATORS_BY_TYPE.boolean.filter(op => op.category === 'common'),
  date: OPERATORS_BY_TYPE.date.filter(op => op.category === 'common'),
  array: OPERATORS_BY_TYPE.array.filter(op => op.category === 'common'),
  object: OPERATORS_BY_TYPE.object.filter(op => op.category === 'common'),
};

// Helper: Check if operator requires a value
export function operatorRequiresValue(operator: ConditionOperator | string): boolean {
  const found = CONDITION_OPERATORS.find(op => op.value === operator);
  return found?.requiresValue ?? true;
}

// Helper: Get operators for a field type
export function getOperatorsForType(
  fieldType: string,
  includeAdvanced: boolean = true
): OperatorDefinition[] {
  const operators = OPERATORS_BY_TYPE[fieldType] || OPERATORS_BY_TYPE.string;
  return includeAdvanced
    ? operators
    : operators.filter(op => op.category === 'common');
}

// Helper: Get operator label by value
export function getOperatorLabel(operator: ConditionOperator | string, useShort: boolean = false): string {
  const found = CONDITION_OPERATORS.find(op => op.value === operator);
  return useShort ? (found?.shortLabel || operator) : (found?.label || operator);
}

// Human-readable operator labels for natural language preview
export const OPERATOR_LABELS: Record<string, string> = {
  equals: 'equals',
  not_equals: 'does not equal',
  greater_than: 'is greater than',
  greater_than_or_equals: 'is at least',
  less_than: 'is less than',
  less_than_or_equals: 'is at most',
  contains: 'contains',
  not_contains: 'does not contain',
  in_list: 'is one of',
  not_in_list: 'is not one of',
  in: 'is one of',
  not_in: 'is not one of',
  starts_with: 'starts with',
  ends_with: 'ends with',
  is_true: 'is true',
  is_false: 'is false',
  is_null: 'is missing',
  is_not_null: 'has a value',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
  exists: 'exists',
  not_exists: 'does not exist',
  is_error: 'had an error',
  is_success: 'was successful',
  is_past: 'is in the past',
  is_future: 'is in the future',
  between: 'is between',
  within_days: 'is within last X days',
  count_equals: 'has exactly',
  count_greater_than: 'has more than',
  count_less_than: 'has fewer than',
};
