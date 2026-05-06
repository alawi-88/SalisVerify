'use client';

import { StepRule, RuleField } from '@/lib/api';
import { describeRule } from '@/lib/rule-utils';

interface RulePreviewProps {
  rule: StepRule;
  fields: RuleField[];
}

/**
 * Natural language preview for a rule
 * Shows what the rule will do in plain English
 */
export function RulePreview({ rule, fields }: RulePreviewProps) {
  const description = describeRule(rule, fields);

  return (
    <div className="bg-slate-900/70 border border-slate-600 rounded px-3 py-2 mt-2">
      <div className="flex items-start gap-2">
        <svg className="w-4 h-4 text-purple-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <div>
          <span className="text-xs text-slate-500 uppercase font-medium">This rule will:</span>
          <p className="text-xs text-slate-300 mt-0.5">{description}</p>
        </div>
      </div>
    </div>
  );
}

export default RulePreview;
