/**
 * Rule Outcomes - Defines the user-friendly outcome types for the Simple Mode rule builder
 * These map to backend decision types (continue, deny, review)
 */

export type OutcomeType = 'verified' | 'manual_review' | 'not_verified' | 'view_only' | 'stop';

export interface OutcomeDefinition {
  value: OutcomeType;
  label: string;
  color: 'green' | 'yellow' | 'red' | 'blue' | 'gray';
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
  backendDecision: 'continue' | 'deny' | 'review';
  stopProcessing?: boolean;
  description: string;
}

export const OUTCOMES: OutcomeDefinition[] = [
  {
    value: 'verified',
    label: 'Verified',
    color: 'green',
    bgClass: 'bg-green-500/20',
    textClass: 'text-green-400',
    borderClass: 'border-green-500/50',
    dotClass: 'bg-green-400',
    backendDecision: 'continue',
    description: 'Passed verification, continue workflow',
  },
  {
    value: 'manual_review',
    label: 'Manual Review',
    color: 'yellow',
    bgClass: 'bg-yellow-500/20',
    textClass: 'text-yellow-400',
    borderClass: 'border-yellow-500/50',
    dotClass: 'bg-yellow-400',
    backendDecision: 'review',
    description: 'Needs human review before proceeding',
  },
  {
    value: 'not_verified',
    label: 'Not Verified',
    color: 'red',
    bgClass: 'bg-red-500/20',
    textClass: 'text-red-400',
    borderClass: 'border-red-500/50',
    dotClass: 'bg-red-400',
    backendDecision: 'deny',
    description: 'Failed verification, deny the request',
  },
  {
    value: 'view_only',
    label: 'View Only',
    color: 'blue',
    bgClass: 'bg-blue-500/20',
    textClass: 'text-blue-400',
    borderClass: 'border-blue-500/50',
    dotClass: 'bg-blue-400',
    backendDecision: 'continue',
    description: 'Information only, no action required',
  },
  {
    value: 'stop',
    label: 'Stop',
    color: 'gray',
    bgClass: 'bg-slate-500/20',
    textClass: 'text-slate-400',
    borderClass: 'border-slate-500/50',
    dotClass: 'bg-slate-400',
    backendDecision: 'deny',
    stopProcessing: true,
    description: 'Halt the workflow immediately',
  },
];

// Helper to get outcome by value
export function getOutcome(value: OutcomeType): OutcomeDefinition {
  return OUTCOMES.find(o => o.value === value) || OUTCOMES[0];
}

// Helper to get outcome by backend decision
export function getOutcomeByDecision(decision: string, stopProcessing?: boolean): OutcomeDefinition {
  if (decision === 'deny' && stopProcessing) {
    return OUTCOMES.find(o => o.value === 'stop')!;
  }
  if (decision === 'deny') {
    return OUTCOMES.find(o => o.value === 'not_verified')!;
  }
  if (decision === 'review') {
    return OUTCOMES.find(o => o.value === 'manual_review')!;
  }
  // Default to verified for continue
  return OUTCOMES.find(o => o.value === 'verified')!;
}

// Convert outcome to backend action
export function outcomeToAction(outcome: OutcomeType, reason?: string): {
  decision: 'continue' | 'deny' | 'review';
  reason: string;
  stopProcessing?: boolean;
} {
  const def = getOutcome(outcome);
  return {
    decision: def.backendDecision,
    reason: reason || def.description,
    stopProcessing: def.stopProcessing,
  };
}
