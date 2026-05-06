/**
 * Rule Card Transform - Converts between UI cards and backend StepRule format
 */

import { StepRule, RuleCondition, RuleField } from './api';
import { OutcomeType, getOutcome, getOutcomeByDecision, outcomeToAction } from './rule-outcomes';

// UI-friendly card type for Simple Mode
export interface RuleCard {
  id: string;
  fieldPath: string;
  fieldLabel: string;
  fieldDescription?: string;
  fieldType: string;
  hasCondition: boolean;      // Some cards are just THEN/ELSE without IF condition
  operator?: string;
  value?: unknown;
  thenOutcome: OutcomeType;
  elseOutcome: OutcomeType;
}

// Convert a single card to backend StepRule format
// Returns 1-2 rules (one for THEN case, optionally one for ELSE case)
export function cardToRules(card: RuleCard, basePriority: number): StepRule[] {
  const rules: StepRule[] = [];
  const thenAction = outcomeToAction(card.thenOutcome, `${card.fieldLabel} condition matched`);
  const elseAction = outcomeToAction(card.elseOutcome, `${card.fieldLabel} condition not matched`);

  if (card.hasCondition && card.operator) {
    // THEN rule - when condition matches
    rules.push({
      id: `${card.id}_then`,
      name: `${card.fieldLabel} - ${getOutcome(card.thenOutcome).label}`,
      priority: basePriority,
      conditions: {
        logic: 'AND',
        conditions: [{
          field: card.fieldPath,
          operator: card.operator,
          value: card.value,
        }],
      },
      action: thenAction,
    });

    // ELSE rule - when condition doesn't match (negate the operator)
    const negatedOp = negateOperator(card.operator);
    if (negatedOp && card.elseOutcome !== card.thenOutcome) {
      rules.push({
        id: `${card.id}_else`,
        name: `${card.fieldLabel} - ${getOutcome(card.elseOutcome).label}`,
        priority: basePriority + 1,
        conditions: {
          logic: 'AND',
          conditions: [{
            field: card.fieldPath,
            operator: negatedOp,
            value: card.value,
          }],
        },
        action: elseAction,
      });
    }
  } else {
    // No condition - just a field-level decision (e.g., "if this field exists")
    rules.push({
      id: card.id,
      name: card.fieldLabel,
      priority: basePriority,
      conditions: {
        logic: 'AND',
        conditions: [{
          field: card.fieldPath,
          operator: 'is_not_null',
          value: null,
        }],
      },
      action: thenAction,
    });
  }

  return rules;
}

// Convert all cards to rules
export function cardsToRules(cards: RuleCard[]): StepRule[] {
  const allRules: StepRule[] = [];
  let priority = 1;

  for (const card of cards) {
    const cardRules = cardToRules(card, priority);
    allRules.push(...cardRules);
    priority += cardRules.length;
  }

  return allRules;
}

// Convert backend rules to UI cards (for editing existing workflows)
// Groups rules by field path to create ONE card per field with THEN/ELSE outcomes
export function rulesToCards(rules: StepRule[], fields: RuleField[]): RuleCard[] {
  // Step 1: Group rules by field path
  const rulesByField = new Map<string, StepRule[]>();

  for (const rule of rules) {
    // Only process simple rules (single condition)
    if (rule.conditions.conditions.length !== 1) continue;

    const condition = rule.conditions.conditions[0] as RuleCondition;
    const fieldPath = condition.field;

    if (!rulesByField.has(fieldPath)) {
      rulesByField.set(fieldPath, []);
    }
    rulesByField.get(fieldPath)!.push(rule);
  }

  // Step 2: Create one card per field, merging THEN/ELSE
  const cards: RuleCard[] = [];

  for (const [fieldPath, fieldRules] of Array.from(rulesByField.entries())) {
    const field = fields.find(f => f.path === fieldPath);

    // Sort by priority - lower priority = evaluated first = THEN
    const sorted = [...fieldRules].sort((a, b) => (a.priority || 0) - (b.priority || 0));
    const primaryRule = sorted[0];
    const secondaryRule = sorted[1]; // ELSE rule if exists

    const primaryCondition = primaryRule.conditions.conditions[0] as RuleCondition;

    // Detect boolean type from value if field type is unknown
    let fieldType = field?.type || 'string';
    if (fieldType === 'string' && (primaryCondition.value === true || primaryCondition.value === false)) {
      fieldType = 'boolean';
    }

    // Convert boolean equals to is_true/is_false for cleaner UI
    let operator = primaryCondition.operator;
    let value = primaryCondition.value;

    if (fieldType === 'boolean' && operator === 'equals') {
      operator = value === true ? 'is_true' : 'is_false';
      value = undefined; // is_true/is_false don't need values
    }

    // Determine outcomes
    const thenOutcome = getOutcomeByDecision(
      primaryRule.action.decision,
      primaryRule.action.stopProcessing
    );

    // Use secondary rule's outcome for ELSE, or default to 'verified' if no secondary
    let elseOutcome = getOutcomeByDecision('continue', false); // Default to 'verified'
    if (secondaryRule) {
      elseOutcome = getOutcomeByDecision(
        secondaryRule.action.decision,
        secondaryRule.action.stopProcessing
      );
    }

    cards.push({
      id: primaryRule.id.replace('_then', '').replace('_else', ''),
      fieldPath,
      fieldLabel: field?.label || formatFieldPath(fieldPath),
      fieldDescription: field?.description,
      fieldType,
      hasCondition: true,
      operator,
      value,
      thenOutcome: thenOutcome.value,
      elseOutcome: elseOutcome.value,
    });
  }

  return cards;
}

// Check if rules can be represented as cards (simple enough for Simple Mode)
export function canShowAsCards(rules: StepRule[]): boolean {
  if (rules.length === 0) return true;

  for (const rule of rules) {
    // Check for nested condition groups (not supported in Simple Mode)
    if (rule.conditions.conditions.some(c => 'logic' in c)) {
      return false;
    }

    // Check for multiple conditions with OR logic
    if (rule.conditions.logic === 'OR' && rule.conditions.conditions.length > 1) {
      return false;
    }

    // Check for more than 2 conditions (too complex for a single card)
    if (rule.conditions.conditions.length > 2) {
      return false;
    }
  }

  return true;
}

// Helper: Format a field path to be readable
// "step.data.capital.stockCapital.cashCapital" → "Cash Capital"
function formatFieldPath(path: string): string {
  // Extract last segment: "step.data.foo.barBaz" → "barBaz"
  const lastSegment = path.split('.').pop() || path;
  // Convert camelCase to Title Case: "barBaz" → "Bar Baz"
  return lastSegment
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, str => str.toUpperCase())
    .trim();
}

// Helper: Negate an operator for ELSE logic
function negateOperator(operator: string): string | null {
  const negations: Record<string, string> = {
    'equals': 'not_equals',
    'not_equals': 'equals',
    'greater_than': 'less_than_or_equals',
    'less_than': 'greater_than_or_equals',
    'greater_than_or_equals': 'less_than',
    'less_than_or_equals': 'greater_than',
    'contains': 'not_contains',
    'not_contains': 'contains',
    'in_list': 'not_in_list',
    'not_in_list': 'in_list',
    'is_true': 'is_false',
    'is_false': 'is_true',
    'is_null': 'is_not_null',
    'is_not_null': 'is_null',
    'is_empty': 'is_not_empty',
    'is_not_empty': 'is_empty',
  };

  return negations[operator] || null;
}

// Create an empty card for a field
export function createEmptyCard(field: RuleField): RuleCard {
  return {
    id: `card_${Date.now()}`,
    fieldPath: field.path,
    fieldLabel: field.label,
    fieldDescription: field.description,
    fieldType: field.type,
    hasCondition: field.type !== 'boolean', // Booleans don't need explicit condition
    operator: getDefaultOperator(field.type),
    value: getDefaultValue(field.type),
    thenOutcome: 'verified',
    elseOutcome: 'view_only',
  };
}

// Get default operator for field type
function getDefaultOperator(fieldType: string): string {
  switch (fieldType) {
    case 'boolean':
      return 'is_true';
    case 'number':
      return 'greater_than_or_equals';
    case 'array':
      return 'is_not_empty';
    default:
      return 'equals';
  }
}

// Get default value for field type
function getDefaultValue(fieldType: string): unknown {
  switch (fieldType) {
    case 'number':
      return 1;
    case 'boolean':
      return true;
    case 'array':
      return [];
    default:
      return '';
  }
}
