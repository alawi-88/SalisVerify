/**
 * Rule Utility Functions
 * Helper functions for rule building, evaluation, and description
 */

import { RuleField, StepRule, RuleCondition } from '@/lib/api';

/**
 * Generate sample values based on field type
 * Used to show example data to users building rules
 */
export function generateSampleValue(field: RuleField): unknown {
  switch (field.type) {
    case 'number':
      // Use common number patterns based on field name hints
      if (field.path.toLowerCase().includes('capital') || field.path.toLowerCase().includes('amount')) {
        return 500000;
      }
      if (field.path.toLowerCase().includes('latency') || field.path.toLowerCase().includes('ms')) {
        return 245;
      }
      if (field.path.toLowerCase().includes('count') || field.path.toLowerCase().includes('age')) {
        return 5;
      }
      return 100;
    case 'boolean':
      return true;
    case 'string':
      if (field.path.toLowerCase().includes('status')) {
        return 'active';
      }
      if (field.path.toLowerCase().includes('name')) {
        return 'نشط';
      }
      if (field.path.toLowerCase().includes('code')) {
        return 'SUCCESS';
      }
      if (field.path.toLowerCase().includes('number') || field.path.toLowerCase().includes('cr')) {
        return '7013995753';
      }
      return 'sample_value';
    case 'date':
      return new Date().toISOString().split('T')[0];
    case 'array':
      return ['item1', 'item2'];
    default:
      return 'value';
  }
}

/**
 * Generate human-readable description of a condition
 */
export function describeCondition(condition: RuleCondition, fields: RuleField[]): string {
  const field = fields.find(f => f.path === condition.field);
  const fieldLabel = field?.label || condition.field;
  const operator = condition.operator;
  const value = condition.value;

  switch (operator) {
    case 'equals':
      return `${fieldLabel} equals ${JSON.stringify(value)}`;
    case 'not_equals':
      return `${fieldLabel} does not equal ${JSON.stringify(value)}`;
    case 'greater_than':
      return `${fieldLabel} is greater than ${value}`;
    case 'greater_than_or_equals':
      return `${fieldLabel} is at least ${value}`;
    case 'less_than':
      return `${fieldLabel} is less than ${value}`;
    case 'less_than_or_equals':
      return `${fieldLabel} is at most ${value}`;
    case 'contains':
      return `${fieldLabel} contains "${value}"`;
    case 'not_contains':
      return `${fieldLabel} does not contain "${value}"`;
    case 'in_list':
      return `${fieldLabel} is one of [${Array.isArray(value) ? value.join(', ') : value}]`;
    case 'not_in_list':
      return `${fieldLabel} is not one of [${Array.isArray(value) ? value.join(', ') : value}]`;
    case 'is_true':
      return `${fieldLabel} is true/yes`;
    case 'is_false':
      return `${fieldLabel} is false/no`;
    case 'is_null':
      return `${fieldLabel} is missing/not set`;
    case 'is_not_null':
      return `${fieldLabel} has a value`;
    case 'is_empty':
      return `${fieldLabel} is empty`;
    case 'is_not_empty':
      return `${fieldLabel} is not empty`;
    case 'starts_with':
      return `${fieldLabel} starts with "${value}"`;
    case 'ends_with':
      return `${fieldLabel} ends with "${value}"`;
    case 'between':
      return `${fieldLabel} is between ${Array.isArray(value) ? value.join(' and ') : value}`;
    case 'regex':
      return `${fieldLabel} matches pattern "${value}"`;
    default:
      return `${fieldLabel} ${operator} ${JSON.stringify(value)}`;
  }
}

/**
 * Generate full rule description in natural language
 */
export function describeRule(rule: StepRule, fields: RuleField[]): string {
  if (rule.conditions.conditions.length === 0) {
    return 'No conditions defined';
  }

  const logic = rule.conditions.logic === 'AND' ? ' AND ' : ' OR ';
  const conditions = rule.conditions.conditions
    .map(c => describeCondition(c as RuleCondition, fields))
    .join(logic);

  const decision = rule.action.decision.toUpperCase();
  const reason = rule.action.reason ? ` with reason "${rule.action.reason}"` : '';

  return `When ${conditions} → ${decision}${reason}`;
}

/**
 * Get default value for a given field type
 */
export function getDefaultValue(fieldType: string): unknown {
  switch (fieldType) {
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'date':
      return ''; // Date fields use string comparison
    case 'array':
      return []; // Array fields
    default:
      return '';
  }
}

/**
 * Get CSS color classes for a decision type
 */
export function getDecisionColor(decision: string): string {
  switch (decision) {
    case 'deny': return 'text-red-400 bg-red-500/10 border-red-500/30';
    case 'review': return 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30';
    case 'continue': return 'text-green-400 bg-green-500/10 border-green-500/30';
    default: return 'text-slate-400 bg-slate-500/10 border-slate-500/30';
  }
}

/**
 * Get stronger left border color for rule cards
 */
export function getDecisionBorderColor(decision: string): string {
  switch (decision) {
    case 'deny': return 'border-l-red-500';
    case 'review': return 'border-l-yellow-500';
    case 'continue': return 'border-l-green-500';
    default: return 'border-l-slate-500';
  }
}
