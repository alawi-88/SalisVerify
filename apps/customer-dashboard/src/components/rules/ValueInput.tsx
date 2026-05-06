'use client';

import { operatorRequiresValue } from '@salis/shared';

interface ValueInputProps {
  fieldType: string;
  operator: string;
  value: unknown;
  onChange: (val: unknown) => void;
  placeholder?: string;
  className?: string;
  compact?: boolean;
}

/**
 * Type-aware value input component for rule conditions.
 * Handles different input types based on field type and operator:
 * - Number: Regular or between range inputs
 * - Date: Date picker or within_days input
 * - String: Text input or comma-separated list
 * - Array: Count-based inputs
 */
export function ValueInput({
  fieldType,
  operator,
  value,
  onChange,
  placeholder,
  className = '',
  compact = false,
}: ValueInputProps) {
  // Don't show value input for operators that don't need it
  if (!operatorRequiresValue(operator)) {
    return null;
  }

  const baseInputClass = compact
    ? 'input text-xs py-1 px-2 min-h-0 h-7'
    : 'input text-xs py-1';

  // Number input
  if (fieldType === 'number') {
    if (operator === 'between') {
      const [min, max] = Array.isArray(value) ? value : [0, 100];
      return (
        <div className={`flex items-center gap-1 ${className}`}>
          <input
            type="number"
            className={`${baseInputClass} w-16`}
            value={min}
            onChange={(e) => onChange([parseFloat(e.target.value) || 0, max])}
            placeholder="min"
          />
          <span className="text-xs text-slate-500">and</span>
          <input
            type="number"
            className={`${baseInputClass} w-16`}
            value={max}
            onChange={(e) => onChange([min, parseFloat(e.target.value) || 0])}
            placeholder="max"
          />
        </div>
      );
    }
    return (
      <input
        type="number"
        className={`${baseInputClass} w-20 ${className}`}
        value={String(value ?? '')}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        placeholder={placeholder || 'value'}
      />
    );
  }

  // Date input
  if (fieldType === 'date') {
    if (operator === 'within_days') {
      return (
        <div className={`flex items-center gap-1 ${className}`}>
          <input
            type="number"
            className={`${baseInputClass} w-16`}
            value={String(value ?? '')}
            onChange={(e) => onChange(parseInt(e.target.value) || 0)}
            placeholder="days"
            min="0"
          />
          <span className="text-xs text-slate-500">days</span>
        </div>
      );
    }
    return (
      <input
        type="date"
        className={`${baseInputClass} ${className}`}
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  // String with in_list or not_in_list - comma separated values
  if (fieldType === 'string' && (operator === 'in_list' || operator === 'not_in_list')) {
    return (
      <input
        type="text"
        className={`${baseInputClass} w-32 ${className}`}
        value={Array.isArray(value) ? value.join(', ') : String(value ?? '')}
        onChange={(e) => onChange(e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
        placeholder={placeholder || 'value1, value2, ...'}
      />
    );
  }

  // Array count operators
  if (fieldType === 'array' && operator.startsWith('count_')) {
    return (
      <input
        type="number"
        className={`${baseInputClass} w-16 ${className}`}
        value={String(value ?? '')}
        onChange={(e) => onChange(parseInt(e.target.value) || 0)}
        placeholder={placeholder || 'count'}
        min="0"
      />
    );
  }

  // Default: text input
  return (
    <input
      type="text"
      className={`${baseInputClass} w-28 ${className}`}
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder || 'value'}
    />
  );
}

export default ValueInput;
