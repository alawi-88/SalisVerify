import { FormFieldConfig, FieldVisibilityRule, VisibilityCondition } from './api';

/**
 * Evaluate a single visibility condition
 */
function evaluateCondition(
  operator: VisibilityCondition['operator'],
  actual: unknown,
  expected: unknown
): boolean {
  switch (operator) {
    case 'equals':
      return actual === expected;
    case 'not_equals':
      return actual !== expected;
    case 'contains':
      return typeof actual === 'string' && typeof expected === 'string'
        ? actual.toLowerCase().includes(expected.toLowerCase())
        : false;
    case 'is_empty':
      return actual === undefined || actual === null || actual === '';
    case 'is_not_empty':
      return actual !== undefined && actual !== null && actual !== '';
    case 'greater_than':
      return typeof actual === 'number' && typeof expected === 'number'
        ? actual > expected
        : typeof actual === 'string' && typeof expected === 'string'
        ? parseFloat(actual) > parseFloat(expected)
        : false;
    case 'less_than':
      return typeof actual === 'number' && typeof expected === 'number'
        ? actual < expected
        : typeof actual === 'string' && typeof expected === 'string'
        ? parseFloat(actual) < parseFloat(expected)
        : false;
    default:
      return false;
  }
}

/**
 * Build a map from field ID to field name for quick lookups
 */
export function buildFieldIdToNameMap(
  fields: FormFieldConfig[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const field of fields) {
    map.set(field.id, field.name);
  }
  return map;
}

/**
 * Evaluate visibility rules for a field
 *
 * @param rules - The visibility rules to evaluate
 * @param formValues - Current form values (keyed by field name)
 * @param allFields - All form fields (to resolve field IDs to names)
 * @returns true if the field should be visible, false otherwise
 */
export function evaluateVisibility(
  rules: FieldVisibilityRule | undefined,
  formValues: Record<string, unknown>,
  allFields: FormFieldConfig[]
): boolean {
  // No rules = always visible
  if (!rules || !rules.conditions || rules.conditions.length === 0) {
    return true;
  }

  // Build ID to name map
  const fieldIdToName = buildFieldIdToNameMap(allFields);

  // Evaluate each condition
  const results = rules.conditions.map((condition) => {
    // Find the field name by ID
    const fieldName = fieldIdToName.get(condition.fieldId);
    if (!fieldName) {
      // Unknown field - treat as condition not met
      return false;
    }

    const actualValue = formValues[fieldName];
    return evaluateCondition(condition.operator, actualValue, condition.value);
  });

  // Apply logic (AND/OR)
  return rules.logic === 'AND'
    ? results.every((r) => r)
    : results.some((r) => r);
}

/**
 * Get all visible fields based on current form values
 *
 * @param fields - All form fields
 * @param formValues - Current form values
 * @returns Array of field IDs that should be visible
 */
export function getVisibleFieldIds(
  fields: FormFieldConfig[],
  formValues: Record<string, unknown>
): Set<string> {
  const visibleIds = new Set<string>();

  for (const field of fields) {
    if (evaluateVisibility(field.visibilityRules, formValues, fields)) {
      visibleIds.add(field.id);
    }
  }

  return visibleIds;
}

/**
 * Check if a field should be validated (visible or no visibility rules)
 */
export function shouldValidateField(
  field: FormFieldConfig,
  formValues: Record<string, unknown>,
  allFields: FormFieldConfig[]
): boolean {
  // If field has no visibility rules, always validate
  if (!field.visibilityRules || field.visibilityRules.conditions.length === 0) {
    return true;
  }

  // Only validate if visible
  return evaluateVisibility(field.visibilityRules, formValues, allFields);
}
