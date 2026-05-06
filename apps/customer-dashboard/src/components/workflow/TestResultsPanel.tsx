'use client';

import { useState } from 'react';

// ============================================
// Types
// ============================================

interface RuleResult {
  ruleName: string;
  matched: boolean;
  decision?: string;
  reason?: string;
  conditionResults?: Array<{
    field: string;
    operator: string;
    expectedValue: unknown;
    actualValue: unknown;
    matched: boolean;
  }>;
}

interface StepResult {
  stepId: string;
  stepName: string;
  provider: string;
  checkType: string;
  status: 'success' | 'error' | 'skipped' | 'pending' | 'running';
  duration?: number;
  response?: Record<string, unknown>;
  error?: string;
  rulesEvaluated?: RuleResult[];
  _debug?: {
    stepDataKeys: string[];
    sampleValues: Record<string, unknown>;
  };
}

interface ExecutionResult {
  id: string;
  status: 'completed' | 'failed' | 'partial';
  decision: 'approved' | 'denied' | 'review';
  riskScore?: number;
  executionTime: number;
  steps: StepResult[];
  finalReason?: string;
}

interface TestResultsPanelProps {
  result: ExecutionResult;
  onRunAgain?: () => void;
  onEditRules?: () => void;
  onPublish?: () => void;
  canPublish?: boolean;
}

// ============================================
// Icons
// ============================================

const CheckCircleIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const XCircleIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const ExclamationCircleIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const ChevronDownIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
);

const ClockIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const SkipIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
  </svg>
);

// ============================================
// Decision Banner Component
// ============================================

function DecisionBanner({ result }: { result: ExecutionResult }) {
  const getDecisionConfig = (decision: string) => {
    switch (decision) {
      case 'approved':
        return {
          icon: <CheckCircleIcon className="w-12 h-12" />,
          label: 'APPROVED',
          bgClass: 'bg-green-500/10 border-green-500/30',
          textClass: 'text-green-400',
          iconClass: 'text-green-400',
        };
      case 'denied':
        return {
          icon: <XCircleIcon className="w-12 h-12" />,
          label: 'REJECTED',
          bgClass: 'bg-red-500/10 border-red-500/30',
          textClass: 'text-red-400',
          iconClass: 'text-red-400',
        };
      case 'review':
        return {
          icon: <ExclamationCircleIcon className="w-12 h-12" />,
          label: 'MANUAL REVIEW',
          bgClass: 'bg-amber-500/10 border-amber-500/30',
          textClass: 'text-amber-400',
          iconClass: 'text-amber-400',
        };
      default:
        return {
          icon: <ExclamationCircleIcon className="w-12 h-12" />,
          label: decision.toUpperCase(),
          bgClass: 'bg-slate-500/10 border-slate-500/30',
          textClass: 'text-slate-400',
          iconClass: 'text-slate-400',
        };
    }
  };

  const config = getDecisionConfig(result.decision);

  return (
    <div className={`border rounded-xl p-6 ${config.bgClass}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className={config.iconClass}>
            {config.icon}
          </div>
          <div>
            <h2 className={`text-3xl font-bold ${config.textClass}`}>
              {config.label}
            </h2>
            {result.finalReason && (
              <p className="text-sm text-slate-400 mt-1">
                Reason: {result.finalReason}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-6">
          {/* Execution Time */}
          <div className="text-right">
            <div className="flex items-center gap-1.5 text-slate-400">
              <ClockIcon className="w-4 h-4" />
              <span className="text-sm">Execution Time</span>
            </div>
            <p className="text-xl font-semibold text-slate-200">
              {result.executionTime}ms
            </p>
          </div>

          {/* Risk Score */}
          {result.riskScore !== undefined && (
            <div className="text-right pl-6 border-l border-slate-700">
              <p className="text-sm text-slate-400">Risk Score</p>
              <p className={`text-3xl font-bold ${
                result.riskScore >= 70 ? 'text-red-400' :
                result.riskScore >= 40 ? 'text-amber-400' :
                'text-green-400'
              }`}>
                {result.riskScore}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================
// Step Result Card Component
// ============================================

// Helper to extract card name from rule name (e.g., "Phone Type - Verified" → "Phone Type")
function extractCardName(ruleName: string): string {
  const dashIndex = ruleName.lastIndexOf(' - ');
  return dashIndex > 0 ? ruleName.substring(0, dashIndex) : ruleName;
}

// Group rules by their source card for cleaner display
interface RuleGroup {
  cardName: string;
  matchedRule?: RuleResult;
  otherRules: RuleResult[];
}

function groupRulesByCard(rules: RuleResult[]): RuleGroup[] {
  const groups: RuleGroup[] = [];
  const seen = new Set<string>();

  for (const rule of rules) {
    const cardName = extractCardName(rule.ruleName);

    if (!seen.has(cardName)) {
      seen.add(cardName);
      const cardRules = rules.filter(r => extractCardName(r.ruleName) === cardName);
      const matched = cardRules.find(r => r.matched);
      groups.push({
        cardName,
        matchedRule: matched,
        otherRules: cardRules.filter(r => !r.matched),
      });
    }
  }

  return groups;
}

function StepResultCard({
  step,
  stepNumber,
  isLast,
  isExpanded,
  onToggle,
}: {
  step: StepResult;
  stepNumber: number;
  isLast: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  // Get the matched rule to determine the step's verification decision
  const matchedRule = step.rulesEvaluated?.find(r => r.matched);

  // Determine visual config based on RULE DECISION (not API status)
  // This fixes the confusing green checkmark + "DENIED" issue
  const getStepVisualConfig = () => {
    // If API call failed, show error state
    if (step.status === 'error') {
      return {
        icon: <XCircleIcon className="w-5 h-5" />,
        bgClass: 'bg-red-500/20',
        textClass: 'text-red-400',
        borderClass: 'border-red-500/30',
        label: 'API Error',
      };
    }

    // If step was skipped
    if (step.status === 'skipped') {
      return {
        icon: <SkipIcon className="w-5 h-5" />,
        bgClass: 'bg-slate-500/20',
        textClass: 'text-slate-400',
        borderClass: 'border-slate-500/30',
        label: 'Skipped',
      };
    }

    // If API succeeded, color is based on the RULE DECISION
    if (matchedRule) {
      switch (matchedRule.decision) {
        case 'deny':
          return {
            icon: <XCircleIcon className="w-5 h-5" />,
            bgClass: 'bg-red-500/20',
            textClass: 'text-red-400',
            borderClass: 'border-red-500/30',
            label: 'Denied',
          };
        case 'review':
          return {
            icon: <ExclamationCircleIcon className="w-5 h-5" />,
            bgClass: 'bg-amber-500/20',
            textClass: 'text-amber-400',
            borderClass: 'border-amber-500/30',
            label: 'Review',
          };
        default:
          return {
            icon: <CheckCircleIcon className="w-5 h-5" />,
            bgClass: 'bg-green-500/20',
            textClass: 'text-green-400',
            borderClass: 'border-green-500/30',
            label: 'Passed',
          };
      }
    }

    // No rules matched or no rules defined - default to success (API worked)
    return {
      icon: <CheckCircleIcon className="w-5 h-5" />,
      bgClass: 'bg-green-500/20',
      textClass: 'text-green-400',
      borderClass: 'border-green-500/30',
      label: 'Passed',
    };
  };

  const statusConfig = getStepVisualConfig();

  // Group rules by their source card for cleaner display
  const ruleGroups = step.rulesEvaluated ? groupRulesByCard(step.rulesEvaluated) : [];

  return (
    <div className={`border ${statusConfig.borderClass} rounded-lg overflow-hidden`}>
      {/* Header - Always Visible */}
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 hover:bg-slate-800/30 transition-colors"
      >
        <div className="flex items-center gap-4">
          {/* Status Icon */}
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${statusConfig.bgClass} ${statusConfig.textClass}`}>
            {statusConfig.icon}
          </div>

          {/* Step Info */}
          <div className="text-left">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Step {stepNumber}</span>
              <span className="text-xs text-slate-600">•</span>
              <span className="text-xs text-slate-500">{step.provider}</span>
            </div>
            <h3 className="font-medium text-slate-200">{step.stepName}</h3>
            <p className="text-xs text-slate-500">{step.checkType}</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* API Status indicator (small, secondary) */}
          {step.status === 'success' && (
            <span className="text-[10px] text-slate-500 bg-slate-800 px-2 py-0.5 rounded">
              API: OK
            </span>
          )}

          {/* Quick Result Summary - shows rule decision */}
          {step.status === 'success' && matchedRule && (
            <div className={`text-right ${
              matchedRule.decision === 'deny' ? 'text-red-400' :
              matchedRule.decision === 'review' ? 'text-amber-400' :
              'text-green-400'
            }`}>
              <span className="text-xs uppercase font-medium">
                {matchedRule.decision === 'deny' ? 'Denied' :
                 matchedRule.decision === 'review' ? 'Review' :
                 'Passed'}
              </span>
              {matchedRule.reason && (
                <p className="text-[10px] text-slate-500 max-w-48 truncate">
                  {matchedRule.reason}
                </p>
              )}
            </div>
          )}

          {/* No rules matched - show passed */}
          {step.status === 'success' && !matchedRule && ruleGroups.length > 0 && (
            <span className="text-xs text-green-400 uppercase font-medium">
              Passed
            </span>
          )}

          {step.status === 'skipped' && (
            <span className="text-xs text-slate-500">
              Workflow stopped before this step
            </span>
          )}

          {/* Duration */}
          {step.duration && (
            <span className="text-xs text-slate-500 font-mono">
              {step.duration}ms
            </span>
          )}

          {/* Expand Icon */}
          <ChevronDownIcon className={`w-5 h-5 text-slate-500 transition-transform ${
            isExpanded ? 'rotate-180' : ''
          }`} />
        </div>
      </button>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="border-t border-slate-700/50 p-4 bg-slate-800/20 space-y-4">
          {/* Error Message */}
          {step.error && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
              <p className="text-sm text-red-400">{step.error}</p>
            </div>
          )}

          {/* Rules Evaluated - Grouped by Card */}
          {ruleGroups.length > 0 && (
            <div>
              <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                Rules Evaluated
              </h4>
              <div className="space-y-3">
                {ruleGroups.map((group, idx) => (
                  <RuleGroupCard key={idx} group={group} />
                ))}
              </div>
            </div>
          )}

          {/* No Rules */}
          {step.status === 'success' && (!step.rulesEvaluated || step.rulesEvaluated.length === 0) && (
            <div className="p-3 bg-slate-800/50 rounded-lg">
              <p className="text-sm text-slate-400">
                No rules defined for this step. Default action was applied.
              </p>
            </div>
          )}

          {/* Raw Response */}
          {step.response && Object.keys(step.response).length > 0 && (
            <details className="group">
              <summary className="cursor-pointer text-xs font-medium text-slate-400 uppercase tracking-wide hover:text-slate-300 transition-colors">
                <span className="group-open:hidden">Show Raw API Response</span>
                <span className="hidden group-open:inline">Hide Raw API Response</span>
              </summary>
              <div className="mt-2 bg-slate-950 rounded-lg p-3 border border-slate-800">
                <pre className="text-xs text-purple-400 overflow-x-auto max-h-64 whitespace-pre-wrap break-words w-full">
                  {JSON.stringify(step.response, null, 2)}
                </pre>
              </div>
            </details>
          )}

          {/* Debug Info (temporary) */}
          {step._debug && (
            <details className="group mt-2">
              <summary className="cursor-pointer text-xs font-medium text-orange-400 uppercase tracking-wide hover:text-orange-300 transition-colors">
                Debug: Step Data Keys
              </summary>
              <div className="mt-2 bg-orange-950/30 rounded-lg p-3 border border-orange-800/50">
                <div className="text-xs space-y-2">
                  <div>
                    <span className="text-orange-400 font-medium">Available keys: </span>
                    <span className="text-slate-300">{step._debug.stepDataKeys.join(', ') || '(none)'}</span>
                  </div>
                  <div>
                    <span className="text-orange-400 font-medium">Sample values:</span>
                    <pre className="text-slate-300 mt-1 overflow-x-auto whitespace-pre-wrap break-words w-full">
                      {JSON.stringify(step._debug.sampleValues, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================
// Rule Group Card Component (Groups THEN/ELSE rules from same card)
// ============================================

function RuleGroupCard({ group }: { group: RuleGroup }) {
  const [showDetails, setShowDetails] = useState(false);

  // Get the outcome label from rule name suffix (e.g., "Phone Type - Verified" → "Verified")
  const getOutcomeFromRuleName = (ruleName: string): string => {
    const dashIndex = ruleName.lastIndexOf(' - ');
    return dashIndex > 0 ? ruleName.substring(dashIndex + 3) : 'Unknown';
  };

  // Get visual config based on the matched rule's decision
  const getGroupConfig = () => {
    if (!group.matchedRule) {
      // No rule matched - show as neutral/passed
      return {
        bgClass: 'bg-green-500/10',
        borderClass: 'border-green-500/30',
        textClass: 'text-green-400',
        label: 'PASSED',
        icon: '✓',
      };
    }

    switch (group.matchedRule.decision) {
      case 'deny':
        return {
          bgClass: 'bg-red-500/10',
          borderClass: 'border-red-500/30',
          textClass: 'text-red-400',
          label: 'DENIED',
          icon: '✗',
        };
      case 'review':
        return {
          bgClass: 'bg-amber-500/10',
          borderClass: 'border-amber-500/30',
          textClass: 'text-amber-400',
          label: 'REVIEW',
          icon: '!',
        };
      case 'continue':
        return {
          bgClass: 'bg-green-500/10',
          borderClass: 'border-green-500/30',
          textClass: 'text-green-400',
          label: 'PASSED',
          icon: '✓',
        };
      default:
        return {
          bgClass: 'bg-slate-800',
          borderClass: 'border-slate-700',
          textClass: 'text-slate-400',
          label: group.matchedRule.decision?.toUpperCase() || 'MATCHED',
          icon: '•',
        };
    }
  };

  const config = getGroupConfig();
  const matchedConditions = group.matchedRule?.conditionResults || [];

  return (
    <div className={`${config.bgClass} border ${config.borderClass} rounded-lg overflow-hidden`}>
      {/* Main Card Header */}
      <div
        className="flex items-center justify-between p-3 cursor-pointer hover:bg-slate-700/20 transition-colors"
        onClick={() => setShowDetails(!showDetails)}
      >
        <div className="flex items-center gap-3">
          <span className={`text-lg ${config.textClass}`}>{config.icon}</span>
          <div>
            {/* Card name (field name) */}
            <p className="text-sm font-medium text-slate-200">
              {group.cardName}
            </p>
            {/* Show the outcome that matched */}
            {group.matchedRule && (
              <p className="text-xs text-slate-400 mt-0.5">
                Outcome: {getOutcomeFromRuleName(group.matchedRule.ruleName)}
                {group.matchedRule.reason && ` - ${group.matchedRule.reason}`}
              </p>
            )}
            {!group.matchedRule && group.otherRules.length > 0 && (
              <p className="text-xs text-slate-400 mt-0.5">
                Conditions not met - click to see details
              </p>
            )}
            {!group.matchedRule && group.otherRules.length === 0 && (
              <p className="text-xs text-slate-400 mt-0.5">
                No rules configured
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`text-xs font-medium px-2 py-1 rounded ${config.bgClass} ${config.textClass} border ${config.borderClass}`}>
            {config.label}
          </span>
          <ChevronDownIcon className={`w-4 h-4 text-slate-500 transition-transform ${
            showDetails ? 'rotate-180' : ''
          }`} />
        </div>
      </div>

      {/* Expanded Details */}
      {showDetails && (
        <div className="border-t border-slate-700/50 p-3 bg-slate-900/30 space-y-3">
          {/* Matched Condition Details */}
          {matchedConditions.length > 0 && (
            <div>
              <p className="text-xs text-slate-500 mb-2">Condition that matched:</p>
              <div className="space-y-1">
                {matchedConditions.map((cond, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs font-mono flex-wrap">
                    <span className={cond.matched ? 'text-green-400' : 'text-red-400'}>
                      {cond.matched ? '✓' : '✗'}
                    </span>
                    <span className="text-blue-300">{cond.field.replace('step.data.', '')}</span>
                    <span className="text-slate-500">{formatOperator(cond.operator)}</span>
                    <span className="text-purple-300">{JSON.stringify(cond.expectedValue)}</span>
                    <span className="text-slate-600">→</span>
                    <span className="text-slate-400">Actual:</span>
                    <span className={cond.matched ? 'text-green-300' : 'text-amber-300'}>
                      {JSON.stringify(cond.actualValue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Show condition details for unmatched rules (when no rule matched) */}
          {!group.matchedRule && group.otherRules.length > 0 && (
            <div>
              <p className="text-xs text-slate-500 mb-2">Why no rule matched:</p>
              <div className="space-y-3">
                {group.otherRules.map((rule, ruleIdx) => (
                  <div key={ruleIdx} className="pl-2 border-l border-slate-700">
                    <p className="text-xs text-slate-400 mb-1">
                      {getOutcomeFromRuleName(rule.ruleName)}:
                    </p>
                    {rule.conditionResults && rule.conditionResults.length > 0 ? (
                      <div className="space-y-1">
                        {rule.conditionResults.map((cond, condIdx) => (
                          <div key={condIdx} className="flex items-center gap-2 text-xs font-mono flex-wrap">
                            <span className={cond.matched ? 'text-green-400' : 'text-red-400'}>
                              {cond.matched ? '✓' : '✗'}
                            </span>
                            <span className="text-blue-300">{cond.field.replace('step.data.', '')}</span>
                            <span className="text-slate-500">{formatOperator(cond.operator)}</span>
                            <span className="text-purple-300">{JSON.stringify(cond.expectedValue)}</span>
                            <span className="text-slate-600">→</span>
                            <span className="text-slate-400">Actual:</span>
                            <span className={cond.matched ? 'text-green-300' : 'text-amber-300'}>
                              {JSON.stringify(cond.actualValue)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 italic">No condition details available</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Other rules (not matched) - only show when we have a matched rule */}
          {group.matchedRule && group.otherRules.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-slate-500 hover:text-slate-400">
                {group.otherRules.length} other outcome{group.otherRules.length > 1 ? 's' : ''} not triggered
              </summary>
              <div className="mt-2 pl-2 border-l border-slate-700 space-y-1">
                {group.otherRules.map((rule, idx) => (
                  <div key={idx} className="text-slate-500">
                    <span className="text-slate-600">○</span>{' '}
                    {getOutcomeFromRuleName(rule.ruleName)}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

// Helper to format operator for display
function formatOperator(operator: string): string {
  const labels: Record<string, string> = {
    equals: '=',
    not_equals: '≠',
    greater_than: '>',
    less_than: '<',
    greater_than_or_equals: '≥',
    less_than_or_equals: '≤',
    contains: 'contains',
    not_contains: 'does not contain',
    is_true: 'is true',
    is_false: 'is false',
    is_null: 'is null',
    is_not_null: 'is not null',
    is_empty: 'is empty',
    is_not_empty: 'is not empty',
    in_list: 'in',
    not_in_list: 'not in',
  };
  return labels[operator] || operator;
}

// ============================================
// Legacy Rule Result Card Component (kept for reference)
// ============================================

function RuleResultCard({ rule }: { rule: RuleResult }) {
  const [showDetails, setShowDetails] = useState(false);

  const getDecisionConfig = (decision?: string, matched?: boolean) => {
    if (!matched) {
      return {
        bgClass: 'bg-slate-800',
        borderClass: 'border-slate-700',
        textClass: 'text-slate-500',
        label: 'Not Matched',
        icon: '○',
      };
    }

    switch (decision) {
      case 'deny':
        return {
          bgClass: 'bg-red-500/10',
          borderClass: 'border-red-500/30',
          textClass: 'text-red-400',
          label: 'DENY',
          icon: '✗',
        };
      case 'review':
        return {
          bgClass: 'bg-amber-500/10',
          borderClass: 'border-amber-500/30',
          textClass: 'text-amber-400',
          label: 'REVIEW',
          icon: '!',
        };
      case 'continue':
        return {
          bgClass: 'bg-green-500/10',
          borderClass: 'border-green-500/30',
          textClass: 'text-green-400',
          label: 'CONTINUE',
          icon: '✓',
        };
      default:
        return {
          bgClass: 'bg-slate-800',
          borderClass: 'border-slate-700',
          textClass: 'text-slate-400',
          label: decision?.toUpperCase() || 'MATCHED',
          icon: '•',
        };
    }
  };

  const config = getDecisionConfig(rule.decision, rule.matched);

  return (
    <div className={`${config.bgClass} border ${config.borderClass} rounded-lg overflow-hidden`}>
      <div
        className="flex items-center justify-between p-3 cursor-pointer hover:bg-slate-700/20 transition-colors"
        onClick={() => setShowDetails(!showDetails)}
      >
        <div className="flex items-center gap-3">
          <span className={`text-lg ${config.textClass}`}>{config.icon}</span>
          <div>
            <p className={`text-sm font-medium ${rule.matched ? 'text-slate-200' : 'text-slate-500'}`}>
              {rule.ruleName}
            </p>
            {rule.matched && rule.reason && (
              <p className="text-xs text-slate-400 mt-0.5">
                {rule.reason}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`text-xs font-medium px-2 py-0.5 rounded ${config.bgClass} ${config.textClass} border ${config.borderClass}`}>
            {config.label}
          </span>
          {rule.conditionResults && rule.conditionResults.length > 0 && (
            <ChevronDownIcon className={`w-4 h-4 text-slate-500 transition-transform ${
              showDetails ? 'rotate-180' : ''
            }`} />
          )}
        </div>
      </div>

      {/* Condition Details */}
      {showDetails && rule.conditionResults && rule.conditionResults.length > 0 && (
        <div className="border-t border-slate-700/50 p-3 bg-slate-900/30">
          <p className="text-xs text-slate-500 mb-2">Condition Details:</p>
          <div className="space-y-1">
            {rule.conditionResults.map((cond, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs font-mono">
                <span className={cond.matched ? 'text-green-400' : 'text-red-400'}>
                  {cond.matched ? '✓' : '✗'}
                </span>
                <span className="text-blue-300">{cond.field}</span>
                <span className="text-slate-500">{cond.operator}</span>
                <span className="text-purple-300">{JSON.stringify(cond.expectedValue)}</span>
                <span className="text-slate-600">=</span>
                <span className={cond.matched ? 'text-green-300' : 'text-amber-300'}>
                  {JSON.stringify(cond.actualValue)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================
// Main Component
// ============================================

export default function TestResultsPanel({
  result,
  onRunAgain,
  onEditRules,
  onPublish,
  canPublish,
}: TestResultsPanelProps) {
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(() => {
    // Auto-expand steps with errors or matched rules
    const autoExpand = new Set<string>();
    result.steps.forEach(step => {
      if (step.status === 'error' || step.rulesEvaluated?.some(r => r.matched)) {
        autoExpand.add(step.stepId);
      }
    });
    return autoExpand;
  });

  const toggleStep = (stepId: string) => {
    setExpandedSteps(prev => {
      const next = new Set(prev);
      if (next.has(stepId)) {
        next.delete(stepId);
      } else {
        next.add(stepId);
      }
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-200 flex items-center gap-2">
          <span className="text-xl">🧪</span>
          Test Results
        </h2>
        <span className="text-xs text-slate-500">
          ID: {result.id.slice(0, 8)}...
        </span>
      </div>

      {/* Decision Banner */}
      <DecisionBanner result={result} />

      {/* Step Results */}
      <div>
        <h3 className="text-sm font-medium text-slate-400 uppercase tracking-wide mb-3">
          Step-by-Step Results
        </h3>
        <div className="space-y-3">
          {result.steps.map((step, idx) => (
            <StepResultCard
              key={step.stepId}
              step={step}
              stepNumber={idx + 1}
              isLast={idx === result.steps.length - 1}
              isExpanded={expandedSteps.has(step.stepId)}
              onToggle={() => toggleStep(step.stepId)}
            />
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-center gap-3 pt-4 border-t border-slate-700/50">
        {onRunAgain && (
          <button
            onClick={onRunAgain}
            className="px-4 py-2 text-sm bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Run Again
          </button>
        )}
        {onEditRules && (
          <button
            onClick={onEditRules}
            className="px-4 py-2 text-sm bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Edit Rules
          </button>
        )}
        {onPublish && canPublish && (
          <button
            onClick={onPublish}
            className="px-4 py-2 text-sm bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            Publish Workflow
          </button>
        )}
      </div>
    </div>
  );
}
