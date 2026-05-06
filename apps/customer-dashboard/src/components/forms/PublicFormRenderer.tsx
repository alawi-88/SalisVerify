'use client';

import { useMemo } from 'react';
import { FormSection, FormFieldConfig } from '@/lib/api';
import { evaluateVisibility } from '@/lib/visibility-evaluator';

interface PublicFormRendererProps {
  sections: FormSection[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  theme?: 'light' | 'dark';
}

/**
 * Get all fields from all sections
 */
function getAllFields(sections: FormSection[]): FormFieldConfig[] {
  return sections.flatMap((section) => section.fields || []);
}

/**
 * Field type icon mapping
 */
function getFieldTypeIcon(type: string): string {
  switch (type) {
    case 'text':
      return 'T';
    case 'number':
      return '#';
    case 'email':
      return '@';
    case 'phone':
      return '☏';
    case 'date':
      return '📅';
    case 'select':
      return '▼';
    case 'checkbox':
      return '☑';
    case 'textarea':
      return '¶';
    default:
      return '?';
  }
}

/**
 * Single field renderer
 */
function FieldRenderer({
  field,
  value,
  onChange,
  disabled,
  error,
  theme,
}: {
  field: FormFieldConfig;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  theme?: 'light' | 'dark';
}) {
  const isLight = theme === 'light';

  const baseInputClasses = isLight
    ? `
      w-full px-4 py-3
      bg-white border border-gray-300
      rounded-lg text-gray-900
      placeholder-gray-400
      focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500
      disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-gray-100
      transition-colors
    `
    : `
      w-full px-4 py-3
      bg-slate-800/50 border border-slate-700
      rounded-lg text-slate-100
      placeholder-slate-500
      focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50
      disabled:opacity-50 disabled:cursor-not-allowed
      transition-colors
    `;

  const errorClasses = error
    ? isLight
      ? 'border-red-500 focus:ring-red-500/50'
      : 'border-red-500/50 focus:ring-red-500/50'
    : '';

  const labelClasses = isLight
    ? 'block text-sm font-medium text-gray-700 mb-2'
    : 'block text-sm font-medium text-slate-300 mb-2';

  const helpTextClasses = isLight
    ? 'text-xs text-gray-500 mt-1.5'
    : 'text-xs text-slate-500 mt-1.5';

  const errorTextClasses = isLight
    ? 'text-xs text-red-600 mt-1.5'
    : 'text-xs text-red-400 mt-1.5';

  return (
    <div>
      <label className={labelClasses}>
        {field.label}
        {field.required && <span className="text-red-500 ml-1">*</span>}
      </label>

      {field.type === 'select' && field.options ? (
        <select
          className={`${baseInputClasses} ${errorClasses}`}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        >
          <option value="">{field.placeholder || 'Select an option...'}</option>
          {field.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : field.type === 'checkbox' ? (
        <label className="flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={value === 'true'}
            onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
            disabled={disabled}
            className="mr-3 w-5 h-5 accent-purple-500 rounded"
          />
          <span className={isLight ? 'text-gray-700' : 'text-slate-300'}>
            {field.placeholder || field.label}
          </span>
        </label>
      ) : field.type === 'textarea' ? (
        <textarea
          className={`${baseInputClasses} ${errorClasses} min-h-[100px] resize-y`}
          placeholder={field.placeholder}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          rows={4}
        />
      ) : (
        <input
          type={
            field.type === 'number'
              ? 'number'
              : field.type === 'email'
              ? 'email'
              : field.type === 'phone'
              ? 'tel'
              : field.type === 'date'
              ? 'date'
              : 'text'
          }
          className={`${baseInputClasses} ${errorClasses}`}
          placeholder={field.placeholder}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          min={field.validation?.min}
          max={field.validation?.max}
          minLength={field.validation?.minLength}
          maxLength={field.validation?.maxLength}
          pattern={field.validation?.pattern}
        />
      )}

      {field.helpText && !error && <p className={helpTextClasses}>{field.helpText}</p>}

      {error && <p className={errorTextClasses}>{error}</p>}
    </div>
  );
}

/**
 * Section renderer
 */
function SectionRenderer({
  section,
  values,
  onChange,
  errors,
  disabled,
  theme,
  allFields,
}: {
  section: FormSection;
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  theme?: 'light' | 'dark';
  allFields: FormFieldConfig[];
}) {
  const isLight = theme === 'light';

  // Filter visible fields
  const visibleFields = useMemo(() => {
    return (section.fields || []).filter((field) =>
      evaluateVisibility(field.visibilityRules, values, allFields)
    );
  }, [section.fields, values, allFields]);

  // Don't render section if no visible fields
  if (visibleFields.length === 0) {
    return null;
  }

  return (
    <div
      className={
        isLight
          ? 'border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm'
          : 'border border-slate-700/50 rounded-xl overflow-hidden bg-slate-800/30'
      }
    >
      {/* Section Header */}
      <div
        className={
          isLight
            ? 'px-6 py-4 border-b border-gray-200 bg-gray-50'
            : 'px-6 py-4 border-b border-slate-700/50 bg-slate-800/50'
        }
      >
        <h3 className={isLight ? 'text-lg font-semibold text-gray-900' : 'text-lg font-semibold text-slate-100'}>
          {section.title}
        </h3>
        {section.description && (
          <p className={isLight ? 'text-sm text-gray-500 mt-1' : 'text-sm text-slate-400 mt-1'}>
            {section.description}
          </p>
        )}
      </div>

      {/* Fields */}
      <div className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleFields.map((field) => (
            <div
              key={field.id}
              className={field.type === 'textarea' ? 'md:col-span-2' : ''}
            >
              <FieldRenderer
                field={field}
                value={values[field.name] || ''}
                onChange={(value) => onChange(field.name, value)}
                disabled={disabled}
                error={errors?.[field.name]}
                theme={theme}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * PublicFormRenderer - Renders a form from FormConfig sections
 *
 * Features:
 * - Renders sections with titles and descriptions
 * - Renders fields with proper input types
 * - Handles field visibility based on other field values
 * - Supports light and dark themes
 * - Displays validation errors
 */
export function PublicFormRenderer({
  sections,
  values,
  onChange,
  errors = {},
  disabled = false,
  theme = 'dark',
}: PublicFormRendererProps) {
  // Get all fields for visibility evaluation
  const allFields = useMemo(() => getAllFields(sections), [sections]);

  // Sort sections by order
  const sortedSections = useMemo(
    () => [...sections].sort((a, b) => (a.order || 0) - (b.order || 0)),
    [sections]
  );

  if (sections.length === 0) {
    return (
      <div
        className={
          theme === 'light'
            ? 'text-center py-12 text-gray-500'
            : 'text-center py-12 text-slate-500'
        }
      >
        <p>This form has no fields configured.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {sortedSections.map((section) => (
        <SectionRenderer
          key={section.id}
          section={section}
          values={values}
          onChange={onChange}
          errors={errors}
          disabled={disabled}
          theme={theme}
          allFields={allFields}
        />
      ))}
    </div>
  );
}

export default PublicFormRenderer;
