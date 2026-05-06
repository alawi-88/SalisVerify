'use client';

import { Workflow } from '@/lib/api';

interface AddSectionPanelProps {
  workflows: Workflow[];
  connectedWorkflows: Workflow[];
  onAddSection: (sectionType: 'visible' | 'silent') => void;
}

/**
 * AddSectionPanel - Left panel for adding sections and viewing connected workflows
 */
export function AddSectionPanel({
  workflows,
  connectedWorkflows,
  onAddSection,
}: AddSectionPanelProps) {
  // Filter to active workflows only
  const activeWorkflows = workflows.filter((w) => w.status === 'active');

  return (
    <div className="h-full flex flex-col">
      {/* Add Sections */}
      <div className="glass-card space-y-3 mb-4">
        <h3 className="text-sm font-medium text-slate-300">Add Section</h3>

        {/* Visible Section Button */}
        <button
          onClick={() => onAddSection('visible')}
          className="w-full flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700 hover:border-slate-600 transition-colors group"
        >
          <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center group-hover:bg-purple-500/30 transition-colors">
            <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          </div>
          <div className="text-left">
            <p className="text-sm font-medium text-slate-200">Visible Section</p>
            <p className="text-xs text-slate-500">User sees and fills out this section</p>
          </div>
        </button>

        {/* Silent Section Button */}
        <button
          onClick={() => onAddSection('silent')}
          className="w-full flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700 hover:border-slate-600 transition-colors group"
        >
          <div className="w-8 h-8 rounded-lg bg-slate-600/50 flex items-center justify-center group-hover:bg-slate-600/70 transition-colors">
            <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
            </svg>
          </div>
          <div className="text-left">
            <p className="text-sm font-medium text-slate-200">Silent Section</p>
            <p className="text-xs text-slate-500">Auto-runs workflow, no UI shown</p>
          </div>
        </button>
      </div>

      {/* Connected Workflows */}
      <div className="glass-card flex-1 overflow-hidden flex flex-col">
        <h3 className="text-sm font-medium text-slate-300 mb-3">Connected Workflows</h3>

        {connectedWorkflows.length === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-xs text-slate-500 text-center px-4">
              No workflows connected yet.
              <br />
              Select a section and add a workflow.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto space-y-2">
            {connectedWorkflows.map((workflow) => (
              <div
                key={workflow.id}
                className="p-2 rounded bg-slate-800/50 border border-slate-700/50"
              >
                <p className="text-sm text-slate-200 truncate">{workflow.name}</p>
                <p className="text-xs text-slate-500">
                  {workflow.definition.steps?.length || 0} step{(workflow.definition.steps?.length || 0) !== 1 ? 's' : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Available Workflows */}
      <div className="glass-card mt-4">
        <h3 className="text-sm font-medium text-slate-300 mb-3">Available Workflows</h3>
        <div className="space-y-2 max-h-40 overflow-auto">
          {activeWorkflows.length === 0 ? (
            <p className="text-xs text-slate-500">No active workflows available.</p>
          ) : (
            activeWorkflows.slice(0, 5).map((workflow) => (
              <div
                key={workflow.id}
                className="flex items-center justify-between p-2 rounded bg-slate-800/30"
              >
                <div className="truncate">
                  <p className="text-xs text-slate-300 truncate">{workflow.name}</p>
                </div>
                {connectedWorkflows.some((w) => w.id === workflow.id) ? (
                  <span className="text-xs text-green-400">Connected</span>
                ) : (
                  <span className="text-xs text-slate-500">Available</span>
                )}
              </div>
            ))
          )}
          {activeWorkflows.length > 5 && (
            <p className="text-xs text-slate-500 text-center">
              +{activeWorkflows.length - 5} more
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
