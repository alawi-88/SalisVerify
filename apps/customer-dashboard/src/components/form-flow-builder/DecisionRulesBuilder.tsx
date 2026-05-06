'use client';

import { useState, useCallback, useMemo } from 'react';
import {
  DecisionRule,
  DecisionRuleConditions,
  RuleCondition,
  FormFlowSection,
  EnrichmentPipeline,
} from '@/lib/api';
import { operatorRequiresValue, ConditionOperator } from '@salis/shared';
import { SimpleOperatorSelector } from '@/components/rules';
import { FieldPathPicker } from './FieldPathPicker';
import { ProviderOption } from './PipelineBuilder';

// ============================================================================
// Rule Testing Types & Utils
// ============================================================================

interface RuleTestResult {
  ruleId: string;
  ruleName: string;
  matches: boolean;
  conditionResults: {
    field: string;
    operator: string;
    expectedValue: unknown;
    actualValue: unknown;
    matches: boolean;
  }[];
  action: DecisionRule['action'];
}

/**
 * Get a nested value from an object using a dot-notation path
 */
function getValueByPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }

  return current;
}

/**
 * Evaluate a single condition against test data
 */
function evaluateTestCondition(
  condition: RuleCondition,
  testData: Record<string, unknown>
): { matches: boolean; actualValue: unknown } {
  const actualValue = getValueByPath(testData, condition.field);

  // Use the shared evaluateCondition function if available, or fallback to basic evaluation
  const matches = evaluateConditionBasic(condition.operator, actualValue, condition.value);

  return { matches, actualValue };
}

/**
 * Basic condition evaluation (fallback)
 */
function evaluateConditionBasic(operator: string, actual: unknown, expected: unknown): boolean {
  switch (operator) {
    case 'equals':
      return actual === expected || String(actual) === String(expected);
    case 'not_equals':
      return actual !== expected && String(actual) !== String(expected);
    case 'greater_than':
      return Number(actual) > Number(expected);
    case 'greater_than_or_equals':
      return Number(actual) >= Number(expected);
    case 'less_than':
      return Number(actual) < Number(expected);
    case 'less_than_or_equals':
      return Number(actual) <= Number(expected);
    case 'contains':
      return String(actual).toLowerCase().includes(String(expected).toLowerCase());
    case 'not_contains':
      return !String(actual).toLowerCase().includes(String(expected).toLowerCase());
    case 'starts_with':
      return String(actual).toLowerCase().startsWith(String(expected).toLowerCase());
    case 'ends_with':
      return String(actual).toLowerCase().endsWith(String(expected).toLowerCase());
    case 'is_empty':
      return actual === null || actual === undefined || actual === '';
    case 'is_not_empty':
      return actual !== null && actual !== undefined && actual !== '';
    case 'in':
      if (Array.isArray(expected)) {
        return expected.includes(actual);
      }
      return String(expected).split(',').map(s => s.trim()).includes(String(actual));
    case 'not_in':
      if (Array.isArray(expected)) {
        return !expected.includes(actual);
      }
      return !String(expected).split(',').map(s => s.trim()).includes(String(actual));
    default:
      return false;
  }
}

/**
 * Evaluate all rules against test data
 */
function evaluateRulesAgainstTestData(
  rules: DecisionRule[],
  testData: Record<string, unknown>
): RuleTestResult[] {
  return rules.map((rule) => {
    const conditionsArray = Array.isArray(rule.conditions)
      ? rule.conditions
      : rule.conditions?.conditions || [];
    const conditionLogic = Array.isArray(rule.conditions)
      ? 'AND'
      : rule.conditions?.logic || 'AND';

    const conditionResults = conditionsArray.map((condition) => {
      const { matches, actualValue } = evaluateTestCondition(condition, testData);
      return {
        field: condition.field,
        operator: condition.operator,
        expectedValue: condition.value,
        actualValue,
        matches,
      };
    });

    // Determine overall match based on logic
    let matches: boolean;
    if (conditionResults.length === 0) {
      matches = true; // No conditions = always matches
    } else if (conditionLogic === 'AND') {
      matches = conditionResults.every((r) => r.matches);
    } else {
      matches = conditionResults.some((r) => r.matches);
    }

    return {
      ruleId: rule.id,
      ruleName: rule.name,
      matches,
      conditionResults,
      action: rule.action,
    };
  });
}

interface DecisionRulesBuilderProps {
  rules: DecisionRule[];
  sections: FormFlowSection[];
  pipelines?: EnrichmentPipeline[];
  providers?: ProviderOption[];
  onUpdate: (rules: DecisionRule[]) => void;
}

/**
 * DecisionRulesBuilder - Configure final decision rules for form flows
 *
 * These rules evaluate after all pipelines complete to determine the final
 * outcome: approve, deny, review, or redirect to another section.
 */
export function DecisionRulesBuilder({
  rules,
  sections,
  pipelines,
  providers = [],
  onUpdate,
}: DecisionRulesBuilderProps) {
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [isTestPanelOpen, setIsTestPanelOpen] = useState(false);
  const [testResults, setTestResults] = useState<RuleTestResult[] | null>(null);
  const [testDataInput, setTestDataInput] = useState<string>('');

  // Get all enrichment output keys for autocomplete hints
  const enrichmentKeys = pipelines?.flatMap((p) =>
    p.enrichments.map((e) => e.outputKey)
  ) || [];

  // Build a combined sample response from all enrichments for the FieldPathPicker
  const combinedSampleData = useMemo(() => {
    if (!pipelines || !providers.length) return null;

    const combined: Record<string, unknown> = {};

    // For each pipeline's enrichment, find its sample response
    pipelines.forEach((pipeline) => {
      pipeline.enrichments.forEach((enrichment) => {
        // Find the provider
        const provider = providers.find((p) => p.code === enrichment.provider);
        if (!provider) return;

        // Find the check type
        const checkType = provider.checkTypes.find((ct) => ct.code === enrichment.checkType);
        if (!checkType?.sampleResponse) return;

        // Add to combined with the enrichment's outputKey as the prefix
        combined[enrichment.outputKey] = {
          status: 'success',
          data: checkType.sampleResponse,
        };
      });
    });

    return Object.keys(combined).length > 0 ? combined : null;
  }, [pipelines, providers]);

  // Initialize test data input from sample data
  const initializeTestData = useCallback(() => {
    if (combinedSampleData) {
      setTestDataInput(JSON.stringify(combinedSampleData, null, 2));
    } else {
      // Create a template based on enrichment keys
      const template: Record<string, unknown> = {};
      enrichmentKeys.forEach((key) => {
        template[key] = {
          status: 'success',
          data: {
            status: { id: 1, name: 'Example' },
            score: 750,
          },
        };
      });
      setTestDataInput(JSON.stringify(template, null, 2));
    }
  }, [combinedSampleData, enrichmentKeys]);

  // Run dry-run test
  const handleRunTest = useCallback(() => {
    try {
      const testData = JSON.parse(testDataInput);
      const sortedRules = [...rules].sort((a, b) => a.priority - b.priority);
      const results = evaluateRulesAgainstTestData(sortedRules, testData);
      setTestResults(results);
    } catch (error) {
      console.error('Failed to parse test data:', error);
      setTestResults(null);
    }
  }, [testDataInput, rules]);

  // Add a new rule
  const handleAddRule = useCallback(() => {
    const newRule: DecisionRule = {
      id: `decision-rule-${Date.now()}`,
      name: `Rule ${rules.length + 1}`,
      priority: rules.length + 1,
      conditions: {
        logic: 'AND',
        conditions: [],
      },
      action: { type: 'review', reason: 'Manual review required' },
    };

    onUpdate([...rules, newRule]);
    setExpandedRuleId(newRule.id);
  }, [rules, onUpdate]);

  // Update a rule
  const handleUpdateRule = useCallback(
    (ruleId: string, updates: Partial<DecisionRule>) => {
      const newRules = rules.map((r) => {
        if (r.id === ruleId) {
          return { ...r, ...updates };
        }
        return r;
      });
      onUpdate(newRules);
    },
    [rules, onUpdate]
  );

  // Delete a rule
  const handleDeleteRule = useCallback(
    (ruleId: string) => {
      const newRules = rules.filter((r) => r.id !== ruleId);
      // Recalculate priorities
      const reorderedRules = newRules.map((r, index) => ({
        ...r,
        priority: index + 1,
      }));
      onUpdate(reorderedRules);
      if (expandedRuleId === ruleId) {
        setExpandedRuleId(null);
      }
    },
    [rules, onUpdate, expandedRuleId]
  );

  // Move rule up/down
  const handleMoveRule = useCallback(
    (ruleId: string, direction: 'up' | 'down') => {
      const index = rules.findIndex((r) => r.id === ruleId);
      if (
        (direction === 'up' && index === 0) ||
        (direction === 'down' && index === rules.length - 1)
      ) {
        return;
      }

      const newRules = [...rules];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      [newRules[index], newRules[targetIndex]] = [newRules[targetIndex], newRules[index]];

      // Update priorities
      const reorderedRules = newRules.map((r, i) => ({
        ...r,
        priority: i + 1,
      }));
      onUpdate(reorderedRules);
    },
    [rules, onUpdate]
  );

  // Add condition to rule
  const handleAddCondition = useCallback(
    (ruleId: string) => {
      const rule = rules.find((r) => r.id === ruleId);
      if (!rule) return;

      const newCondition: RuleCondition = {
        field: enrichmentKeys[0] ? `${enrichmentKeys[0]}.data.status.id` : '',
        operator: 'equals',
        value: 1,
      };

      handleUpdateRule(ruleId, {
        conditions: {
          ...rule.conditions,
          conditions: [...rule.conditions.conditions, newCondition],
        },
      });
    },
    [rules, enrichmentKeys, handleUpdateRule]
  );

  // Update condition logic (AND/OR)
  const handleUpdateConditionLogic = useCallback(
    (ruleId: string, logic: 'AND' | 'OR') => {
      const rule = rules.find((r) => r.id === ruleId);
      if (!rule) return;

      handleUpdateRule(ruleId, {
        conditions: {
          ...rule.conditions,
          logic,
        },
      });
    },
    [rules, handleUpdateRule]
  );

  // Update condition
  const handleUpdateCondition = useCallback(
    (ruleId: string, conditionIndex: number, updates: Partial<RuleCondition>) => {
      const rule = rules.find((r) => r.id === ruleId);
      if (!rule) return;

      const newConditions = rule.conditions.conditions.map((c, i) => {
        if (i === conditionIndex) {
          return { ...c, ...updates };
        }
        return c;
      });

      handleUpdateRule(ruleId, {
        conditions: {
          ...rule.conditions,
          conditions: newConditions,
        },
      });
    },
    [rules, handleUpdateRule]
  );

  // Delete condition
  const handleDeleteCondition = useCallback(
    (ruleId: string, conditionIndex: number) => {
      const rule = rules.find((r) => r.id === ruleId);
      if (!rule) return;

      const newConditions = rule.conditions.conditions.filter((_, i) => i !== conditionIndex);
      handleUpdateRule(ruleId, {
        conditions: {
          ...rule.conditions,
          conditions: newConditions,
        },
      });
    },
    [rules, handleUpdateRule]
  );

  return (
    <div className="space-y-4">
      {/* Context Banner */}
      {(pipelines?.length || 0) === 0 && rules.length > 0 && (
        <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-300">
          No pipelines configured. Decision rules need pipeline enrichment data to evaluate conditions.
        </div>
      )}
      {(pipelines?.length || 0) > 0 && (
        <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs text-blue-300">
          Rules evaluate after pipeline execution. Available data paths:{' '}
          {enrichmentKeys.length > 0
            ? enrichmentKeys.map(k => <code key={k} className="text-blue-400 bg-blue-500/10 px-1 rounded mx-0.5">{k}</code>)
            : <span className="text-slate-400">none yet</span>
          }
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium text-slate-100">Decision Rules</h3>
          <p className="text-xs text-slate-500 mt-1">
            Rules are evaluated in order (priority). First matching rule determines the outcome.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              initializeTestData();
              setIsTestPanelOpen(true);
            }}
            disabled={rules.length === 0}
            className="px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Test Rules
          </button>
          <button
            onClick={handleAddRule}
            className="px-3 py-1.5 text-xs bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
          >
            + Add Rule
          </button>
        </div>
      </div>

      {/* Test Panel */}
      {isTestPanelOpen && (
        <RuleTestPanel
          testDataInput={testDataInput}
          setTestDataInput={setTestDataInput}
          testResults={testResults}
          onRunTest={handleRunTest}
          onClose={() => {
            setIsTestPanelOpen(false);
            setTestResults(null);
          }}
          combinedSampleData={combinedSampleData}
          onUseSampleData={() => {
            if (combinedSampleData) {
              setTestDataInput(JSON.stringify(combinedSampleData, null, 2));
            }
          }}
        />
      )}

      {/* Sample data warning */}
      {!combinedSampleData && pipelines && pipelines.length > 0 && (
        <div className="flex items-start gap-2 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-400">
          <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div>
            <p className="font-medium">No sample data for field auto-complete</p>
            <p className="text-amber-400/60 mt-0.5">
              Ask your admin to fetch sample responses for providers in the Admin Dashboard.
              Without sample data, you will need to type field paths manually.
            </p>
          </div>
        </div>
      )}

      {/* Rules List */}
      <div className="space-y-2">
        {rules
          .sort((a, b) => a.priority - b.priority)
          .map((rule, index) => (
            <DecisionRuleCard
              key={rule.id}
              rule={rule}
              index={index}
              totalRules={rules.length}
              sections={sections}
              enrichmentKeys={enrichmentKeys}
              sampleData={combinedSampleData}
              isExpanded={expandedRuleId === rule.id}
              onToggleExpand={() =>
                setExpandedRuleId(expandedRuleId === rule.id ? null : rule.id)
              }
              onUpdate={(updates) => handleUpdateRule(rule.id, updates)}
              onDelete={() => handleDeleteRule(rule.id)}
              onMove={(direction) => handleMoveRule(rule.id, direction)}
              onAddCondition={() => handleAddCondition(rule.id)}
              onUpdateCondition={(idx, updates) =>
                handleUpdateCondition(rule.id, idx, updates)
              }
              onDeleteCondition={(idx) => handleDeleteCondition(rule.id, idx)}
              onUpdateConditionLogic={(logic) => handleUpdateConditionLogic(rule.id, logic)}
            />
          ))}

        {rules.length === 0 && (
          <div className="text-center py-8 text-slate-500 text-sm border border-dashed border-slate-700 rounded-lg">
            <p>No decision rules configured.</p>
            <p className="text-xs mt-1">
              Without rules, all submissions will default to &quot;approved&quot;.
            </p>
          </div>
        )}
      </div>

      {/* Default Outcome Hint */}
      {rules.length > 0 && (
        <div className="bg-slate-800/30 border border-slate-700 rounded-lg p-3 text-xs text-slate-400">
          <strong className="text-slate-300">Default outcome:</strong> If no rules match,
          the submission is automatically <span className="text-green-400">approved</span>.
          Add a rule with no conditions as the last rule to change this behavior.
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Decision Rule Card Component
// ============================================================================

interface DecisionRuleCardProps {
  rule: DecisionRule;
  index: number;
  totalRules: number;
  sections: FormFlowSection[];
  enrichmentKeys: string[];
  sampleData: Record<string, unknown> | null;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onUpdate: (updates: Partial<DecisionRule>) => void;
  onDelete: () => void;
  onMove: (direction: 'up' | 'down') => void;
  onAddCondition: () => void;
  onUpdateCondition: (index: number, updates: Partial<RuleCondition>) => void;
  onDeleteCondition: (index: number) => void;
  onUpdateConditionLogic: (logic: 'AND' | 'OR') => void;
}

function DecisionRuleCard({
  rule,
  index,
  totalRules,
  sections,
  enrichmentKeys,
  sampleData,
  isExpanded,
  onToggleExpand,
  onUpdate,
  onDelete,
  onMove,
  onAddCondition,
  onUpdateCondition,
  onDeleteCondition,
  onUpdateConditionLogic,
}: DecisionRuleCardProps) {
  // Get conditions array (handle both old flat format and new object format)
  const conditionsArray = Array.isArray(rule.conditions)
    ? rule.conditions
    : rule.conditions?.conditions || [];
  const conditionLogic = Array.isArray(rule.conditions)
    ? 'AND'
    : rule.conditions?.logic || 'AND';
  const actionType = rule.action?.type || (rule.action as any)?.decision || 'review';
  const getActionColor = () => {
    switch (actionType) {
      case 'approve':
        return 'bg-green-500/20 text-green-300 border-green-500/30';
      case 'deny':
        return 'bg-red-500/20 text-red-300 border-red-500/30';
      case 'review':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
      case 'goto_section':
        return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
      default:
        return 'bg-slate-500/20 text-slate-300 border-slate-500/30';
    }
  };

  const getActionLabel = () => {
    switch (actionType) {
      case 'approve':
        return 'Approve';
      case 'deny':
        return 'Deny';
      case 'review':
        return 'Review';
      case 'goto_section':
        const section = sections.find((s) => s.id === rule.action.sectionId);
        return `Go to: ${section?.name || 'Unknown'}`;
      default:
        return 'Unknown';
    }
  };

  return (
    <div className={`rounded-lg transition-colors ${
      isExpanded ? 'bg-slate-800/50 ring-1 ring-purple-500/30' : 'bg-slate-800/30'
    }`}>
      {/* Header */}
      <div
        className="flex items-center gap-2 p-3 cursor-pointer"
        onClick={onToggleExpand}
      >
        {/* Priority / Order Controls */}
        <div className="flex flex-col">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onMove('up');
            }}
            disabled={index === 0}
            className="text-slate-500 hover:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
            </svg>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onMove('down');
            }}
            disabled={index === totalRules - 1}
            className="text-slate-500 hover:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>

        {/* Priority Badge */}
        <span className="text-xs text-slate-500 font-mono w-6">#{rule.priority}</span>

        {/* Expand Icon */}
        <svg
          className={`w-4 h-4 text-slate-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>

        {/* Rule Name */}
        <span className="flex-1 text-sm text-slate-100">{rule.name}</span>

        {/* Conditions Summary */}
        <span className="text-xs text-slate-500">
          {conditionsArray.length === 0
            ? 'Always'
            : `${conditionsArray.length} condition${conditionsArray.length > 1 ? 's' : ''} (${conditionLogic})`}
        </span>

        {/* Action Badge */}
        <span className={`text-xs px-2 py-0.5 rounded border ${getActionColor()}`}>
          {getActionLabel()}
        </span>

        {/* Delete Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="p-1 text-slate-500 hover:text-red-400 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="px-3 pb-3 border-t border-slate-700 pt-3 space-y-4">
          {/* Rule Name */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Rule Name</label>
            <input
              type="text"
              value={rule.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              className="w-full px-2 py-1.5 text-sm bg-slate-900/50 border border-slate-600 rounded text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
            />
          </div>

          {/* Conditions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500">IF</label>
                {/* AND/OR Logic Toggle */}
                <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
                  <button
                    type="button"
                    onClick={() => onUpdateConditionLogic('AND')}
                    className={`px-2 py-0.5 text-xs font-medium rounded transition-all ${
                      conditionLogic === 'AND'
                        ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ALL
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateConditionLogic('OR')}
                    className={`px-2 py-0.5 text-xs font-medium rounded transition-all ${
                      conditionLogic === 'OR'
                        ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    ANY
                  </button>
                </div>
                <label className="text-xs text-slate-500">
                  {conditionLogic === 'AND' ? 'conditions must be true' : 'condition must be true'}
                </label>
              </div>
              <button
                onClick={onAddCondition}
                className="text-xs text-purple-400 hover:text-purple-300"
              >
                + Add Condition
              </button>
            </div>

            <div className="space-y-2">
              {conditionsArray.map((condition, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-slate-900/30 p-2 rounded">
                    {idx > 0 && (
                      <span className={`text-xs font-medium ${
                        conditionLogic === 'OR' ? 'text-amber-400' : 'text-slate-500'
                      }`}>{conditionLogic}</span>
                    )}
                    <FieldPathPicker
                      value={condition.field}
                      onChange={(path) => onUpdateCondition(idx, { field: path })}
                      sampleData={sampleData}
                      enrichmentKeys={enrichmentKeys}
                      placeholder="e.g., wathiq.data.status.id"
                      className="flex-1"
                    />
                    <SimpleOperatorSelector
                      value={condition.operator}
                      onChange={(op) => onUpdateCondition(idx, { operator: op as ConditionOperator })}
                    />
                    {operatorRequiresValue(condition.operator) && (
                      <input
                        type="text"
                        value={String(condition.value ?? '')}
                        onChange={(e) => {
                          // Try to parse as number if possible
                          const val = e.target.value;
                          const numVal = Number(val);
                          onUpdateCondition(idx, {
                            value: !isNaN(numVal) && val !== '' ? numVal : val,
                          });
                        }}
                        className="w-24 px-2 py-1 text-xs bg-slate-800 border border-slate-600 rounded text-slate-200"
                        placeholder="value"
                      />
                    )}
                    <button
                      onClick={() => onDeleteCondition(idx)}
                      className="p-1 text-slate-500 hover:text-red-400"
                    >
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
              ))}

              {conditionsArray.length === 0 && (
                <div className="text-xs text-slate-500 italic bg-slate-900/30 p-2 rounded">
                  No conditions = always matches (use as default/catch-all rule)
                </div>
              )}
            </div>
          </div>

          {/* Action */}
          <div>
            <label className="block text-xs text-slate-500 mb-2">THEN</label>
            <div className="grid grid-cols-4 gap-2">
              {(['approve', 'deny', 'review', 'goto_section'] as const).map((type) => (
                <button
                  key={type}
                  onClick={() => onUpdate({ action: { type } })}
                  className={`px-3 py-2 text-xs rounded border transition-colors ${
                    actionType === type
                      ? type === 'approve'
                        ? 'bg-green-500/30 border-green-500 text-green-300'
                        : type === 'deny'
                        ? 'bg-red-500/30 border-red-500 text-red-300'
                        : type === 'review'
                        ? 'bg-amber-500/30 border-amber-500 text-amber-300'
                        : 'bg-blue-500/30 border-blue-500 text-blue-300'
                      : 'bg-slate-800/50 border-slate-600 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  {type === 'goto_section' ? 'Go to Section' : type.charAt(0).toUpperCase() + type.slice(1)}
                </button>
              ))}
            </div>

            {/* Action-specific fields */}
            {actionType === 'goto_section' && (
              <select
                value={rule.action.sectionId || ''}
                onChange={(e) => onUpdate({ action: { ...rule.action, sectionId: e.target.value } })}
                className="w-full mt-2 px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
              >
                <option value="">Select section...</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            {(actionType === 'approve' || actionType === 'deny' || actionType === 'review') && (
              <div className="mt-2">
                <label className="block text-xs text-slate-500 mb-1">
                  {actionType === 'approve' ? 'Success Message' : 'Reason'}
                </label>
                <input
                  type="text"
                  value={rule.action?.message || rule.action?.reason || ''}
                  onChange={(e) => {
                    if (actionType === 'approve') {
                      onUpdate({ action: { ...rule.action, message: e.target.value } });
                    } else {
                      onUpdate({ action: { ...rule.action, reason: e.target.value } });
                    }
                  }}
                  className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
                  placeholder={actionType === 'approve' ? 'Verification successful!' : 'Reason for denial/review...'}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Rule Test Panel Component
// ============================================================================

interface RuleTestPanelProps {
  testDataInput: string;
  setTestDataInput: (value: string) => void;
  testResults: RuleTestResult[] | null;
  onRunTest: () => void;
  onClose: () => void;
  combinedSampleData: Record<string, unknown> | null;
  onUseSampleData: () => void;
}

function RuleTestPanel({
  testDataInput,
  setTestDataInput,
  testResults,
  onRunTest,
  onClose,
  combinedSampleData,
  onUseSampleData,
}: RuleTestPanelProps) {
  const [parseError, setParseError] = useState<string | null>(null);

  // Validate JSON on input change
  const handleInputChange = (value: string) => {
    setTestDataInput(value);
    try {
      JSON.parse(value);
      setParseError(null);
    } catch {
      setParseError('Invalid JSON');
    }
  };

  // Find first matching rule
  const firstMatchingRule = testResults?.find((r) => r.matches);

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-800/80 border-b border-slate-700">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
          <span className="text-sm font-medium text-slate-200">Rule Dry-Run Testing</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-200 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 p-4">
        {/* Left: Test Data Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs text-slate-400 font-medium">Test Data (JSON)</label>
            {combinedSampleData && (
              <button
                onClick={onUseSampleData}
                className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
              >
                Use Sample Data
              </button>
            )}
          </div>
          <textarea
            value={testDataInput}
            onChange={(e) => handleInputChange(e.target.value)}
            className={`w-full h-64 px-3 py-2 text-xs font-mono bg-slate-900/50 border rounded text-slate-200 focus:outline-none focus:ring-1 resize-none ${
              parseError ? 'border-red-500 focus:ring-red-500' : 'border-slate-600 focus:ring-emerald-500'
            }`}
            placeholder='{&#10;  "enrichment_key": {&#10;    "status": "success",&#10;    "data": { ... }&#10;  }&#10;}'
          />
          {parseError && (
            <p className="text-xs text-red-400">{parseError}</p>
          )}
          <button
            onClick={onRunTest}
            disabled={!!parseError}
            className="w-full px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Run Test
          </button>
        </div>

        {/* Right: Test Results */}
        <div className="space-y-2">
          <label className="text-xs text-slate-400 font-medium">Results</label>
          <div className="h-64 overflow-y-auto bg-slate-900/30 border border-slate-700 rounded p-2 space-y-2">
            {testResults ? (
              <>
                {/* Summary */}
                <div className={`p-3 rounded-lg border ${
                  firstMatchingRule
                    ? (firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision) === 'approve'
                      ? 'bg-green-500/10 border-green-500/30'
                      : (firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision) === 'deny'
                      ? 'bg-red-500/10 border-red-500/30'
                      : (firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision) === 'review'
                      ? 'bg-amber-500/10 border-amber-500/30'
                      : 'bg-blue-500/10 border-blue-500/30'
                    : 'bg-green-500/10 border-green-500/30'
                }`}>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium ${
                      firstMatchingRule
                        ? (firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision) === 'approve'
                          ? 'text-green-400'
                          : (firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision) === 'deny'
                          ? 'text-red-400'
                          : (firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision) === 'review'
                          ? 'text-amber-400'
                          : 'text-blue-400'
                        : 'text-green-400'
                    }`}>
                      {firstMatchingRule
                        ? `Outcome: ${(firstMatchingRule.action?.type || (firstMatchingRule.action as any)?.decision || 'unknown').toUpperCase()}`
                        : 'Outcome: APPROVE (default)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {firstMatchingRule
                      ? `Rule "${firstMatchingRule.ruleName}" matched`
                      : 'No rules matched, defaulting to approve'}
                  </p>
                </div>

                {/* Rule-by-rule results */}
                <div className="space-y-1">
                  {testResults.map((result) => (
                    <RuleTestResultCard key={result.ruleId} result={result} isFirstMatch={result === firstMatchingRule} />
                  ))}
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 text-sm">
                Click &quot;Run Test&quot; to see results
              </div>
            )}
          </div>
          <p className="text-xs text-slate-500">
            First matching rule determines the outcome. Rules are evaluated in priority order.
          </p>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Rule Test Result Card
// ============================================================================

interface RuleTestResultCardProps {
  result: RuleTestResult;
  isFirstMatch: boolean;
}

function RuleTestResultCard({ result, isFirstMatch }: RuleTestResultCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className={`rounded border ${
      result.matches
        ? isFirstMatch
          ? 'bg-emerald-500/10 border-emerald-500/30'
          : 'bg-slate-800/30 border-slate-600'
        : 'bg-slate-800/20 border-slate-700/50'
    }`}>
      <div
        className="flex items-center gap-2 p-2 cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        {/* Match indicator */}
        <span className={`w-2 h-2 rounded-full ${
          result.matches ? 'bg-emerald-400' : 'bg-slate-600'
        }`} />

        {/* Rule name */}
        <span className={`flex-1 text-xs ${
          result.matches ? 'text-slate-200' : 'text-slate-500'
        }`}>
          {result.ruleName}
        </span>

        {/* First match badge */}
        {isFirstMatch && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-300 border border-emerald-500/50">
            WINNER
          </span>
        )}

        {/* Match status */}
        <span className={`text-[10px] ${result.matches ? 'text-emerald-400' : 'text-slate-500'}`}>
          {result.matches ? 'Match' : 'No Match'}
        </span>

        {/* Expand icon */}
        <svg
          className={`w-3 h-3 text-slate-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </div>

      {/* Expanded condition details */}
      {isExpanded && result.conditionResults.length > 0 && (
        <div className="px-2 pb-2 pt-1 border-t border-slate-700/50 space-y-1">
          {result.conditionResults.map((cond, idx) => (
            <div key={idx} className="flex items-start gap-2 text-[10px]">
              <span className={`mt-0.5 ${cond.matches ? 'text-emerald-400' : 'text-red-400'}`}>
                {cond.matches ? '✓' : '✗'}
              </span>
              <div className="flex-1">
                <span className="text-slate-400">{cond.field}</span>
                <span className="text-slate-500 mx-1">{cond.operator}</span>
                <span className="text-slate-400">{JSON.stringify(cond.expectedValue)}</span>
                <div className="text-slate-500">
                  Actual: <span className={cond.matches ? 'text-emerald-400' : 'text-red-400'}>
                    {JSON.stringify(cond.actualValue) ?? 'undefined'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
