/**
 * Form Utilities for Salis Apply
 *
 * Shared utilities for form field generation, labeling, and validation.
 * Used by both WorkflowTestPanel and public Salis Apply forms.
 */

import { InputField, EndpointConfig } from './api';

/**
 * Extended input field with provider/step context
 */
export interface ExtendedInputField extends InputField {
  stepName: string;
  stepId: string;
  providerCode: string;
  providerName: string;
  checkType: string;
  checkTypeName: string;
}

/**
 * Provider-grouped fields for UI rendering
 */
export interface ProviderFieldGroup {
  providerCode: string;
  providerName: string;
  stepId: string;
  stepName: string;
  checkType: string;
  checkTypeName: string;
  fields: ExtendedInputField[];
}

/**
 * Check if a field name is an authentication parameter (should be excluded from forms)
 */
export function isAuthParam(name: string): boolean {
  const lower = name.toLowerCase();
  return ['api_key', 'apikey', 'key', 'token', 'secret', 'password', 'auth', 'authorization'].includes(lower);
}

/**
 * Convert camelCase/snake_case field names to human-readable labels
 * e.g., crNumber -> "CR Number", phone_number -> "Phone Number"
 */
export function formatFieldLabel(name: string): string {
  return name
    // Insert space before uppercase letters
    .replace(/([A-Z])/g, ' $1')
    // Replace underscores with spaces
    .replace(/_/g, ' ')
    // Insert space between letters and numbers
    .replace(/([a-z])([0-9])/g, '$1 $2')
    // Capitalize first letter
    .replace(/^./, s => s.toUpperCase())
    // Handle common abbreviations
    .replace(/\bCr\b/gi, 'CR')
    .replace(/\bId\b/gi, 'ID')
    .replace(/\bSsn\b/gi, 'SSN')
    .replace(/\bEin\b/gi, 'EIN')
    .replace(/\bDob\b/gi, 'DOB')
    .trim();
}

/**
 * Generate context-aware placeholder based on field name
 */
export function generatePlaceholder(name: string): string {
  const lower = name.toLowerCase();

  // Phone numbers
  if (lower.includes('phone') || lower.includes('mobile') || lower.includes('tel')) {
    return '+966508665562';
  }

  // Saudi CR number
  if (lower.includes('cr') || lower.includes('commercial') || lower.includes('registration')) {
    return '7013995753';
  }

  // Email
  if (lower.includes('email')) {
    return 'user@example.com';
  }

  // Saudi National ID
  if (lower.includes('national') || lower.includes('iqama') || lower === 'id') {
    return '1234567890';
  }

  // SSN
  if (lower.includes('ssn')) {
    return '123-45-6789';
  }

  // Date fields
  if (lower.includes('date') || lower.includes('dob') || lower.includes('birth')) {
    return '1990-01-15';
  }

  // Names
  if (lower.includes('firstname') || lower.includes('first_name')) {
    return 'Mohammed';
  }
  if (lower.includes('lastname') || lower.includes('last_name')) {
    return 'Al-Saud';
  }
  if (lower.includes('name') && !lower.includes('company')) {
    return 'Mohammed Al-Saud';
  }

  // Business name
  if (lower.includes('company') || lower.includes('business')) {
    return 'Acme Corp Ltd';
  }

  return '';
}

/**
 * Generate helpful hint text based on field name
 */
export function generateHelpText(name: string): string {
  const lower = name.toLowerCase();

  if (lower.includes('phone')) {
    return 'International format with country code (e.g., +966...)';
  }
  if (lower.includes('cr') || lower.includes('commercial')) {
    return '10-digit Saudi Commercial Registration number';
  }
  if (lower.includes('email')) {
    return 'Valid email address';
  }
  if (lower.includes('national') || lower.includes('iqama')) {
    return '10-digit Saudi National ID or Iqama number';
  }

  return '';
}

/**
 * Infer field type from field name
 */
export function inferFieldType(name: string): 'text' | 'number' | 'date' {
  const lower = name.toLowerCase();

  if (lower.includes('date') || lower.includes('dob') || lower.includes('birth')) {
    return 'date';
  }
  if (lower.includes('amount') || lower.includes('score') || lower.includes('count') || lower.includes('age')) {
    return 'number';
  }

  return 'text';
}

/**
 * Create a derived input field from a field name
 */
export function createDerivedField(name: string): InputField {
  return {
    name,
    label: formatFieldLabel(name),
    type: inferFieldType(name),
    required: true,
    placeholder: generatePlaceholder(name),
    helpText: generateHelpText(name),
  };
}

/**
 * Extract placeholders from body template recursively
 */
function extractPlaceholdersFromBody(
  body: Record<string, unknown>,
  fields: InputField[],
  addedNames: Set<string>
): void {
  for (const [, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      const match = value.match(/\{\{(\w+)\}\}/);
      if (match && !addedNames.has(match[1]) && !isAuthParam(match[1])) {
        addedNames.add(match[1]);
        fields.push(createDerivedField(match[1]));
      }
    } else if (typeof value === 'object' && value !== null) {
      extractPlaceholdersFromBody(value as Record<string, unknown>, fields, addedNames);
    }
  }
}

/**
 * Derive input fields from endpoint configuration when input_fields is empty
 */
export function deriveInputFieldsFromEndpointConfig(endpointConfig: EndpointConfig | undefined): InputField[] {
  if (!endpointConfig) return [];

  const fields: InputField[] = [];
  const addedNames = new Set<string>();

  // 1. Extract from path parameters: /v1/cr/{crNumber} -> crNumber
  if (endpointConfig.path) {
    const pathMatches = endpointConfig.path.match(/\{(\w+)\}/g) || [];
    for (const param of pathMatches) {
      const name = param.replace(/[{}]/g, '');
      if (!addedNames.has(name) && !isAuthParam(name)) {
        addedNames.add(name);
        fields.push(createDerivedField(name));
      }
    }
  }

  // 2. Extract from query template: {"phone": "{{phone}}"} -> phone
  if (endpointConfig.queryTemplate) {
    for (const [, value] of Object.entries(endpointConfig.queryTemplate)) {
      const match = String(value).match(/\{\{(\w+)\}\}/);
      if (match && !addedNames.has(match[1]) && !isAuthParam(match[1])) {
        addedNames.add(match[1]);
        fields.push(createDerivedField(match[1]));
      }
    }
  }

  // 3. Extract from body template (recursive)
  if (endpointConfig.bodyTemplate) {
    extractPlaceholdersFromBody(endpointConfig.bodyTemplate as Record<string, unknown>, fields, addedNames);
  }

  return fields;
}

/**
 * Provider icons for visual distinction
 */
export const PROVIDER_ICONS: Record<string, string> = {
  wathiq: '🏛️',
  veriphone: '📱',
  equifax: '📊',
  experian: '📈',
  transunion: '📉',
  veriff: '🪪',
  ofac: '🛡️',
  default: '🔌',
};

/**
 * Get icon for a provider code
 */
export function getProviderIcon(providerCode: string): string {
  return PROVIDER_ICONS[providerCode.toLowerCase()] || PROVIDER_ICONS.default;
}

/**
 * Decision colors for UI
 */
export const DECISION_COLORS = {
  approved: {
    bg: 'bg-green-500/20',
    border: 'border-green-500/30',
    text: 'text-green-400',
  },
  denied: {
    bg: 'bg-red-500/20',
    border: 'border-red-500/30',
    text: 'text-red-400',
  },
  review: {
    bg: 'bg-amber-500/20',
    border: 'border-amber-500/30',
    text: 'text-amber-400',
  },
  pending: {
    bg: 'bg-slate-500/20',
    border: 'border-slate-500/30',
    text: 'text-slate-400',
  },
};

/**
 * Get decision display color classes
 */
export function getDecisionColors(decision: string): { bg: string; border: string; text: string } {
  return DECISION_COLORS[decision as keyof typeof DECISION_COLORS] || DECISION_COLORS.pending;
}

/**
 * Validate form data against required fields
 */
export function validateFormData(
  fields: InputField[],
  values: Record<string, string>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const field of fields) {
    if (field.required && !values[field.name]?.trim()) {
      errors.push(`${field.label} is required`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
