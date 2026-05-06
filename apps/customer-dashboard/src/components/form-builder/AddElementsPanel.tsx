'use client';

import { FormFieldConfig, FormWorkflowRef, Workflow } from '@/lib/api';

interface AddElementsPanelProps {
  workflows: Workflow[];
  connectedWorkflows: FormWorkflowRef[];
  onAddField: (type: FormFieldConfig['type']) => void;
  onAddSection: () => void;
}

/**
 * AddElementsPanel - Left panel with field types and workflow info
 *
 * Shows:
 * - Field type buttons to add new fields
 * - Section button to add new sections
 * - Connected workflows with their required fields
 */
export function AddElementsPanel({
  workflows,
  connectedWorkflows,
  onAddField,
  onAddSection,
}: AddElementsPanelProps) {
  // Field types with icons
  const fieldTypes: Array<{
    type: FormFieldConfig['type'];
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      type: 'text',
      label: 'Text',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
        </svg>
      ),
    },
    {
      type: 'number',
      label: 'Number',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14" />
        </svg>
      ),
    },
    {
      type: 'email',
      label: 'Email',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      type: 'phone',
      label: 'Phone',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
        </svg>
      ),
    },
    {
      type: 'date',
      label: 'Date',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      type: 'select',
      label: 'Dropdown',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
        </svg>
      ),
    },
    {
      type: 'checkbox',
      label: 'Checkbox',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    {
      type: 'textarea',
      label: 'Text Area',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
      ),
    },
  ];

  return (
    <div className="glass-card h-full overflow-auto">
      {/* Field Types */}
      <div className="mb-6">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Add Fields
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {fieldTypes.map(({ type, label, icon }) => (
            <button
              key={type}
              onClick={() => onAddField(type)}
              className="flex items-center gap-2 px-3 py-2 text-sm text-slate-300 bg-slate-800/50 border border-slate-700 rounded-lg hover:bg-slate-700/50 hover:border-slate-600 transition-colors"
            >
              <span className="text-purple-400">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Layout */}
      <div className="mb-6">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Layout
        </h3>
        <button
          onClick={onAddSection}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-300 bg-slate-800/50 border border-slate-700 rounded-lg hover:bg-slate-700/50 hover:border-slate-600 transition-colors"
        >
          <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
          </svg>
          <span>Add Section</span>
        </button>
      </div>

      {/* Connected Workflows */}
      <div>
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Connected Workflows
        </h3>
        {connectedWorkflows.length === 0 ? (
          <p className="text-sm text-slate-500 italic">No workflows connected</p>
        ) : (
          <div className="space-y-2">
            {connectedWorkflows.map((workflowRef, index) => {
              const workflow = workflows.find((w) => w.id === workflowRef.workflowId);
              const stepCount = workflow?.definition?.steps?.length || 0;

              return (
                <div
                  key={workflowRef.workflowId}
                  className="p-3 bg-slate-800/30 border border-slate-700 rounded-lg"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm text-slate-200 font-medium truncate">
                      {workflowRef.workflowName}
                    </span>
                    {index === 0 && (
                      <span className="px-1.5 py-0.5 text-xs rounded bg-purple-500/20 text-purple-400">
                        Primary
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {stepCount} step{stepCount !== 1 ? 's' : ''}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tips */}
      <div className="mt-6 pt-6 border-t border-slate-700/50">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Tips
        </h3>
        <ul className="text-xs text-slate-500 space-y-2">
          <li className="flex items-start gap-2">
            <span className="text-purple-400">•</span>
            <span>Drag fields to reorder them</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-purple-400">•</span>
            <span>Click a field to edit its settings</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-purple-400">•</span>
            <span>Bind fields to workflow inputs in the settings panel</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
