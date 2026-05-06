'use client';

import { useState } from 'react';
import {
  FormFlowSection,
  FormFlowField,
  FormFlowFieldType,
  FormFlowOnCompleteType,
  FormFlowBranchTargetType,
  FormFlowWorkflowResult,
  FormFlowFieldVisibility,
  FormFlowFieldVisibilityCondition,
  Workflow,
  EnrichmentPipeline,
  DecisionRule,
} from '@/lib/api';
import { WorkflowTestDialog, WorkflowTestResponse, ResponseSchemaTree } from './field-mapper';
import { buildSchemaTree, generateFieldPath, SchemaNode } from './utils/schema-utils';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

interface SectionSettingsPanelProps {
  section: FormFlowSection | null;
  allSections: FormFlowSection[];
  workflows: Workflow[];
  pipelines: EnrichmentPipeline[];
  decisionRules: DecisionRule[];
  onUpdateSection: (sectionId: string, updates: Partial<FormFlowSection>) => void;
  onAddField: (sectionId: string, field: FormFlowField) => void;
  onUpdateField: (sectionId: string, fieldId: string, updates: Partial<FormFlowField>) => void;
  onDeleteField: (sectionId: string, fieldId: string) => void;
  onClose: () => void;
  onTestResponseCaptured?: (sectionId: string, response: WorkflowTestResponse) => void;
  onNavigateToTab?: (tab: 'pipelines' | 'rules') => void;
}

/**
 * SectionSettingsPanel - Right panel for configuring selected section
 */
export function SectionSettingsPanel({
  section,
  allSections,
  workflows,
  pipelines,
  decisionRules,
  onUpdateSection,
  onAddField,
  onUpdateField,
  onDeleteField,
  onClose,
  onTestResponseCaptured,
  onNavigateToTab,
}: SectionSettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<'basic' | 'fields' | 'action' | 'branches'>('basic');
  const [isTestDialogOpen, setIsTestDialogOpen] = useState(false);
  const [testResponse, setTestResponse] = useState<WorkflowTestResponse | null>(null);
  const [showSchemaTree, setShowSchemaTree] = useState(false);

  if (!section) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center px-8">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-slate-800/50 flex items-center justify-center">
            <svg className="w-6 h-6 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <p className="text-slate-400 text-sm">Select a section to configure</p>
        </div>
      </div>
    );
  }

  // Get other sections for trigger/branch selection
  const otherSections = allSections.filter((s) => s.id !== section.id);

  // Active workflows for selection
  const activeWorkflows = workflows.filter((w) => w.status === 'active');

  // Handle adding a new field
  const handleAddField = (type: FormFlowFieldType) => {
    const newField: FormFlowField = {
      id: `field-${Date.now()}`,
      name: `field_${Date.now()}`,
      label: getDefaultFieldLabel(type),
      type,
      required: false,
      source: { type: 'user_input' },
      visible: section.sectionType === 'visible',
    };

    onAddField(section.id, newField);
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="glass-card mb-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-slate-100">{section.name || (section as any).title || 'Unnamed Section'}</h3>
          <button
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-300 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-slate-800/50 rounded-lg">
          {(['basic', 'fields', 'action', 'branches'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 px-2 py-1.5 text-xs font-medium rounded transition-colors ${
                activeTab === tab
                  ? 'bg-purple-500/20 text-purple-300'
                  : 'text-slate-400 hover:text-slate-300'
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto glass-card">
        {/* Basic Settings */}
        {activeTab === 'basic' && (
          <div className="space-y-4">
            {/* Name */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Section Name
              </label>
              <input
                type="text"
                value={section.name}
                onChange={(e) => onUpdateSection(section.id, { name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Description
              </label>
              <textarea
                value={section.description || ''}
                onChange={(e) => onUpdateSection(section.id, { description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500 resize-none"
              />
            </div>

            {/* Section Type */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">
                Section Type
              </label>
              <div className="flex gap-2">
                <button
                  onClick={() => onUpdateSection(section.id, { sectionType: 'visible' })}
                  className={`flex-1 px-3 py-2 text-xs rounded-lg border transition-colors ${
                    section.sectionType === 'visible'
                      ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                      : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  Visible
                </button>
                <button
                  onClick={() => onUpdateSection(section.id, { sectionType: 'silent' })}
                  className={`flex-1 px-3 py-2 text-xs rounded-lg border transition-colors ${
                    section.sectionType === 'silent'
                      ? 'bg-slate-600/30 border-slate-500 text-slate-300'
                      : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  Silent
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {section.sectionType === 'visible'
                  ? 'User will see and fill out this section'
                  : 'Executes automatically without user interaction'}
              </p>
            </div>

            {/* Trigger */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">
                Trigger
              </label>
              <select
                value={section.trigger.type}
                onChange={(e) => onUpdateSection(section.id, {
                  trigger: {
                    ...section.trigger,
                    type: e.target.value as 'initial' | 'on_workflow_result' | 'manual',
                  },
                })}
                className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                <option value="initial">Initial (starts the flow)</option>
                <option value="on_workflow_result">On Workflow Result</option>
                <option value="manual">Manual</option>
              </select>

              {/* Trigger Source Section */}
              {section.trigger.type === 'on_workflow_result' && (
                <div className="mt-2 space-y-2">
                  <select
                    value={section.trigger.sourceSectionId || ''}
                    onChange={(e) => onUpdateSection(section.id, {
                      trigger: {
                        ...section.trigger,
                        sourceSectionId: e.target.value || undefined,
                      },
                    })}
                    className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
                  >
                    <option value="">Select source section</option>
                    {otherSections.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>

                  <select
                    value={section.trigger.workflowResult || ''}
                    onChange={(e) => onUpdateSection(section.id, {
                      trigger: {
                        ...section.trigger,
                        workflowResult: (e.target.value || undefined) as FormFlowWorkflowResult | undefined,
                      },
                    })}
                    className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
                  >
                    <option value="">Any result</option>
                    <option value="verified">Verified</option>
                    <option value="denied">Denied</option>
                    <option value="review">Review</option>
                    <option value="error">Error</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Fields Tab */}
        {activeTab === 'fields' && (
          <div className="space-y-4">
            {/* Add Field Buttons */}
            <div className="grid grid-cols-4 gap-2">
              {(['text', 'email', 'phone', 'number', 'date', 'select', 'file', 'hidden'] as FormFlowFieldType[]).map((type) => (
                <button
                  key={type}
                  onClick={() => handleAddField(type)}
                  className="px-2 py-1.5 text-xs bg-slate-800/50 border border-slate-700 rounded hover:bg-slate-700/50 hover:border-slate-600 text-slate-300 transition-colors"
                >
                  + {type}
                </button>
              ))}
            </div>

            {/* Fields List */}
            {section.fields.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-slate-500 text-sm">No fields yet</p>
                <p className="text-slate-600 text-xs mt-1">Click a button above to add a field</p>
              </div>
            ) : (
              <div className="space-y-2">
                {section.fields.map((field) => (
                  <FieldItem
                    key={field.id}
                    field={field}
                    sectionId={section.id}
                    sectionFields={section.fields}
                    allSections={allSections}
                    onUpdate={(updates) => onUpdateField(section.id, field.id, updates)}
                    onDelete={() => onDeleteField(section.id, field.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Action Tab */}
        {activeTab === 'action' && (
          <div className="space-y-4">
            {/* On Complete Action */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">
                On Section Complete
              </label>
              <select
                value={section.onComplete?.type || ''}
                onChange={(e) => {
                  const type = e.target.value as FormFlowOnCompleteType;
                  if (!type) {
                    onUpdateSection(section.id, { onComplete: undefined });
                    return;
                  }
                  onUpdateSection(section.id, {
                    onComplete: {
                      type,
                      // Preserve relevant IDs when switching between types
                      workflowId: type === 'trigger_workflow' ? section.onComplete?.workflowId : undefined,
                      pipelineId: type === 'run_pipeline' ? section.onComplete?.pipelineId : undefined,
                      sectionId: type === 'goto_section' ? section.onComplete?.sectionId : undefined,
                    },
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                <option value="">No action (auto-execute pipelines)</option>
                <optgroup label="Verification">
                  <option value="trigger_workflow">Trigger Workflow</option>
                  <option value="run_pipeline">Run Pipeline</option>
                  <option value="evaluate_rules">Evaluate Decision Rules</option>
                </optgroup>
                <optgroup label="Navigation">
                  <option value="goto_section">Go to Section</option>
                </optgroup>
                <optgroup label="Terminal">
                  <option value="create_case">Create Review Case</option>
                  <option value="show_success">Show Success Message</option>
                  <option value="show_failure">Show Failure Message</option>
                </optgroup>
              </select>

              {/* Auto-execute hint when no action selected */}
              {!section.onComplete?.type && pipelines.length > 0 && (
                <div className="mt-2 p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                  <p className="text-xs text-blue-300">
                    {pipelines.length} pipeline(s) will auto-execute when this section completes.{' '}
                    <button
                      onClick={() => onNavigateToTab?.('pipelines')}
                      className="text-blue-400 hover:text-blue-300 underline"
                    >
                      View pipelines
                    </button>
                  </p>
                </div>
              )}
              {!section.onComplete?.type && pipelines.length === 0 && (
                <p className="text-xs text-slate-500 mt-1">
                  No verification will run. Select an action above or create pipelines.
                </p>
              )}
            </div>

            {/* Workflow Selection (trigger_workflow) */}
            {section.onComplete?.type === 'trigger_workflow' && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  Select Workflow
                </label>
                <select
                  value={section.onComplete?.workflowId || ''}
                  onChange={(e) => onUpdateSection(section.id, {
                    onComplete: {
                      ...section.onComplete!,
                      workflowId: e.target.value || undefined,
                    },
                  })}
                  className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
                >
                  <option value="">Select a workflow</option>
                  {activeWorkflows.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>

                {section.onComplete?.workflowId && (
                  <>
                    {/* Test Workflow Button */}
                    <div className="mt-4 p-3 bg-slate-800/30 border border-slate-700/50 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-slate-300">Test & Map Fields</span>
                        {testResponse && (
                          <span className="text-xs text-green-400 flex items-center gap-1">
                            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                            Response captured
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mb-3">
                        Run a test to capture response fields for visual mapping.
                      </p>
                      <button
                        onClick={() => setIsTestDialogOpen(true)}
                        className="w-full px-3 py-2 text-xs font-medium bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 rounded-lg transition-colors flex items-center justify-center gap-2"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        {testResponse ? 'Run Test Again' : 'Test Workflow'}
                      </button>
                    </div>

                    {/* Response Schema Tree (shown after test) */}
                    {testResponse && testResponse.steps.some(s => s.status === 'success') && (
                      <div className="mt-4">
                        <button
                          onClick={() => setShowSchemaTree(!showSchemaTree)}
                          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800/30 border border-slate-700/50 rounded-lg hover:bg-slate-800/50 transition-colors"
                        >
                          <span className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                            </svg>
                            Response Fields
                          </span>
                          <svg
                            className={`w-4 h-4 transition-transform ${showSchemaTree ? 'rotate-180' : ''}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>
                        {showSchemaTree && (
                          <div className="mt-2 max-h-64 overflow-hidden border border-slate-700/50 rounded-lg bg-slate-900/50">
                            <ResponseSchemaTree
                              data={testResponse.steps.find(s => s.status === 'success')?.response || {}}
                              title="Available Fields"
                              showSearch={true}
                              isDraggable={false}
                              onSelectField={(path, value) => {
                                // Copy field path to clipboard for easy pasting
                                navigator.clipboard.writeText(generateFieldPath(path));
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Input Mappings */}
                    <InputMappingsEditor
                      section={section}
                      allSections={allSections}
                      onUpdate={(mappings) => onUpdateSection(section.id, {
                        onComplete: {
                          ...section.onComplete!,
                          inputMappings: mappings,
                        },
                      })}
                    />

                    {/* Workflow Test Dialog */}
                    {(() => {
                      const selectedWorkflow = workflows.find(w => w.id === section.onComplete?.workflowId);
                      return selectedWorkflow ? (
                        <WorkflowTestDialog
                          isOpen={isTestDialogOpen}
                          onClose={() => setIsTestDialogOpen(false)}
                          workflow={selectedWorkflow}
                          onTestComplete={(response) => {
                            setTestResponse(response);
                            setShowSchemaTree(true);
                            // Notify parent to store test response for MappingCanvas
                            if (onTestResponseCaptured && section) {
                              onTestResponseCaptured(section.id, response);
                            }
                          }}
                        />
                      ) : null;
                    })()}
                  </>
                )}
              </div>
            )}

            {/* Pipeline Selection (run_pipeline) */}
            {section.onComplete?.type === 'run_pipeline' && (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  Select Pipeline
                </label>
                {pipelines.length === 0 ? (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                    <p className="text-xs text-amber-300">
                      No pipelines configured yet.{' '}
                      <button
                        onClick={() => onNavigateToTab?.('pipelines')}
                        className="text-amber-400 hover:text-amber-300 underline"
                      >
                        Create a pipeline
                      </button>{' '}
                      to add verification checks.
                    </p>
                  </div>
                ) : (
                  <>
                    <select
                      value={section.onComplete?.pipelineId || ''}
                      onChange={(e) => onUpdateSection(section.id, {
                        onComplete: {
                          ...section.onComplete!,
                          pipelineId: e.target.value || undefined,
                        },
                      })}
                      className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
                    >
                      <option value="">Select a pipeline</option>
                      {pipelines.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} ({p.enrichments.length} check{p.enrichments.length !== 1 ? 's' : ''})</option>
                      ))}
                    </select>

                    {section.onComplete?.pipelineId && (
                      <div className="p-2 bg-slate-800/30 border border-slate-700/50 rounded-lg">
                        <p className="text-xs text-slate-400">
                          After pipeline execution, decision rules will determine the outcome (approve/deny/review).
                        </p>
                        {decisionRules.length === 0 && (
                          <p className="text-xs text-amber-300 mt-1">
                            No decision rules configured.{' '}
                            <button
                              onClick={() => onNavigateToTab?.('rules')}
                              className="text-amber-400 hover:text-amber-300 underline"
                            >
                              Add rules
                            </button>{' '}
                            to define outcomes.
                          </p>
                        )}
                        {decisionRules.length > 0 && (
                          <p className="text-xs text-green-400 mt-1">
                            {decisionRules.length} decision rule(s) will evaluate after execution.{' '}
                            <button
                              onClick={() => onNavigateToTab?.('rules')}
                              className="text-green-400 hover:text-green-300 underline"
                            >
                              View rules
                            </button>
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Decision Rules Info (evaluate_rules) */}
            {section.onComplete?.type === 'evaluate_rules' && (
              <div className="space-y-3">
                <div className="p-3 bg-slate-800/30 border border-slate-700/50 rounded-lg">
                  <p className="text-xs text-slate-300 mb-2">
                    Decision rules will evaluate against existing data context (from previously executed pipelines).
                  </p>
                  {decisionRules.length === 0 ? (
                    <p className="text-xs text-amber-300">
                      No decision rules configured.{' '}
                      <button
                        onClick={() => onNavigateToTab?.('rules')}
                        className="text-amber-400 hover:text-amber-300 underline"
                      >
                        Create rules
                      </button>
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {decisionRules.map((rule, idx) => (
                        <div key={rule.id} className="flex items-center gap-2 text-xs">
                          <span className="text-slate-500">{idx + 1}.</span>
                          <span className="text-slate-300">{rule.name}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            (rule.action?.type || (rule.action as any)?.decision) === 'approve' ? 'bg-green-500/20 text-green-400' :
                            (rule.action?.type || (rule.action as any)?.decision) === 'deny' ? 'bg-red-500/20 text-red-400' :
                            (rule.action?.type || (rule.action as any)?.decision) === 'review' ? 'bg-amber-500/20 text-amber-400' :
                            'bg-slate-500/20 text-slate-400'
                          }`}>
                            {rule.action?.type || (rule.action as any)?.decision || 'unknown'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Section Selection (goto_section) */}
            {section.onComplete?.type === 'goto_section' && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">
                  Go to Section
                </label>
                <select
                  value={section.onComplete?.sectionId || ''}
                  onChange={(e) => onUpdateSection(section.id, {
                    onComplete: {
                      ...section.onComplete!,
                      sectionId: e.target.value || undefined,
                    },
                  })}
                  className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
                >
                  <option value="">Select target section</option>
                  {otherSections.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Branches Tab */}
        {activeTab === 'branches' && (
          <div className="space-y-4">
            {/* Workflow branches */}
            {section.onComplete?.type === 'trigger_workflow' ? (
              <>
                <p className="text-xs text-slate-400">
                  Configure where to go based on workflow result:
                </p>

                {/* On Verified */}
                <BranchSelector
                  label="On Verified"
                  color="green"
                  value={section.branches?.onVerified}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onVerified: target,
                    },
                  })}
                />

                {/* On Denied */}
                <BranchSelector
                  label="On Denied"
                  color="red"
                  value={section.branches?.onDenied}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onDenied: target,
                    },
                  })}
                />

                {/* On Review */}
                <BranchSelector
                  label="On Review"
                  color="amber"
                  value={section.branches?.onReview}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onReview: target,
                    },
                  })}
                />

                {/* On Error */}
                <BranchSelector
                  label="On Error"
                  color="slate"
                  value={section.branches?.onError}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onError: target,
                    },
                  })}
                />
              </>
            ) : section.onComplete?.type === 'run_pipeline' || section.onComplete?.type === 'evaluate_rules' ? (
              <>
                <p className="text-xs text-slate-400">
                  Configure where to go based on pipeline/rule outcome:
                </p>

                {/* On Approve */}
                <BranchSelector
                  label="On Approve"
                  color="green"
                  value={section.branches?.onVerified}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onVerified: target,
                    },
                  })}
                />

                {/* On Deny */}
                <BranchSelector
                  label="On Deny"
                  color="red"
                  value={section.branches?.onDenied}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onDenied: target,
                    },
                  })}
                />

                {/* On Review */}
                <BranchSelector
                  label="On Review"
                  color="amber"
                  value={section.branches?.onReview}
                  sections={otherSections}
                  onChange={(target) => onUpdateSection(section.id, {
                    branches: {
                      ...section.branches,
                      onReview: target,
                    },
                  })}
                />
              </>
            ) : (
              <div className="text-center py-8">
                <p className="text-slate-500 text-sm">No branches needed</p>
                <p className="text-slate-600 text-xs mt-1">
                  Branches are used when a workflow or pipeline is triggered
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Helper component for input mappings editor
function InputMappingsEditor({
  section,
  allSections,
  onUpdate,
}: {
  section: FormFlowSection;
  allSections: FormFlowSection[];
  onUpdate: (mappings: { source: string; target: string }[]) => void;
}) {
  const mappings = section.onComplete?.inputMappings || [];

  // Collect all available fields from this section and previous sections
  const availableFields: { id: string; label: string; sectionName: string }[] = [];

  // Add fields from current section
  for (const field of section.fields) {
    availableFields.push({
      id: field.name,
      label: `${field.label} (this section)`,
      sectionName: section.name,
    });
  }

  // Add fields from previous sections (by order)
  for (const otherSection of allSections.filter(s => s.order < section.order)) {
    for (const field of otherSection.fields) {
      availableFields.push({
        id: field.name,
        label: `${field.label} (${otherSection.name})`,
        sectionName: otherSection.name,
      });
    }
  }

  const addMapping = () => {
    onUpdate([...mappings, { source: '', target: '' }]);
  };

  const updateMapping = (index: number, field: 'source' | 'target', value: string) => {
    const newMappings = [...mappings];
    newMappings[index] = { ...newMappings[index], [field]: value };
    onUpdate(newMappings);
  };

  const removeMapping = (index: number) => {
    onUpdate(mappings.filter((_, i) => i !== index));
  };

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-medium text-slate-400">
          Input Mappings
        </label>
        <button
          onClick={addMapping}
          className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Mapping
        </button>
      </div>

      <p className="text-xs text-slate-500">
        Map form fields to workflow input parameters
      </p>

      {mappings.length === 0 ? (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
          <p className="text-xs text-amber-300">
            No mappings configured. The workflow won&apos;t receive any input data.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {mappings.map((mapping, index) => (
            <div key={index} className="flex gap-2 items-start">
              <div className="flex-1 space-y-1">
                <select
                  value={mapping.source}
                  onChange={(e) => updateMapping(index, 'source', e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
                >
                  <option value="">Select source field</option>
                  {availableFields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={mapping.target}
                  onChange={(e) => updateMapping(index, 'target', e.target.value)}
                  placeholder="Workflow input name (e.g., crNumber)"
                  className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
                />
              </div>
              <button
                onClick={() => removeMapping(index)}
                className="p-1.5 text-slate-500 hover:text-red-400 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Helper component for branch selection
function BranchSelector({
  label,
  color,
  value,
  sections,
  onChange,
}: {
  label: string;
  color: 'green' | 'red' | 'amber' | 'slate';
  value?: { type: FormFlowBranchTargetType; sectionId?: string };
  sections: FormFlowSection[];
  onChange: (target: { type: FormFlowBranchTargetType; sectionId?: string }) => void;
}) {
  const colorClasses = {
    green: 'bg-green-500/20 text-green-400 border-green-500/30',
    red: 'bg-red-500/20 text-red-400 border-red-500/30',
    amber: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    slate: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  };

  return (
    <div className={`p-3 rounded-lg border ${colorClasses[color]}`}>
      <label className="block text-xs font-medium mb-2">{label}</label>
      <div className="flex gap-2">
        <select
          value={value?.type || 'success'}
          onChange={(e) => {
            const type = e.target.value as FormFlowBranchTargetType;
            onChange({
              type,
              sectionId: type === 'section' ? sections[0]?.id : undefined,
            });
          }}
          className="flex-1 px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100 focus:outline-none"
        >
          <option value="success">Show Success</option>
          <option value="failure">Show Failure</option>
          <option value="pending">Show Pending</option>
          <option value="case">Create Case</option>
          <option value="section">Go to Section</option>
        </select>

        {value?.type === 'section' && (
          <select
            value={value?.sectionId || ''}
            onChange={(e) => onChange({ type: 'section', sectionId: e.target.value })}
            className="flex-1 px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100 focus:outline-none"
          >
            <option value="">Select section</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

// Helper component for field item
function FieldItem({
  field,
  sectionId,
  sectionFields,
  allSections,
  onUpdate,
  onDelete,
}: {
  field: FormFlowField;
  sectionId: string;
  sectionFields: FormFlowField[];
  allSections: FormFlowSection[];
  onUpdate: (updates: Partial<FormFlowField>) => void;
  onDelete: () => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Other fields in this section (for visibility conditions)
  const otherFields = sectionFields.filter((f) => f.id !== field.id);

  // Handle adding a visibility condition
  const handleAddVisibilityCondition = () => {
    const newCondition: FormFlowFieldVisibilityCondition = {
      fieldId: otherFields[0]?.id || '',
      operator: 'equals',
      value: '',
    };
    const currentVisibility = field.visibilityRules || { logic: 'AND', conditions: [] };
    onUpdate({
      visibilityRules: {
        ...currentVisibility,
        conditions: [...currentVisibility.conditions, newCondition],
      },
    });
  };

  // Handle updating a visibility condition
  const handleUpdateVisibilityCondition = (
    index: number,
    updates: Partial<FormFlowFieldVisibilityCondition>
  ) => {
    if (!field.visibilityRules) return;
    const newConditions = field.visibilityRules.conditions.map((c, i) =>
      i === index ? { ...c, ...updates } : c
    );
    onUpdate({
      visibilityRules: { ...field.visibilityRules, conditions: newConditions },
    });
  };

  // Handle deleting a visibility condition
  const handleDeleteVisibilityCondition = (index: number) => {
    if (!field.visibilityRules) return;
    const newConditions = field.visibilityRules.conditions.filter((_, i) => i !== index);
    if (newConditions.length === 0) {
      // Remove visibilityRules entirely if no conditions
      onUpdate({ visibilityRules: undefined });
    } else {
      onUpdate({
        visibilityRules: { ...field.visibilityRules, conditions: newConditions },
      });
    }
  };

  // Handle updating visibility logic
  const handleUpdateVisibilityLogic = (logic: 'AND' | 'OR') => {
    if (!field.visibilityRules) return;
    onUpdate({
      visibilityRules: { ...field.visibilityRules, logic },
    });
  };

  return (
    <div className="border border-slate-700 rounded-lg overflow-hidden">
      {/* Header */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center justify-between p-2 bg-slate-800/50 cursor-pointer hover:bg-slate-800"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">{field.type}</span>
          <span className="text-sm text-slate-200">{field.label}</span>
          {field.required && <span className="text-red-400 text-xs">*</span>}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowDeleteConfirm(true);
            }}
            className="p-1 text-slate-500 hover:text-red-400"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
          <svg
            className={`w-4 h-4 text-slate-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="p-3 space-y-3 border-t border-slate-700">
          {/* Label */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Label</label>
            <input
              type="text"
              value={field.label}
              onChange={(e) => onUpdate({ label: e.target.value })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
            />
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Field Name (for mapping)</label>
            <input
              type="text"
              value={field.name}
              onChange={(e) => onUpdate({ name: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
            />
          </div>

          {/* Required */}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(e) => onUpdate({ required: e.target.checked })}
              className="rounded border-slate-600 bg-slate-800 text-purple-500 focus:ring-purple-500"
            />
            <span className="text-xs text-slate-400">Required field</span>
          </label>

          {/* Source */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Value Source</label>
            <select
              value={field.source?.type || 'user_input'}
              onChange={(e) => onUpdate({
                source: { type: e.target.value as 'user_input' | 'workflow_response' | 'static' },
              })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
            >
              <option value="user_input">User Input</option>
              <option value="workflow_response">From Workflow Response</option>
              <option value="static">Static Value</option>
            </select>
          </div>

          {/* Workflow Response Source */}
          {field.source?.type === 'workflow_response' && (
            <div className="space-y-2">
              <select
                value={field.source.sectionId || ''}
                onChange={(e) => onUpdate({
                  source: { ...field.source, sectionId: e.target.value },
                })}
                className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
              >
                <option value="">Select source section</option>
                {allSections.filter((s) => s.id !== sectionId).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <input
                type="text"
                value={field.source.fieldPath || ''}
                onChange={(e) => onUpdate({
                  source: { ...field.source, fieldPath: e.target.value },
                })}
                placeholder="e.g., step.data.companyName"
                className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
              />
            </div>
          )}

          {/* Placeholder */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Placeholder</label>
            <input
              type="text"
              value={field.placeholder || ''}
              onChange={(e) => onUpdate({ placeholder: e.target.value })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-700 rounded text-slate-100"
            />
          </div>

          {/* Visibility Rules */}
          {otherFields.length > 0 && (
            <div className="pt-3 border-t border-slate-700">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-slate-400">
                  Conditional Visibility
                </label>
                <button
                  onClick={handleAddVisibilityCondition}
                  className="text-xs text-purple-400 hover:text-purple-300"
                >
                  + Add Condition
                </button>
              </div>

              {field.visibilityRules && field.visibilityRules.conditions.length > 0 ? (
                <div className="space-y-2">
                  {/* Logic Toggle */}
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs text-slate-500">Show when</span>
                    <div className="flex items-center bg-slate-800 rounded p-0.5 border border-slate-700">
                      <button
                        type="button"
                        onClick={() => handleUpdateVisibilityLogic('AND')}
                        className={`px-2 py-0.5 text-xs rounded transition-all ${
                          field.visibilityRules.logic === 'AND'
                            ? 'bg-purple-500/30 text-purple-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        ALL
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateVisibilityLogic('OR')}
                        className={`px-2 py-0.5 text-xs rounded transition-all ${
                          field.visibilityRules.logic === 'OR'
                            ? 'bg-purple-500/30 text-purple-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        ANY
                      </button>
                    </div>
                    <span className="text-xs text-slate-500">match</span>
                  </div>

                  {/* Conditions */}
                  {field.visibilityRules.conditions.map((condition, idx) => (
                    <div key={idx} className="flex items-center gap-1 bg-slate-900/50 p-2 rounded">
                      {idx > 0 && (
                        <span className={`text-xs font-medium mr-1 ${
                          field.visibilityRules?.logic === 'OR' ? 'text-amber-400' : 'text-slate-500'
                        }`}>
                          {field.visibilityRules?.logic}
                        </span>
                      )}
                      <select
                        value={condition.fieldId}
                        onChange={(e) => handleUpdateVisibilityCondition(idx, { fieldId: e.target.value })}
                        className="flex-1 px-1.5 py-1 text-xs bg-slate-800 border border-slate-600 rounded text-slate-200"
                      >
                        <option value="">Select field...</option>
                        {otherFields.map((f) => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </select>
                      <select
                        value={condition.operator}
                        onChange={(e) => handleUpdateVisibilityCondition(idx, {
                          operator: e.target.value as FormFlowFieldVisibilityCondition['operator']
                        })}
                        className="px-1.5 py-1 text-xs bg-slate-800 border border-slate-600 rounded text-slate-200"
                      >
                        <option value="equals">=</option>
                        <option value="not_equals">≠</option>
                        <option value="contains">contains</option>
                        <option value="is_empty">is empty</option>
                        <option value="is_not_empty">has value</option>
                        <option value="greater_than">&gt;</option>
                        <option value="less_than">&lt;</option>
                      </select>
                      {!['is_empty', 'is_not_empty'].includes(condition.operator) && (
                        <input
                          type="text"
                          value={String(condition.value || '')}
                          onChange={(e) => handleUpdateVisibilityCondition(idx, { value: e.target.value })}
                          placeholder="value"
                          className="w-20 px-1.5 py-1 text-xs bg-slate-800 border border-slate-600 rounded text-slate-200"
                        />
                      )}
                      <button
                        onClick={() => handleDeleteVisibilityCondition(idx)}
                        className="p-1 text-slate-500 hover:text-red-400"
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic">
                  Always visible. Add conditions to show/hide based on other fields.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={showDeleteConfirm}
        title="Delete Field"
        message={`Delete "${field.label}"?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          onDelete();
          setShowDeleteConfirm(false);
        }}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}

// Helper function for default field labels
function getDefaultFieldLabel(type: FormFlowFieldType): string {
  const labels: Record<FormFlowFieldType, string> = {
    text: 'Text Field',
    number: 'Number',
    email: 'Email Address',
    phone: 'Phone Number',
    date: 'Date',
    select: 'Select Option',
    file: 'File Upload',
    hidden: 'Hidden Field',
  };
  return labels[type] || 'New Field';
}
