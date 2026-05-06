'use client';

import { useState, useMemo } from 'react';
import { FormFlowSection, FormFlowField, FormFlowFieldVisibility, FormFlowFieldVisibilityCondition } from '@/lib/api';
import { Spinner } from '@/components/ui';

/**
 * Evaluate a single visibility condition against form data
 */
function evaluateVisibilityCondition(
  condition: FormFlowFieldVisibilityCondition,
  formData: Record<string, unknown>,
  allFields: FormFlowField[]
): boolean {
  // Find the referenced field to get its name
  const referencedField = allFields.find((f) => f.id === condition.fieldId);
  if (!referencedField) return true; // If field not found, default to visible

  const fieldValue = formData[referencedField.name];
  const expectedValue = condition.value;

  switch (condition.operator) {
    case 'equals':
      return fieldValue === expectedValue || String(fieldValue) === String(expectedValue);
    case 'not_equals':
      return fieldValue !== expectedValue && String(fieldValue) !== String(expectedValue);
    case 'contains':
      return String(fieldValue || '').toLowerCase().includes(String(expectedValue || '').toLowerCase());
    case 'is_empty':
      return fieldValue === undefined || fieldValue === null || fieldValue === '';
    case 'is_not_empty':
      return fieldValue !== undefined && fieldValue !== null && fieldValue !== '';
    case 'greater_than':
      return Number(fieldValue) > Number(expectedValue);
    case 'less_than':
      return Number(fieldValue) < Number(expectedValue);
    default:
      return true;
  }
}

/**
 * Evaluate visibility rules for a field
 * Returns true if the field should be visible
 */
function evaluateVisibilityRules(
  visibilityRules: FormFlowFieldVisibility | undefined,
  formData: Record<string, unknown>,
  allFields: FormFlowField[]
): boolean {
  // No rules means always visible
  if (!visibilityRules || !visibilityRules.conditions || visibilityRules.conditions.length === 0) {
    return true;
  }

  const { logic, conditions } = visibilityRules;

  if (logic === 'AND') {
    // All conditions must be true
    return conditions.every((condition) =>
      evaluateVisibilityCondition(condition, formData, allFields)
    );
  } else {
    // At least one condition must be true
    return conditions.some((condition) =>
      evaluateVisibilityCondition(condition, formData, allFields)
    );
  }
}

interface SectionRendererProps {
  section: FormFlowSection;
  formData: Record<string, unknown>;
  onFieldChange: (fieldName: string, value: unknown) => void;
  onSubmit: (data: Record<string, unknown>) => void;
  isSubmitting: boolean;
}

/**
 * Validate a field value against its validation config
 */
function validateField(field: FormFlowField, value: unknown): string | null {
  const strValue = String(value || '');

  // Required check
  if (field.required && !strValue) {
    return `${field.label} is required`;
  }

  // Skip further validation if empty and not required
  if (!strValue) return null;

  const validation = field.validation;
  if (!validation) return null;

  // Pattern (regex) validation
  if (validation.pattern) {
    try {
      const regex = new RegExp(validation.pattern);
      if (!regex.test(strValue)) {
        return validation.message || `${field.label} is invalid`;
      }
    } catch {
      // Invalid regex, skip
    }
  }

  // Length validation
  if (validation.minLength && strValue.length < validation.minLength) {
    return validation.message || `${field.label} must be at least ${validation.minLength} characters`;
  }
  if (validation.maxLength && strValue.length > validation.maxLength) {
    return validation.message || `${field.label} must be at most ${validation.maxLength} characters`;
  }

  // Numeric validation (for number fields)
  if (field.type === 'number') {
    const numValue = Number(value);
    if (validation.min !== undefined && numValue < validation.min) {
      return validation.message || `${field.label} must be at least ${validation.min}`;
    }
    if (validation.max !== undefined && numValue > validation.max) {
      return validation.message || `${field.label} must be at most ${validation.max}`;
    }
  }

  return null;
}

/**
 * SectionRenderer - Renders a visible section with its fields
 */
export function SectionRenderer({
  section,
  formData,
  onFieldChange,
  onSubmit,
  isSubmitting,
}: SectionRendererProps) {
  // Track validation errors
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Filter to only visible user input fields, including visibility rules evaluation
  const visibleFields = useMemo(() => {
    return section.fields.filter((f) => {
      // First check base visibility and source type
      if (!f.visible || f.source.type !== 'user_input') {
        return false;
      }
      // Then check visibility rules against current form data
      return evaluateVisibilityRules(f.visibilityRules, formData, section.fields);
    });
  }, [section.fields, formData]);

  // Validate all visible fields
  const validateAll = (): boolean => {
    const newErrors: Record<string, string> = {};
    let isValid = true;

    visibleFields.forEach((field) => {
      const error = validateField(field, formData[field.name]);
      if (error) {
        newErrors[field.name] = error;
        isValid = false;
      }
    });

    setErrors(newErrors);
    return isValid;
  };

  // Handle form submission
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validate before submitting
    if (!validateAll()) {
      return;
    }

    // Collect only visible field data (respecting visibility rules)
    // Hidden fields should not be submitted
    const data: Record<string, unknown> = {};
    visibleFields.forEach((field) => {
      data[field.name] = formData[field.name] ?? '';
    });

    onSubmit(data);
  };

  // Basic check for submit button state (required fields have values)
  const hasValidData = visibleFields.every((field) => {
    if (!field.required) return true;
    const value = formData[field.name];
    return value !== undefined && value !== '' && value !== null;
  });

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-lg overflow-hidden">
      {/* Section Header */}
      <div className="p-6 border-b border-slate-700">
        <h2 className="text-lg font-semibold text-slate-100">{section.name}</h2>
        {section.description && (
          <p className="text-slate-400 text-sm mt-1">{section.description}</p>
        )}
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        {visibleFields.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-4">
            No fields to fill out in this section.
          </p>
        ) : (
          visibleFields.map((field) => (
            <FieldRenderer
              key={field.id}
              field={field}
              value={formData[field.name]}
              onChange={(value) => {
                onFieldChange(field.name, value);
                // Clear error on change
                if (errors[field.name]) {
                  setErrors((prev) => {
                    const updated = { ...prev };
                    delete updated[field.name];
                    return updated;
                  });
                }
              }}
              disabled={isSubmitting}
              error={errors[field.name]}
            />
          ))
        )}

        {/* Submit Button */}
        <div className="pt-4">
          <button
            type="submit"
            disabled={isSubmitting || !hasValidData}
            className="w-full px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <Spinner size="sm" />
                Processing...
              </span>
            ) : (
              'Continue'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

// Field Renderer component
function FieldRenderer({
  field,
  value,
  onChange,
  disabled,
  error,
}: {
  field: FormFlowField;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled: boolean;
  error?: string;
}) {
  const inputClasses = `w-full px-4 py-3 bg-slate-900/50 border rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent disabled:opacity-50 ${
    error ? 'border-red-500' : 'border-slate-700'
  }`;

  const renderInput = () => {
    switch (field.type) {
      case 'text':
        return (
          <input
            type="text"
            value={(value as string) || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            disabled={disabled}
            className={inputClasses}
          />
        );

      case 'email':
        return (
          <input
            type="email"
            value={(value as string) || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || 'email@example.com'}
            disabled={disabled}
            className={inputClasses}
          />
        );

      case 'phone':
        return (
          <input
            type="tel"
            value={(value as string) || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder || '+966 50 000 0000'}
            disabled={disabled}
            className={inputClasses}
          />
        );

      case 'number':
        return (
          <input
            type="number"
            value={(value as number) ?? ''}
            onChange={(e) => onChange(e.target.valueAsNumber || '')}
            placeholder={field.placeholder}
            disabled={disabled}
            className={inputClasses}
          />
        );

      case 'date':
        return (
          <input
            type="date"
            value={(value as string) || ''}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            className={inputClasses}
          />
        );

      case 'select':
        return (
          <select
            value={(value as string) || ''}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            className={inputClasses}
          >
            <option value="">Select an option</option>
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        );

      case 'file':
        return (
          <div className="relative">
            <input
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onChange(file);
                }
              }}
              disabled={disabled}
              className="hidden"
              id={`file-${field.id}`}
            />
            <label
              htmlFor={`file-${field.id}`}
              className={`flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-700 rounded-lg cursor-pointer hover:border-slate-600 transition-colors ${
                disabled ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="text-slate-400 text-sm">
                {value ? (value as File).name : 'Click to upload file'}
              </span>
            </label>
          </div>
        );

      default:
        return (
          <input
            type="text"
            value={(value as string) || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            disabled={disabled}
            className={inputClasses}
          />
        );
    }
  };

  return (
    <div>
      <label className="block text-sm font-medium text-slate-300 mb-2">
        {field.label}
        {field.required && <span className="text-red-400 ml-1">*</span>}
      </label>
      {renderInput()}
      {error && (
        <p className="text-sm text-red-400 mt-1">{error}</p>
      )}
      {!error && field.helpText && (
        <p className="text-xs text-slate-500 mt-1">{field.helpText}</p>
      )}
    </div>
  );
}
