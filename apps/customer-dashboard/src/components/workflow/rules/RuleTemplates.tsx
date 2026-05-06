'use client';

import { useState } from 'react';
import { StepRule, RuleField } from '@/lib/api';

/**
 * Rule template definition
 */
export interface RuleTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  createRule: (fields: RuleField[], priority: number) => StepRule;
}

/**
 * Pre-defined rule templates for common patterns
 */
export const RULE_TEMPLATES: RuleTemplate[] = [
  {
    id: 'boolean_true_continue',
    name: 'Boolean Check (True = Continue)',
    description: 'Continue when a boolean field is true',
    icon: '✓',
    createRule: (fields, priority) => {
      const boolField = fields.find(f => f.type === 'boolean') || fields[0];
      return {
        id: `rule_${Date.now()}`,
        name: `${boolField?.label || 'Field'} is valid`,
        priority,
        conditions: {
          logic: 'AND',
          conditions: [{ field: boolField?.path || 'step.status', operator: 'is_true', value: true }],
        },
        action: { decision: 'continue', reason: 'Verification passed', stopProcessing: false },
      };
    },
  },
  {
    id: 'boolean_false_deny',
    name: 'Boolean Check (False = Deny)',
    description: 'Deny when a boolean field is false',
    icon: '✗',
    createRule: (fields, priority) => {
      const boolField = fields.find(f => f.type === 'boolean') || fields[0];
      return {
        id: `rule_${Date.now()}`,
        name: `${boolField?.label || 'Field'} is invalid`,
        priority,
        conditions: {
          logic: 'AND',
          conditions: [{ field: boolField?.path || 'step.status', operator: 'is_false', value: false }],
        },
        action: { decision: 'deny', reason: 'Verification failed', stopProcessing: true },
      };
    },
  },
  {
    id: 'low_value_deny',
    name: 'Low Value Denial',
    description: 'Deny when a number is below threshold',
    icon: '↓',
    createRule: (fields, priority) => {
      const numField = fields.find(f => f.type === 'number') || fields[0];
      return {
        id: `rule_${Date.now()}`,
        name: `Low ${numField?.label || 'value'} - Deny`,
        priority,
        conditions: {
          logic: 'AND',
          conditions: [{ field: numField?.path || 'step.latencyMs', operator: 'less_than', value: 1000 }],
        },
        action: { decision: 'deny', reason: 'Value is below minimum threshold', stopProcessing: true },
      };
    },
  },
  {
    id: 'missing_data_review',
    name: 'Missing Data Review',
    description: 'Flag for review when field is missing',
    icon: '?',
    createRule: (fields, priority) => {
      const firstField = fields[0];
      return {
        id: `rule_${Date.now()}`,
        name: 'Missing data - Review',
        priority,
        conditions: {
          logic: 'AND',
          conditions: [{ field: firstField?.path || 'step.status', operator: 'is_null', value: null }],
        },
        action: { decision: 'review', reason: 'Required data is missing', stopProcessing: false },
      };
    },
  },
  {
    id: 'provider_error_review',
    name: 'Provider Error Review',
    description: 'Flag for review when provider returns error',
    icon: '⚠',
    createRule: (fields, priority) => ({
      id: `rule_${Date.now()}`,
      name: 'Provider Error - Review',
      priority,
      conditions: {
        logic: 'AND',
        conditions: [{ field: 'step.status', operator: 'equals', value: 'error' }],
      },
      action: { decision: 'review', reason: 'Provider returned an error', stopProcessing: false },
    }),
  },
  {
    id: 'slow_response_review',
    name: 'Slow Response Review',
    description: 'Flag for review when response is slow',
    icon: '⏱',
    createRule: (fields, priority) => ({
      id: `rule_${Date.now()}`,
      name: 'Slow Response - Review',
      priority,
      conditions: {
        logic: 'AND',
        conditions: [{ field: 'step.latencyMs', operator: 'greater_than', value: 5000 }],
      },
      action: { decision: 'review', reason: 'Response took longer than expected', stopProcessing: false },
    }),
  },
];

interface RuleTemplatesDropdownProps {
  fields: RuleField[];
  rulesCount: number;
  onAddRule: (rule: StepRule) => void;
}

/**
 * Dropdown menu for quick-adding rules from templates
 */
export function RuleTemplatesDropdown({
  fields,
  rulesCount,
  onAddRule,
}: RuleTemplatesDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);

  const handleSelectTemplate = (template: RuleTemplate) => {
    const newRule = template.createRule(fields, rulesCount + 1);
    onAddRule(newRule);
    setIsOpen(false);
  };

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
        Templates
        <svg className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <>
          {/* Backdrop to close dropdown */}
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />

          {/* Dropdown menu */}
          <div className="absolute z-50 mt-1 w-72 bg-slate-800 border border-slate-600 rounded-lg shadow-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-700 bg-slate-900/50">
              <p className="text-xs font-medium text-slate-300">Quick Add from Template</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Select a common rule pattern</p>
            </div>
            <div className="max-h-64 overflow-y-auto">
              {RULE_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => handleSelectTemplate(template)}
                  className="w-full px-3 py-2 text-left hover:bg-slate-700/50 transition-colors flex items-start gap-2 border-b border-slate-700/50 last:border-0"
                >
                  <span className="text-base flex-shrink-0 mt-0.5">{template.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-200 truncate">{template.name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{template.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default RuleTemplatesDropdown;
