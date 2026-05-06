'use client';

import { StepConnectorType } from '@/lib/api';

interface StepConnectorProps {
  connector: StepConnectorType;
  onChange: (connector: StepConnectorType) => void;
}

export default function StepConnector({ connector, onChange }: StepConnectorProps) {
  return (
    <div className="flex items-center justify-center py-2">
      <div className="flex items-center gap-1 bg-slate-800 rounded-full px-2 py-1 border border-slate-700">
        <button
          type="button"
          onClick={() => onChange('THEN')}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
            connector === 'THEN'
              ? 'bg-purple-600 text-white'
              : 'text-slate-400 hover:bg-slate-700'
          }`}
          title="Run next step after this completes"
        >
          then
        </button>
        <button
          type="button"
          onClick={() => onChange('AND')}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
            connector === 'AND'
              ? 'bg-purple-600 text-white'
              : 'text-slate-400 hover:bg-slate-700'
          }`}
          title="Continue only if this step passes (stops on deny)"
        >
          if passes
        </button>
        <button
          type="button"
          onClick={() => onChange('OR')}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
            connector === 'OR'
              ? 'bg-purple-600 text-white'
              : 'text-slate-400 hover:bg-slate-700'
          }`}
          title="Always continue to next step (collect all results)"
        >
          always
        </button>
      </div>
    </div>
  );
}
