'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StepRule, RuleCondition, api, RuleField, StepDefaultAction } from '@/lib/api';
import { canShowAsCards } from '@/lib/rule-card-transform';
import { getDefaultValue, getDecisionColor, getDecisionBorderColor } from '@/lib/rule-utils';
import SimpleRulesBuilder from './SimpleRulesBuilder';
import { SampleResponseViewer } from './SampleResponseViewer';
import { RuleTemplatesDropdown, SampleDataPanel, FieldTooltip, RulePreview } from './rules';
import { OPERATORS_BY_TYPE } from '@salis/shared';
import { ValueInput, OperatorSelector } from '@/components/rules';

type RuleBuilderMode = 'simple' | 'advanced';

interface StepRulesBuilderProps {
  rules: StepRule[];
  defaultAction?: StepDefaultAction;
  onChange: (rules: StepRule[], defaultAction?: StepDefaultAction) => void;
  stepName: string;
  providerCode: string;
  checkType: string;
}

// Technical metadata fields available for all check types (system-level fields)
const SYSTEM_FIELDS: RuleField[] = [
  { path: 'step.status', label: 'Step Status', type: 'string', description: 'Status of the step execution (success, error, timeout)' },
  { path: 'step.resultCode', label: 'Result Code', type: 'string', description: 'Provider-specific result code' },
  { path: 'step.latencyMs', label: 'Latency (ms)', type: 'number', description: 'Time taken by the provider to respond' },
];

export default function StepRulesBuilder({
  rules,
  defaultAction,
  onChange,
  stepName,
  providerCode,
  checkType
}: StepRulesBuilderProps) {
  const [expanded, setExpanded] = useState(rules.length > 0);
  const [sampleDataCollapsed, setSampleDataCollapsed] = useState(true);

  // Determine initial mode based on rule complexity
  const canUseSimpleMode = canShowAsCards(rules);
  const [mode, setMode] = useState<RuleBuilderMode>(canUseSimpleMode ? 'simple' : 'advanced');

  // Fetch rule fields from provider catalog API
  const { data: apiFields, isLoading, isError, error } = useQuery({
    queryKey: ['ruleFields', providerCode, checkType],
    queryFn: () => api.providerCatalog.getRuleFields(providerCode, checkType),
    staleTime: 1000 * 60 * 10,
    retry: 2, // Retry twice before giving up
    enabled: Boolean(providerCode && checkType), // Only fetch when we have both values
  });

  // Fetch sample response for rule testing
  const { data: sampleResponse } = useQuery({
    queryKey: ['sampleResponse', providerCode, checkType],
    queryFn: () => api.providerCatalog.getSampleResponse(providerCode, checkType),
    staleTime: 1000 * 60 * 10,
    enabled: Boolean(providerCode && checkType),
  });

  // Provider fields come exclusively from the API - no hardcoded fallbacks
  const providerFields: RuleField[] = apiFields || [];

  // Combine provider-specific fields with system fields
  // Provider fields are shown first (business logic), system fields at the end (technical)
  const availableFields = [...providerFields, ...SYSTEM_FIELDS];

  // Determine if rules can be created (need at least one field available)
  const canCreateRules = availableFields.length > 0 && !isError;
  const hasProviderFields = providerFields.length > 0;

  const getDefaultField = () => {
    return availableFields[0]?.path || 'step.status';
  };

  // Sort rules by priority before display
  const sortedRules = [...rules].sort((a, b) => (a.priority || 0) - (b.priority || 0));

  const addRule = () => {
    const defaultField = getDefaultField();
    const fieldType = availableFields.find(f => f.path === defaultField)?.type || 'string';
    const operators = OPERATORS_BY_TYPE[fieldType] || OPERATORS_BY_TYPE['string'];
    const defaultOp = operators[0]?.value || 'equals';

    const newRule: StepRule = {
      id: `rule_${Date.now()}`,
      name: '',
      priority: rules.length + 1,
      conditions: {
        logic: 'AND',
        conditions: [{ field: defaultField, operator: defaultOp, value: getDefaultValue(fieldType) }],
      },
      action: {
        decision: 'deny',
        reason: '',
        stopProcessing: true,
      },
    };
    onChange([...rules, newRule], defaultAction);
    setExpanded(true);
  };

  const updateRule = (ruleId: string, updates: Partial<StepRule>) => {
    const newRules = rules.map(r => r.id === ruleId ? { ...r, ...updates } : r);
    onChange(newRules, defaultAction);
  };

  const removeRule = (ruleId: string) => {
    onChange(rules.filter(r => r.id !== ruleId), defaultAction);
  };

  const moveRule = (ruleId: string, direction: 'up' | 'down') => {
    const sorted = [...rules].sort((a, b) => (a.priority || 0) - (b.priority || 0));
    const index = sorted.findIndex(r => r.id === ruleId);
    if (index === -1) return;

    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= sorted.length) return;

    // Swap priorities
    const temp = sorted[index].priority;
    sorted[index].priority = sorted[newIndex].priority;
    sorted[newIndex].priority = temp;

    onChange(sorted, defaultAction);
  };

  const updateDefaultAction = (field: 'decision' | 'reason', value: string) => {
    const currentDecision = defaultAction?.decision || 'continue';
    const currentReason = defaultAction?.reason || '';

    const newDefault: StepDefaultAction = {
      decision: field === 'decision' ? (value as 'continue' | 'deny' | 'review') : currentDecision,
      reason: field === 'reason' ? value : currentReason,
    };
    onChange(rules, newDefault);
  };

  const addCondition = (ruleId: string) => {
    const rule = rules.find(r => r.id === ruleId);
    if (!rule) return;

    const defaultField = getDefaultField();
    const fieldType = availableFields.find(f => f.path === defaultField)?.type || 'string';
    const operators = OPERATORS_BY_TYPE[fieldType] || OPERATORS_BY_TYPE['string'];
    const defaultOp = operators[0]?.value || 'equals';

    const newCondition: RuleCondition = {
      field: defaultField,
      operator: defaultOp,
      value: getDefaultValue(fieldType),
    };
    updateRule(ruleId, {
      conditions: {
        ...rule.conditions,
        conditions: [...rule.conditions.conditions, newCondition],
      },
    });
  };

  const updateCondition = (ruleId: string, condIndex: number, updates: Partial<RuleCondition>) => {
    const rule = rules.find(r => r.id === ruleId);
    if (!rule) return;

    const newConditions = [...rule.conditions.conditions];
    newConditions[condIndex] = { ...newConditions[condIndex], ...updates } as RuleCondition;
    updateRule(ruleId, {
      conditions: { ...rule.conditions, conditions: newConditions },
    });
  };

  const removeCondition = (ruleId: string, condIndex: number) => {
    const rule = rules.find(r => r.id === ruleId);
    if (!rule) return;

    const newConditions = rule.conditions.conditions.filter((_, i) => i !== condIndex);
    updateRule(ruleId, {
      conditions: { ...rule.conditions, conditions: newConditions },
    });
  };

  const getFieldType = (fieldPath: string) => {
    const field = availableFields.find(f => f.path === fieldPath);
    return field?.type || 'string';
  };

  const getOperatorsForField = (fieldPath: string) => {
    const fieldType = getFieldType(fieldPath);
    // Return type-specific operators, fallback to string operators
    return OPERATORS_BY_TYPE[fieldType] || OPERATORS_BY_TYPE['string'];
  };

  const operatorNeedsValue = (operator: string, fieldType: string) => {
    const ops = OPERATORS_BY_TYPE[fieldType] || OPERATORS_BY_TYPE['string'];
    const op = ops.find(o => o.value === operator);
    return op?.requiresValue ?? true;
  };

  return (
    <div className="mt-4 border-t border-slate-700/50 pt-4">
      {/* Sample Response Viewer - shows admin-configured sample for rule testing */}
      {mode === 'simple' && (
        <div className="mb-4">
          <SampleResponseViewer
            sampleResponse={sampleResponse ?? null}
            providerName={providerCode}
            checkTypeName={checkType}
            isLoading={isLoading}
            error={isError ? `Failed to load sample response for ${providerCode}/${checkType}` : undefined}
          />
        </div>
      )}

      {/* Header with mode toggle */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-slate-300">
          Decision Rules ({rules.length})
          {rules.length > 0 && (
            <span className="ml-2 text-xs text-slate-500">
              {rules.filter(r => r.action.decision === 'deny').length} deny,{' '}
              {rules.filter(r => r.action.decision === 'review').length} review
            </span>
          )}
        </span>

        {/* Mode toggle */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
            <button
              type="button"
              onClick={() => setMode('simple')}
              className={`px-3 py-1 text-xs font-medium rounded transition-all ${
                mode === 'simple'
                  ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              onClick={() => setMode('advanced')}
              className={`px-3 py-1 text-xs font-medium rounded transition-all ${
                mode === 'advanced'
                  ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Advanced
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="btn-secondary text-xs py-1 px-3"
          >
            {expanded ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {/* Complex rules warning */}
      {mode === 'simple' && !canUseSimpleMode && rules.length > 0 && (
        <div className="mb-3 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
          <div className="flex items-start gap-2">
            <svg className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="text-xs font-medium text-amber-400">Complex rules detected</p>
              <p className="text-[10px] text-amber-300/70 mt-0.5">
                Some rules use advanced AND/OR logic. Switch to Advanced mode to edit them.
              </p>
            </div>
          </div>
        </div>
      )}

      {expanded && (
        <>
          {/* Simple Mode - Card-based UI */}
          {mode === 'simple' && (
            <SimpleRulesBuilder
              rules={rules}
              defaultAction={defaultAction}
              onChange={onChange}
              providerFields={providerFields}
              sampleResponse={sampleResponse}
            />
          )}

          {/* Advanced Mode - Original AND/OR builder */}
          {mode === 'advanced' && (
        <div className="mt-3 space-y-4">
          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
              <svg className="animate-spin h-4 w-4 text-purple-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Loading rule fields for {checkType}...
            </div>
          )}

          {isError && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
              <div className="flex items-start gap-2">
                <svg className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-red-400">Failed to load rule fields</p>
                  <p className="text-xs text-red-300/70 mt-1">
                    Could not fetch rule fields for <strong>{providerCode}/{checkType}</strong> from the server.
                    This check type may not have rule fields configured by an administrator.
                  </p>
                  <p className="text-xs text-slate-400 mt-2">
                    You can still create rules using system fields (step status, latency) below,
                    or contact your administrator to configure rule fields for this provider.
                  </p>
                </div>
              </div>
            </div>
          )}

          {!isLoading && !isError && !hasProviderFields && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              <div className="flex items-start gap-2">
                <svg className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-amber-400">No provider-specific fields available</p>
                  <p className="text-xs text-amber-300/70 mt-1">
                    The check type <strong>{checkType}</strong> doesn&apos;t have provider-specific rule fields configured.
                    Only system fields are available for creating rules.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Sample Data Panel - shows available fields with sample values */}
          {!isLoading && hasProviderFields && (
            <SampleDataPanel
              fields={providerFields}
              isCollapsed={sampleDataCollapsed}
              onToggle={() => setSampleDataCollapsed(!sampleDataCollapsed)}
            />
          )}

          {/* Explanation box */}
          <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-3 text-xs text-purple-300">
            <p className="font-medium mb-1 text-purple-200">How rules work:</p>
            <p>Rules are evaluated in priority order (1 first). When a rule matches:</p>
            <ul className="list-disc list-inside mt-1 space-y-0.5">
              <li><strong className="text-red-400">DENY</strong> - Immediately reject the application</li>
              <li><strong className="text-yellow-400">REVIEW</strong> - Flag for manual review (continues checking other rules)</li>
              <li><strong className="text-green-400">CONTINUE</strong> - Proceed to next rule or step</li>
            </ul>
            <p className="mt-1">If no rules match, the <strong className="text-slate-200">Default Action</strong> is used.</p>
          </div>

          {/* Rules list */}
          {sortedRules.length === 0 ? (
            <div className="text-center py-6 border border-dashed border-slate-600 rounded-lg bg-slate-800/30">
              <p className="text-sm text-slate-400 mb-2">No rules defined</p>
              <p className="text-xs text-slate-500 mb-3">
                All responses will use the default action below
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={addRule}
                  className="btn-primary text-sm"
                >
                  + Add First Rule
                </button>
                <RuleTemplatesDropdown
                  fields={availableFields}
                  rulesCount={rules.length}
                  onAddRule={(newRule) => {
                    onChange([...rules, newRule], defaultAction);
                    setExpanded(true);
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedRules.map((rule, index) => (
                <div
                  key={rule.id}
                  className={`border border-l-4 rounded-lg overflow-hidden ${getDecisionColor(rule.action.decision)} ${getDecisionBorderColor(rule.action.decision)}`}
                >
                  {/* Rule header with decision badge */}
                  <div className="flex items-center gap-2 p-3 bg-slate-800 border-b border-slate-700">
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => moveRule(rule.id, 'up')}
                        disabled={index === 0}
                        className="text-slate-500 hover:text-slate-300 disabled:opacity-30 text-xs"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRule(rule.id, 'down')}
                        disabled={index === sortedRules.length - 1}
                        className="text-slate-500 hover:text-slate-300 disabled:opacity-30 text-xs"
                      >
                        ▼
                      </button>
                    </div>
                    <span className="text-xs font-bold text-slate-500 w-6">#{rule.priority}</span>
                    {/* Decision badge for quick visual reference */}
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                      rule.action.decision === 'deny' ? 'bg-red-500/30 text-red-300' :
                      rule.action.decision === 'review' ? 'bg-yellow-500/30 text-yellow-300' :
                      'bg-green-500/30 text-green-300'
                    }`}>
                      {rule.action.decision}
                    </span>
                    <input
                      type="text"
                      className="input text-sm flex-1"
                      placeholder="Rule name (e.g., 'Very low credit - immediate deny')"
                      value={rule.name}
                      onChange={(e) => updateRule(rule.id, { name: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => removeRule(rule.id)}
                      className="text-red-400 hover:text-red-300 text-xs px-2"
                    >
                      Delete
                    </button>
                  </div>

                  <div className="p-3 space-y-3 bg-slate-800/50">
                    {/* Conditions */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase text-slate-400">When</span>
                        <select
                          className="select text-xs py-1 w-20"
                          value={rule.conditions.logic}
                          onChange={(e) =>
                            updateRule(rule.id, {
                              conditions: { ...rule.conditions, logic: e.target.value as 'AND' | 'OR' },
                            })
                          }
                        >
                          <option value="AND">ALL</option>
                          <option value="OR">ANY</option>
                        </select>
                        <span className="text-xs text-slate-500">these are true:</span>
                      </div>

                      {rule.conditions.conditions.map((cond, condIndex) => {
                        const condition = cond as RuleCondition;
                        const fieldType = getFieldType(condition.field);
                        const needsValue = operatorNeedsValue(condition.operator, fieldType);
                        const selectedField = availableFields.find(f => f.path === condition.field);

                        return (
                          <div key={condIndex} className="flex items-center gap-2 ml-4 bg-slate-900/50 rounded p-2 border border-slate-700 flex-wrap">
                            {/* Field selector with grouped options */}
                            <div className="flex items-center">
                              <select
                                className="select text-xs py-1"
                                style={{ minWidth: '180px' }}
                                value={condition.field}
                                onChange={(e) => {
                                  const newFieldType = getFieldType(e.target.value);
                                  const newOperators = OPERATORS_BY_TYPE[newFieldType] || OPERATORS_BY_TYPE['string'];
                                  const defaultOp = newOperators[0]?.value || 'equals';
                                  updateCondition(rule.id, condIndex, {
                                    field: e.target.value,
                                    operator: defaultOp,
                                    value: getDefaultValue(newFieldType)
                                  });
                                }}
                              >
                                {providerFields.length > 0 && (
                                  <optgroup label="Provider Data">
                                    {providerFields.map((f) => (
                                      <option key={f.path} value={f.path}>
                                        {f.label} ({f.type})
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                <optgroup label="System Fields">
                                  {SYSTEM_FIELDS.map((f) => (
                                    <option key={f.path} value={f.path}>
                                      {f.label} ({f.type})
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                              <FieldTooltip description={selectedField?.description} />
                            </div>

                            {/* Operator selector with grouped Common/Advanced options */}
                            <OperatorSelector
                              fieldType={fieldType}
                              value={condition.operator}
                              onChange={(op) => updateCondition(rule.id, condIndex, { operator: op })}
                            />

                            {/* Value input - type-aware */}
                            {needsValue && (
                              <ValueInput
                                fieldType={fieldType}
                                operator={condition.operator}
                                value={condition.value}
                                onChange={(val) => updateCondition(rule.id, condIndex, { value: val })}
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => removeCondition(rule.id, condIndex)}
                              className="text-red-400 hover:text-red-300 text-sm px-1"
                              title="Remove condition"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => addCondition(rule.id)}
                        className="text-xs text-purple-400 hover:text-purple-300 ml-4"
                      >
                        + Add condition
                      </button>
                    </div>

                    {/* Action */}
                    <div className="flex items-center gap-2 pt-3 border-t border-slate-700">
                      <span className="text-xs font-bold uppercase text-slate-400">Then</span>
                      <select
                        className={`select text-xs py-1 font-bold ${getDecisionColor(rule.action.decision)}`}
                        value={rule.action.decision}
                        onChange={(e) =>
                          updateRule(rule.id, {
                            action: { ...rule.action, decision: e.target.value as 'continue' | 'deny' | 'review' },
                          })
                        }
                      >
                        <option value="deny">DENY</option>
                        <option value="review">REVIEW</option>
                        <option value="continue">CONTINUE</option>
                      </select>
                      <input
                        type="text"
                        className="input text-xs py-1 flex-1"
                        placeholder="Reason shown to user/reviewer"
                        value={rule.action.reason || ''}
                        onChange={(e) =>
                          updateRule(rule.id, {
                            action: { ...rule.action, reason: e.target.value },
                          })
                        }
                      />
                    </div>

                    {/* Stop processing option */}
                    {rule.action.decision !== 'deny' && (
                      <label className="flex items-center gap-2 text-xs text-slate-400">
                        <input
                          type="checkbox"
                          className="rounded border-slate-600 bg-slate-700 text-purple-500 focus:ring-purple-500"
                          checked={rule.action.stopProcessing || false}
                          onChange={(e) =>
                            updateRule(rule.id, {
                              action: { ...rule.action, stopProcessing: e.target.checked },
                            })
                          }
                        />
                        Stop evaluating more rules after this matches
                      </label>
                    )}

                    {/* Natural language preview */}
                    <RulePreview rule={rule} fields={availableFields} />
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={addRule}
                  className="btn-secondary text-sm"
                >
                  + Add Another Rule
                </button>
                <RuleTemplatesDropdown
                  fields={availableFields}
                  rulesCount={rules.length}
                  onAddRule={(newRule) => {
                    onChange([...rules, newRule], defaultAction);
                    setExpanded(true);
                  }}
                />
              </div>
            </div>
          )}

          {/* Preview logic flow */}
          {sortedRules.length > 0 && (
            <div className="mt-4 p-3 bg-slate-800/50 border border-slate-700 rounded-lg">
              <p className="text-xs font-bold text-slate-400 mb-2">Rule Evaluation Flow:</p>
              <div className="space-y-1 text-xs font-mono text-slate-400">
                {sortedRules.map((rule, i) => (
                  <div key={rule.id} className="flex items-center gap-1">
                    <span className="text-slate-500">{i + 1}.</span>
                    <span>
                      {rule.conditions.conditions.length > 0
                        ? `IF ${rule.name || `(unnamed rule #${rule.priority})`}`
                        : 'IF conditions match'}
                    </span>
                    <span className="text-slate-600">→</span>
                    <span className={`font-bold ${
                      rule.action.decision === 'deny' ? 'text-red-400' :
                      rule.action.decision === 'review' ? 'text-yellow-400' : 'text-green-400'
                    }`}>
                      {rule.action.decision.toUpperCase()}
                    </span>
                    {rule.action.stopProcessing && rule.action.decision !== 'deny' && (
                      <span className="text-slate-500">(stop)</span>
                    )}
                  </div>
                ))}
                <div className="flex items-center gap-1 pt-1 border-t border-slate-600 mt-1">
                  <span className="text-slate-500">*</span>
                  <span>ELSE (no rules matched)</span>
                  <span className="text-slate-600">→</span>
                  <span className={`font-bold ${
                    (defaultAction?.decision || 'continue') === 'deny' ? 'text-red-400' :
                    (defaultAction?.decision || 'continue') === 'review' ? 'text-yellow-400' : 'text-green-400'
                  }`}>
                    {(defaultAction?.decision || 'continue').toUpperCase()}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
          )}
        </>
      )}

      {/* Default Action - Only show in Advanced mode (Simple mode has its own Default Outcome section) */}
      {mode === 'advanced' && (
        <div className="mt-4 p-4 bg-slate-800/50 border border-slate-700 rounded-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-slate-200">Default Action</span>
            <span className="text-xs text-slate-500">
              Used when no rules match
            </span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-slate-400">If no rules match →</span>
            <select
              className={`select text-sm py-2 px-3 font-bold ${getDecisionColor(defaultAction?.decision || 'continue')}`}
              value={defaultAction?.decision || 'continue'}
              onChange={(e) => updateDefaultAction('decision', e.target.value)}
            >
              <option value="continue">CONTINUE (Approve)</option>
              <option value="review">REVIEW</option>
              <option value="deny">DENY</option>
            </select>
            <input
              type="text"
              className="input text-sm py-2 flex-1 min-w-0 sm:min-w-[200px]"
              placeholder="Reason (e.g., 'All checks passed')"
              value={defaultAction?.reason || ''}
              onChange={(e) => updateDefaultAction('reason', e.target.value)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
