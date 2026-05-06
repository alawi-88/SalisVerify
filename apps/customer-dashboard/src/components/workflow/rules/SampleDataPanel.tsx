'use client';

import { useState } from 'react';
import { RuleField } from '@/lib/api';
import { generateSampleValue } from '@/lib/rule-utils';

/**
 * Field description tooltip component
 */
export function FieldTooltip({ description }: { description?: string }) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (!description) return null;

  return (
    <div className="relative inline-block">
      <button
        type="button"
        className="text-slate-500 hover:text-purple-400 transition-colors ml-1"
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onClick={(e) => {
          e.preventDefault();
          setShowTooltip(!showTooltip);
        }}
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </button>
      {showTooltip && (
        <div className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-2 text-xs bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-w-xs whitespace-normal">
          <div className="text-slate-300">{description}</div>
          <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-1">
            <div className="border-4 border-transparent border-t-slate-600"></div>
          </div>
        </div>
      )}
    </div>
  );
}

interface SampleDataPanelProps {
  fields: RuleField[];
  isCollapsed: boolean;
  onToggle: () => void;
}

/**
 * Sample Data Panel component to help users understand available fields
 */
export function SampleDataPanel({
  fields,
  isCollapsed,
  onToggle
}: SampleDataPanelProps) {
  if (fields.length === 0) return null;

  const sampleData = fields.map(field => ({
    path: field.path,
    label: field.label,
    type: field.type,
    description: field.description,
    sampleValue: generateSampleValue(field),
  }));

  return (
    <div className="bg-slate-800/70 border border-slate-600 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between p-3 hover:bg-slate-700/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
          </svg>
          <span className="text-sm font-medium text-blue-300">Sample API Response Fields</span>
          <span className="text-xs text-slate-500">({fields.length} fields available)</span>
        </div>
        <svg
          className={`w-4 h-4 text-slate-400 transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {!isCollapsed && (
        <div className="border-t border-slate-600 p-3">
          <p className="text-xs text-slate-400 mb-3">
            These are the fields you can use in your rules. Sample values show what kind of data each field contains.
          </p>
          <div className="grid gap-2">
            {sampleData.map((item) => (
              <div
                key={item.path}
                className="flex items-center justify-between p-2 bg-slate-900/50 rounded border border-slate-700 hover:border-slate-500 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <code className="text-xs text-purple-400 font-mono truncate">{item.label}</code>
                  {item.description && <FieldTooltip description={item.description} />}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                    item.type === 'number' ? 'bg-blue-500/20 text-blue-300' :
                    item.type === 'boolean' ? 'bg-green-500/20 text-green-300' :
                    item.type === 'date' ? 'bg-orange-500/20 text-orange-300' :
                    item.type === 'array' ? 'bg-pink-500/20 text-pink-300' :
                    'bg-slate-500/20 text-slate-300'
                  }`}>
                    {item.type}
                  </span>
                  <code className="text-xs text-slate-400 font-mono bg-slate-800 px-2 py-0.5 rounded">
                    {typeof item.sampleValue === 'object'
                      ? JSON.stringify(item.sampleValue)
                      : String(item.sampleValue)}
                  </code>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default SampleDataPanel;
