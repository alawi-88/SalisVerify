/**
 * Decision Outcomes
 *
 * Unified outcome definitions for workflows, pipelines, and decision rules.
 * Consolidates from:
 * - rule-outcomes.ts
 * - OutcomeDropdown.tsx
 * - OutcomeBadge.tsx
 * - DecisionRulesBuilder.tsx
 */

// Decision/action types
export type DecisionOutcome = 'continue' | 'deny' | 'review' | 'approve';
export type RuleActionType = 'continue' | 'deny' | 'review' | 'goto_section' | 'run_pipeline' | 'evaluate_decision_rules';

// Outcome display configuration
export interface OutcomeConfig {
  id: DecisionOutcome;
  label: string;
  description: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: 'check' | 'x' | 'alert' | 'arrow';
}

// Decision outcomes with display properties
export const DECISION_OUTCOMES: OutcomeConfig[] = [
  {
    id: 'continue',
    label: 'Verified',
    description: 'Verification passed, continue to next step',
    color: 'text-green-400',
    bgColor: 'bg-green-500/20',
    borderColor: 'border-green-500/30',
    icon: 'check',
  },
  {
    id: 'approve',
    label: 'Approved',
    description: 'Final approval - verification complete',
    color: 'text-green-400',
    bgColor: 'bg-green-500/20',
    borderColor: 'border-green-500/30',
    icon: 'check',
  },
  {
    id: 'deny',
    label: 'Denied',
    description: 'Verification failed, reject application',
    color: 'text-red-400',
    bgColor: 'bg-red-500/20',
    borderColor: 'border-red-500/30',
    icon: 'x',
  },
  {
    id: 'review',
    label: 'Manual Review',
    description: 'Requires human review before decision',
    color: 'text-amber-400',
    bgColor: 'bg-amber-500/20',
    borderColor: 'border-amber-500/30',
    icon: 'alert',
  },
];

// Get outcome config by ID
export function getOutcomeConfig(outcomeId: DecisionOutcome | string): OutcomeConfig | undefined {
  return DECISION_OUTCOMES.find(o => o.id === outcomeId);
}

// Get outcome color classes
export function getOutcomeColors(outcomeId: DecisionOutcome | string): {
  text: string;
  bg: string;
  border: string;
} {
  const config = getOutcomeConfig(outcomeId);
  return {
    text: config?.color || 'text-slate-400',
    bg: config?.bgColor || 'bg-slate-500/20',
    border: config?.borderColor || 'border-slate-500/30',
  };
}

// Workflow step status colors (slightly different from outcomes)
export const STEP_STATUS_COLORS: Record<string, { text: string; bg: string; border: string }> = {
  success: {
    text: 'text-green-400',
    bg: 'bg-green-500/20',
    border: 'border-green-500/30',
  },
  pending: {
    text: 'text-amber-400',
    bg: 'bg-amber-500/20',
    border: 'border-amber-500/30',
  },
  error: {
    text: 'text-red-400',
    bg: 'bg-red-500/20',
    border: 'border-red-500/30',
  },
  skipped: {
    text: 'text-slate-400',
    bg: 'bg-slate-500/20',
    border: 'border-slate-500/30',
  },
};

// Verification status (final outcome)
export const VERIFICATION_STATUS = {
  approved: { label: 'Approved', color: 'green' },
  denied: { label: 'Denied', color: 'red' },
  review: { label: 'Manual Review', color: 'amber' },
  pending: { label: 'Pending', color: 'slate' },
  error: { label: 'Error', color: 'red' },
} as const;

// Badge variant by decision
export function getDecisionBadgeVariant(decision: string): 'success' | 'error' | 'warning' | 'info' {
  switch (decision) {
    case 'approve':
    case 'approved':
    case 'continue':
    case 'verified':
      return 'success';
    case 'deny':
    case 'denied':
      return 'error';
    case 'review':
    case 'pending':
      return 'warning';
    default:
      return 'info';
  }
}
