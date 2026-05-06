'use client';

import { OPERATORS_BY_TYPE, CONDITION_OPERATORS, OperatorDefinition } from '@salis/shared';

interface OperatorSelectorProps {
  fieldType: string;
  value: string;
  onChange: (operator: string) => void;
  showGroups?: boolean;
  compact?: boolean;
}

/**
 * Boolean toggle buttons component - cleaner UI than dropdown for boolean operators
 */
function BooleanOperatorToggle({
  value,
  onChange,
}: {
  value: string;
  onChange: (operator: string) => void;
}) {
  return (
    <div className="flex items-center gap-1 bg-slate-800 rounded-lg p-1 border border-slate-600">
      <button
        type="button"
        onClick={() => onChange('is_true')}
        className={`px-3 py-1 text-xs font-medium rounded transition-all ${
          value === 'is_true'
            ? 'bg-green-500/30 text-green-300 border border-green-500/50'
            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700'
        }`}
      >
        Is True
      </button>
      <button
        type="button"
        onClick={() => onChange('is_false')}
        className={`px-3 py-1 text-xs font-medium rounded transition-all ${
          value === 'is_false'
            ? 'bg-red-500/30 text-red-300 border border-red-500/50'
            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700'
        }`}
      >
        Is False
      </button>
      <button
        type="button"
        onClick={() => onChange('is_null')}
        className={`px-3 py-1 text-xs font-medium rounded transition-all ${
          value === 'is_null'
            ? 'bg-slate-500/30 text-slate-300 border border-slate-500/50'
            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700'
        }`}
        title="Field is not set"
      >
        Not Set
      </button>
    </div>
  );
}

/**
 * Type-aware operator selector component.
 * Shows appropriate operators based on field type.
 * Supports grouped (Common/Advanced) or flat layouts.
 */
export function OperatorSelector({
  fieldType,
  value,
  onChange,
  showGroups = true,
  compact = false,
}: OperatorSelectorProps) {
  const operators = OPERATORS_BY_TYPE[fieldType] || OPERATORS_BY_TYPE['string'];

  // Use toggle buttons for boolean fields
  if (fieldType === 'boolean') {
    return <BooleanOperatorToggle value={value} onChange={onChange} />;
  }

  const commonOps = operators.filter((op: OperatorDefinition) => op.category === 'common');
  const advancedOps = operators.filter((op: OperatorDefinition) => op.category === 'advanced');

  const selectClass = compact
    ? 'px-2 py-1 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200'
    : 'select text-xs py-1';

  // Grouped layout with Common/Advanced sections
  if (showGroups && commonOps.length > 0 && advancedOps.length > 0) {
    return (
      <select
        className={selectClass}
        style={{ minWidth: '130px' }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <optgroup label="Common">
          {commonOps.map((op: OperatorDefinition) => (
            <option key={op.value} value={op.value}>{op.label}</option>
          ))}
        </optgroup>
        <optgroup label="Advanced">
          {advancedOps.map((op: OperatorDefinition) => (
            <option key={op.value} value={op.value}>{op.label}</option>
          ))}
        </optgroup>
      </select>
    );
  }

  // Flat layout - all operators in one list
  return (
    <select
      className={selectClass}
      style={{ minWidth: compact ? '100px' : '130px' }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {operators.map((op: OperatorDefinition) => (
        <option key={op.value} value={op.value}>
          {compact ? op.shortLabel : op.label}
        </option>
      ))}
    </select>
  );
}

/**
 * Simple flat operator selector using the basic CONDITION_OPERATORS list.
 * For use in compact UIs like PipelineBuilder.
 */
export function SimpleOperatorSelector({
  value,
  onChange,
  className = '',
}: {
  value: string;
  onChange: (operator: string) => void;
  className?: string;
}) {
  return (
    <select
      className={`px-2 py-1 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200 ${className}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {CONDITION_OPERATORS.map((op: OperatorDefinition) => (
        <option key={op.value} value={op.value}>
          {op.shortLabel}
        </option>
      ))}
    </select>
  );
}

export default OperatorSelector;
