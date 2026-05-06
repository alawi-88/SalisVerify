import { Form, FormConfig, FormFieldConfig, AvailableField } from './api';

/**
 * Validation result for a form
 */
export interface FormValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

interface ValidationError {
  type: 'error';
  code: string;
  message: string;
  field?: string;
  section?: string;
}

interface ValidationWarning {
  type: 'warning';
  code: string;
  message: string;
  field?: string;
  section?: string;
}

/**
 * Validate a form configuration for publishing
 *
 * Checks:
 * 1. Form must have at least one section with fields
 * 2. All connected workflow required fields must have bindings
 * 3. Field names must be unique
 * 4. Visibility rules must reference valid field IDs
 */
export function validateFormForPublishing(
  form: Form,
  availableFields: AvailableField[]
): FormValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  // 1. Check for at least one section with fields
  const sectionsWithFields = form.config.sections.filter(
    (s) => s.fields && s.fields.length > 0
  );

  if (sectionsWithFields.length === 0) {
    errors.push({
      type: 'error',
      code: 'NO_FIELDS',
      message: 'Form must have at least one section with fields',
    });
  }

  // 2. Check for connected workflows
  if (form.config.workflows.length === 0) {
    errors.push({
      type: 'error',
      code: 'NO_WORKFLOWS',
      message: 'Form must be connected to at least one workflow',
    });
  }

  // 3. Collect all form field IDs and names
  const allFields = form.config.sections.flatMap((s) => s.fields || []);
  const fieldIds = new Set<string>();
  const fieldNames = new Set<string>();
  const duplicateNames: string[] = [];

  for (const field of allFields) {
    fieldIds.add(field.id);

    if (fieldNames.has(field.name)) {
      duplicateNames.push(field.name);
    } else {
      fieldNames.add(field.name);
    }
  }

  // 4. Check for duplicate field names
  if (duplicateNames.length > 0) {
    errors.push({
      type: 'error',
      code: 'DUPLICATE_FIELD_NAMES',
      message: `Duplicate field names: ${duplicateNames.join(', ')}`,
    });
  }

  // 5. Check that all required workflow fields have bindings
  const requiredFields = availableFields.filter((f) => f.field.required);
  const boundFieldKeys = new Set<string>();

  for (const field of allFields) {
    for (const binding of field.bindings || []) {
      const key = `${binding.workflowId}:${binding.stepId}:${binding.providerFieldName}`;
      boundFieldKeys.add(key);
    }
  }

  for (const requiredField of requiredFields) {
    const key = `${requiredField.workflowId}:${requiredField.stepId}:${requiredField.field.name}`;
    if (!boundFieldKeys.has(key)) {
      errors.push({
        type: 'error',
        code: 'MISSING_REQUIRED_BINDING',
        message: `Required field "${requiredField.field.name}" from step "${requiredField.stepName}" in workflow "${requiredField.workflowName}" is not bound`,
      });
    }
  }

  // 6. Check visibility rules reference valid field IDs
  for (const field of allFields) {
    if (field.visibilityRules?.conditions) {
      for (const condition of field.visibilityRules.conditions) {
        if (!fieldIds.has(condition.fieldId)) {
          warnings.push({
            type: 'warning',
            code: 'INVALID_VISIBILITY_REFERENCE',
            message: `Field "${field.label}" has visibility rule referencing unknown field ID: ${condition.fieldId}`,
            field: field.id,
          });
        }
      }
    }
  }

  // 7. Check for empty required fields (fields marked required but have no way to be filled)
  for (const field of allFields) {
    if (field.required && field.type === 'select' && (!field.options || field.options.length === 0)) {
      warnings.push({
        type: 'warning',
        code: 'REQUIRED_SELECT_NO_OPTIONS',
        message: `Required select field "${field.label}" has no options defined`,
        field: field.id,
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Get a summary message for validation result
 */
export function getValidationSummary(result: FormValidationResult): string {
  if (result.isValid) {
    if (result.warnings.length > 0) {
      return `Form is ready to publish with ${result.warnings.length} warning(s)`;
    }
    return 'Form is ready to publish';
  }

  return `Cannot publish: ${result.errors.length} error(s) found`;
}
