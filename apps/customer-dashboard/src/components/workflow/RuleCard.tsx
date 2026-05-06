'use client';

import { useState } from 'react';
import { RuleCard as RuleCardType } from '@/lib/rule-card-transform';
import { getOutcome } from '@/lib/rule-outcomes';
import OutcomeDropdown from './OutcomeDropdown';
import { evaluateRuleCard, RuleCardTestResult } from '@/lib/rule-evaluator';
import { SIMPLE_OPERATORS_BY_TYPE, OPERATOR_LABELS, operatorRequiresValue } from '@salis/shared';

interface RuleCardProps {
  card: RuleCardType;
  onChange: (card: RuleCardType) => void;
  onDelete: () => void;
  sampleResponse?: Record<string, unknown> | null;
}

export default function RuleCard({ card, onChange, onDelete, sampleResponse }: RuleCardProps) {
  const [testResult, setTestResult] = useState<RuleCardTestResult | null>(null);
  const operators = SIMPLE_OPERATORS_BY_TYPE[card.fieldType] || SIMPLE_OPERATORS_BY_TYPE.string;

  const updateCard = (updates: Partial<RuleCardType>) => {
    onChange({ ...card, ...updates });
  };

  // Get outcome data for colors
  const thenOutcomeData = getOutcome(card.thenOutcome);
  const elseOutcomeData = getOutcome(card.elseOutcome);

  // Generate natural language preview
  const getPreviewText = () => {
    const operatorLabel = OPERATOR_LABELS[card.operator || 'equals'] || card.operator;

    // Handle empty/undefined values
    const hasValue = card.value !== undefined && card.value !== '' && card.value !== null;
    const valueText = operatorRequiresValue(card.operator || 'equals')
      ? (hasValue ? ` ${card.value}` : ' [not set]')
      : '';

    return {
      condition: `${card.fieldLabel} ${operatorLabel}${valueText}`,
      thenAction: thenOutcomeData.label.toUpperCase(),
      elseAction: elseOutcomeData.label.toUpperCase(),
    };
  };

  const preview = getPreviewText();

  return (
    <div className="bg-slate-800/30 rounded-lg p-3 space-y-2">
      {/* Card Header - Field info */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h4 className="text-xs font-medium text-slate-200 uppercase tracking-wide">
            {card.fieldLabel}
          </h4>
          {card.fieldDescription && (
            <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">
              {card.fieldDescription}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onDelete}
          className="text-slate-500 hover:text-red-400 transition-colors p-0.5 -mr-1"
          title="Remove rule"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* IF Row - Condition (only show for non-boolean fields with value-based operators) */}
      {card.hasCondition && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-bold text-slate-500 uppercase w-6">IF</span>
          <select
            value={card.operator || 'equals'}
            onChange={(e) => updateCard({ operator: e.target.value })}
            className="text-xs py-1 px-2 pr-6 bg-slate-700 border border-slate-600 rounded-md min-h-0 h-7 w-auto max-w-full sm:max-w-[180px] text-slate-200 appearance-none cursor-pointer focus:outline-none focus:ring-1 focus:ring-purple-500"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`,
              backgroundPosition: 'right 0.25rem center',
              backgroundRepeat: 'no-repeat',
              backgroundSize: '1.25rem 1.25rem',
            }}
          >
            {operators.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </select>
          {/* Only show value input for operators that need it (not is_true, is_false, etc.) */}
          {card.operator && operatorRequiresValue(card.operator) && (
            <input
              type={card.fieldType === 'number' ? 'number' : 'text'}
              value={String(card.value ?? '')}
              onChange={(e) => {
                const val = card.fieldType === 'number'
                  ? parseFloat(e.target.value) || 0
                  : e.target.value;
                updateCard({ value: val });
              }}
              className="input text-xs py-1 px-2 w-20 bg-slate-700 border-slate-600 min-h-0 h-7"
              placeholder="value"
            />
          )}
        </div>
      )}

      {/* THEN / ELSE Row - Outcomes */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 uppercase w-6">THEN</span>
          <OutcomeDropdown
            value={card.thenOutcome}
            onChange={(outcome) => updateCard({ thenOutcome: outcome })}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 uppercase">ELSE</span>
          <OutcomeDropdown
            value={card.elseOutcome}
            onChange={(outcome) => updateCard({ elseOutcome: outcome })}
          />
        </div>
      </div>

      {/* Natural Language Preview */}
      <div className="text-[10px] text-slate-400 italic pt-1">
        <span className="text-slate-500">This rule:</span>{' '}
        When <span className="text-slate-300">{preview.condition}</span>{' '}
        → <span className={thenOutcomeData.textClass}>{preview.thenAction}</span>,{' '}
        otherwise → <span className={elseOutcomeData.textClass}>{preview.elseAction}</span>
      </div>

      {/* Test Rule Section - Only show when sample data is available */}
      {sampleResponse && (
        <div className="pt-2 mt-1 border-t border-slate-700/30">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const result = evaluateRuleCard(
                  {
                    id: card.id,
                    fieldPath: card.fieldPath,
                    fieldLabel: card.fieldLabel,
                    operator: card.operator || 'equals',
                    value: card.value,
                    thenOutcome: card.thenOutcome,
                    elseOutcome: card.elseOutcome,
                  },
                  sampleResponse
                );
                setTestResult(result);
              }}
              className="flex items-center gap-1.5 px-2 py-1 text-xs bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-md transition-colors"
            >
              <span>🧪</span>
              <span>Test Rule</span>
            </button>

            {testResult && (
              <div className={`flex items-center gap-1.5 text-xs font-medium ${
                testResult.matched ? 'text-green-400' : 'text-amber-400'
              }`}>
                <span>{testResult.matched ? '✓' : '✗'}</span>
                <span>
                  Result: {testResult.outcome.replace('_', ' ').toUpperCase()}
                </span>
              </div>
            )}
          </div>

          {testResult && (
            <div className="mt-1.5 p-2 bg-slate-900/50 rounded text-xs">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-400">
                <span>
                  Field: <code className="text-blue-300">{testResult.fieldPath}</code>
                </span>
                <span>
                  Actual: <code className={testResult.matched ? 'text-green-300' : 'text-amber-300'}>
                    {testResult.actualValue === undefined ? 'undefined' : JSON.stringify(testResult.actualValue)}
                  </code>
                </span>
                {testResult.expectedValue !== undefined && (
                  <span>
                    Expected: <code className="text-slate-300">
                      {JSON.stringify(testResult.expectedValue)}
                    </code>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
