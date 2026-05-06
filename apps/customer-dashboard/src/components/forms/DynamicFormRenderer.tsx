'use client';

import { InputField } from '@/lib/api';
import {
  ExtendedInputField,
  ProviderFieldGroup,
  getProviderIcon,
} from '@/lib/form-utils';

interface DynamicFormRendererProps {
  /** Fields to render - can be flat or grouped */
  fields: InputField[] | ExtendedInputField[];
  /** Current form values */
  values: Record<string, string>;
  /** Change handler */
  onChange: (name: string, value: string) => void;
  /** Group fields by provider (requires ExtendedInputField) */
  groupByProvider?: boolean;
  /** Provider groups (alternative to fields when groupByProvider is true) */
  groups?: ProviderFieldGroup[];
  /** Disable all inputs */
  disabled?: boolean;
  /** Show field validation errors */
  errors?: Record<string, string>;
}

/**
 * Provider icon component
 */
function ProviderIcon({ provider }: { provider: string }) {
  return (
    <span className="text-lg" role="img" aria-label={provider}>
      {getProviderIcon(provider)}
    </span>
  );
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
}: {
  field: InputField;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
}) {
  const baseInputClasses = `
    w-full px-3 py-2
    bg-slate-800/50 border border-slate-700/50
    rounded-lg text-slate-100
    placeholder-slate-500
    focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50
    disabled:opacity-50 disabled:cursor-not-allowed
    transition-colors
  `;

  const errorClasses = error ? 'border-red-500/50 focus:ring-red-500/50' : '';

  return (
    <div>
      <label className="block text-sm font-medium text-slate-300 mb-1.5">
        {field.label}
        {field.required && <span className="text-red-400 ml-1">*</span>}
      </label>

      {field.type === 'select' && field.options ? (
        <select
          className={`${baseInputClasses} ${errorClasses}`}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        >
          <option value="">Select...</option>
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
            className="mr-2 w-4 h-4 accent-purple-500 rounded"
          />
          <span className="text-sm text-slate-300">{field.label}</span>
        </label>
      ) : (
        <input
          type={
            field.type === 'number' ? 'number'
            : field.type === 'email' ? 'email'
            : field.type === 'phone' ? 'tel'
            : field.type === 'date' ? 'date'
            : 'text'
          }
          className={`${baseInputClasses} ${errorClasses}`}
          placeholder={field.placeholder}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      )}

      {field.helpText && !error && (
        <p className="text-xs text-slate-500 mt-1">{field.helpText}</p>
      )}

      {error && (
        <p className="text-xs text-red-400 mt-1">{error}</p>
      )}
    </div>
  );
}

/**
 * DynamicFormRenderer - Renders form fields dynamically based on schema
 *
 * Supports two modes:
 * 1. Flat fields: Simple list of InputField
 * 2. Grouped by provider: Fields organized by provider/step
 */
export function DynamicFormRenderer({
  fields,
  values,
  onChange,
  groupByProvider = false,
  groups,
  disabled = false,
  errors = {},
}: DynamicFormRendererProps) {
  // If groups are provided and groupByProvider is true, render grouped
  if (groupByProvider && groups && groups.length > 0) {
    return (
      <div className="space-y-4">
        {groups.map((group, groupIndex) => (
          <div
            key={`${group.stepId}-${groupIndex}`}
            className="border border-slate-700/50 rounded-lg overflow-hidden"
          >
            {/* Provider Header */}
            <div className="bg-slate-800/50 px-4 py-2.5 border-b border-slate-700/50 flex items-center gap-3">
              <ProviderIcon provider={group.providerCode} />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-200">{group.providerName}</span>
                  <span className="text-xs text-slate-500">•</span>
                  <span className="text-xs text-slate-400">{group.checkTypeName}</span>
                </div>
                <span className="text-xs text-slate-500">Step {groupIndex + 1}: {group.stepName}</span>
              </div>
            </div>

            {/* Fields */}
            <div className="p-4 bg-slate-800/20">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.fields.map((field) => (
                  <FieldRenderer
                    key={`${group.stepId}-${field.name}`}
                    field={field}
                    value={values[field.name] || ''}
                    onChange={(value) => onChange(field.name, value)}
                    disabled={disabled}
                    error={errors[field.name]}
                  />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Flat fields mode
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {fields.map((field) => (
        <FieldRenderer
          key={field.name}
          field={field}
          value={values[field.name] || ''}
          onChange={(value) => onChange(field.name, value)}
          disabled={disabled}
          error={errors[field.name]}
        />
      ))}
    </div>
  );
}

/**
 * FormResultDisplay - Shows verification result to user
 */
export function FormResultDisplay({
  decision,
  status,
  message,
  riskScore,
}: {
  decision?: 'approved' | 'denied' | 'review';
  status: string;
  message?: string;
  riskScore?: number;
}) {
  const decisionConfig = {
    approved: {
      icon: '✓',
      title: 'Approved',
      bgClass: 'bg-green-500/10 border-green-500/30',
      textClass: 'text-green-400',
      iconBg: 'bg-green-500/20',
    },
    denied: {
      icon: '✗',
      title: 'Denied',
      bgClass: 'bg-red-500/10 border-red-500/30',
      textClass: 'text-red-400',
      iconBg: 'bg-red-500/20',
    },
    review: {
      icon: '!',
      title: 'Review Required',
      bgClass: 'bg-amber-500/10 border-amber-500/30',
      textClass: 'text-amber-400',
      iconBg: 'bg-amber-500/20',
    },
  };

  const config = decision ? decisionConfig[decision] : null;

  if (!config) {
    return (
      <div className="border border-slate-700/50 rounded-lg p-6 text-center">
        <p className="text-slate-400">Processing...</p>
      </div>
    );
  }

  return (
    <div className={`border rounded-lg p-6 ${config.bgClass}`}>
      <div className="flex flex-col items-center text-center">
        {/* Decision Icon */}
        <div className={`w-16 h-16 rounded-full ${config.iconBg} flex items-center justify-center mb-4`}>
          <span className={`text-3xl font-bold ${config.textClass}`}>{config.icon}</span>
        </div>

        {/* Title */}
        <h3 className={`text-xl font-semibold ${config.textClass} mb-2`}>
          {config.title}
        </h3>

        {/* Message */}
        {message && (
          <p className="text-slate-300 mb-4">{message}</p>
        )}

        {/* Risk Score */}
        {riskScore !== undefined && (
          <div className="mt-2 text-sm text-slate-400">
            Risk Score: <span className="font-medium text-slate-200">{riskScore}</span>
          </div>
        )}

        {/* Status */}
        <div className="mt-4 text-xs text-slate-500">
          Status: {status}
        </div>
      </div>
    </div>
  );
}

export default DynamicFormRenderer;
