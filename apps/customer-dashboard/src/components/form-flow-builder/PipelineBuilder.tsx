'use client';

import { useState, useCallback, useMemo } from 'react';
import {
  EnrichmentPipeline,
  Enrichment,
  PipelineRule,
  RuleCondition,
  FormFlowSection,
} from '@/lib/api';
import { operatorRequiresValue, ConditionOperator } from '@salis/shared';
import { SimpleOperatorSelector } from '@/components/rules';
import { FieldPathPicker } from './FieldPathPicker';

// ============================================================================
// Input Source Types for Two-Step Selection
// ============================================================================

interface InputSource {
  type: 'input' | 'enrichment';
  key: string; // "input" or enrichment outputKey (e.g., "wathiq", "check_1")
  label: string; // Display name (e.g., "Form Input", "Wathiq (check_1)")
  sampleData?: Record<string, unknown>;
  provider?: string;
  checkType?: string;
  isParallel?: boolean; // For warning about parallel enrichments
}

interface PipelineBuilderProps {
  pipelines: EnrichmentPipeline[];
  sections: FormFlowSection[];
  providers?: ProviderOption[];
  onUpdate: (pipelines: EnrichmentPipeline[]) => void;
}

export interface ProviderOption {
  code: string;
  name: string;
  checkTypes: CheckTypeOption[];
}

export interface CheckTypeOption {
  code: string;
  name: string;
  inputFields: Array<{ name: string; label: string; type: string; required: boolean }>;
  sampleResponse?: Record<string, unknown>;
}

// ============================================================================
// InputMappingField - Two-Step Source Selection Component
// ============================================================================

interface InputMappingFieldProps {
  fieldName: string;
  fieldLabel: string;
  required: boolean;
  value: string; // e.g., "wathiq.data.contactInfo.mobileNo"
  onChange: (path: string) => void;
  sources: InputSource[];
}

/**
 * Parses a path value like "wathiq.data.contactInfo.mobileNo" into source key and field path
 */
function parseValueToSourceAndPath(value: string, sources: InputSource[]): [string, string] {
  if (!value) return ['', ''];

  // Find which source this value belongs to
  for (const source of sources) {
    if (value === source.key) {
      return [source.key, ''];
    }
    if (value.startsWith(`${source.key}.`)) {
      return [source.key, value.slice(source.key.length + 1)];
    }
  }

  // If no source matched, return empty
  return ['', value];
}

/**
 * Flattens nested sample data into an array of dot-notation paths
 */
function flattenSampleData(
  data: Record<string, unknown>,
  prefix = ''
): Array<{ path: string; type: string }> {
  const paths: Array<{ path: string; type: string }> = [];

  for (const [key, value] of Object.entries(data)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;

    if (value === null || value === undefined) {
      paths.push({ path: fullPath, type: 'null' });
    } else if (Array.isArray(value)) {
      paths.push({ path: fullPath, type: 'array' });
      // Optionally, you could flatten array[0] if it's an object
    } else if (typeof value === 'object') {
      paths.push({ path: fullPath, type: 'object' });
      // Recurse into nested objects
      paths.push(...flattenSampleData(value as Record<string, unknown>, fullPath));
    } else {
      paths.push({ path: fullPath, type: typeof value });
    }
  }

  return paths;
}

function InputMappingField({
  fieldLabel,
  required,
  value,
  onChange,
  sources,
}: InputMappingFieldProps) {
  // Parse current value to determine selected source and field path
  const [selectedSourceKey, selectedPath] = parseValueToSourceAndPath(value, sources);
  const selectedSource = sources.find((s) => s.key === selectedSourceKey);

  // Handle source change
  const handleSourceChange = (sourceKey: string) => {
    if (!sourceKey) {
      onChange('');
      return;
    }
    // When source changes, clear the field selection
    onChange(sourceKey);
  };

  // Handle field path change (from picker or manual input)
  const handleFieldChange = (fieldPath: string) => {
    if (!selectedSourceKey) return;
    onChange(fieldPath ? `${selectedSourceKey}.${fieldPath}` : selectedSourceKey);
  };

  // Get flattened paths for the selected source
  const availableFields = useMemo(() => {
    if (!selectedSource?.sampleData) return [];
    return flattenSampleData(selectedSource.sampleData);
  }, [selectedSource]);

  return (
    <div className="space-y-2">
      {/* Row 1: Label + Source Dropdown */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-400 w-28 flex-shrink-0">
          {fieldLabel}
          {required && <span className="text-red-400 ml-0.5">*</span>}:
        </span>
        <select
          value={selectedSourceKey}
          onChange={(e) => handleSourceChange(e.target.value)}
          className="flex-1 px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
        >
          <option value="">Select source...</option>
          {sources.map((source) => (
            <option key={source.key} value={source.key}>
              {source.type === 'input' ? '📝' : '🔗'} {source.label}
            </option>
          ))}
        </select>
      </div>

      {/* Row 2: Field Selection (only if source selected) */}
      {selectedSourceKey && (
        <div className="flex items-start gap-2 ml-28">
          <span className="text-xs text-slate-500 w-8 flex-shrink-0 pt-1.5">Field:</span>
          {selectedSource?.sampleData && availableFields.length > 0 ? (
            // Show field picker from sample data
            <select
              value={selectedPath}
              onChange={(e) => handleFieldChange(e.target.value)}
              className="flex-1 px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
            >
              <option value="">Select field...</option>
              {availableFields
                .filter((f) => f.type !== 'object') // Only show leaf values, not objects
                .map((field) => (
                  <option key={field.path} value={field.path}>
                    {field.path} ({field.type})
                  </option>
                ))}
            </select>
          ) : (
            // Fallback: manual text input when no sample data
            <div className="flex-1 space-y-1">
              <input
                type="text"
                value={selectedPath}
                onChange={(e) => handleFieldChange(e.target.value)}
                placeholder="e.g., data.contactInfo.mobileNo"
                className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
              <p className="text-[10px] text-amber-400/60">
                No sample data. Ask admin to fetch a sample response for field suggestions.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Row 3: Preview of final path */}
      {value && value !== selectedSourceKey && (
        <div className="ml-28 text-xs text-slate-500">
          → <code className="text-purple-400">{value}</code>
        </div>
      )}

      {/* Row 4: Warning if source is parallel enrichment */}
      {selectedSource?.type === 'enrichment' && selectedSource.isParallel && (
        <div className="ml-28 flex items-start gap-1.5 text-amber-400 text-xs bg-amber-500/10 px-2 py-1.5 rounded border border-amber-500/20">
          <svg
            className="w-3.5 h-3.5 flex-shrink-0 mt-0.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
          <span>
            &quot;{selectedSource.label}&quot; is set to parallel. For chaining to work, set it to{' '}
            <strong>sequential</strong> (uncheck &quot;Parallel&quot;).
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * PipelineBuilder - Configure enrichment pipelines
 */
export function PipelineBuilder({
  pipelines,
  sections,
  providers = [],
  onUpdate,
}: PipelineBuilderProps) {
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(
    pipelines[0]?.id || null
  );
  const [editingEnrichmentId, setEditingEnrichmentId] = useState<string | null>(null);

  // Check if providers are loaded
  const hasProviders = providers.length > 0;

  const selectedPipeline = selectedPipelineId
    ? pipelines.find((p) => p.id === selectedPipelineId) ?? null
    : null;

  // Build sample data for the current pipeline's enrichments
  const currentPipelineSampleData = useMemo(() => {
    if (!selectedPipeline || !providers.length) return null;

    const combined: Record<string, unknown> = {};

    selectedPipeline.enrichments.forEach((enrichment) => {
      const provider = providers.find((p) => p.code === enrichment.provider);
      if (!provider) return;

      const checkType = provider.checkTypes.find((ct) => ct.code === enrichment.checkType);
      if (!checkType?.sampleResponse) return;

      combined[enrichment.outputKey] = {
        status: 'success',
        data: checkType.sampleResponse,
      };
    });

    return Object.keys(combined).length > 0 ? combined : null;
  }, [selectedPipeline, providers]);

  // Get enrichment output keys for the current pipeline
  const currentEnrichmentKeys = selectedPipeline?.enrichments.map((e) => e.outputKey) || [];

  // Get enrichments from ALL PREVIOUS pipelines (for cross-pipeline chaining)
  // This allows Enrichment 2 in Pipeline B to reference Enrichment 1 from Pipeline A
  const enrichmentsFromPreviousPipelines = useMemo(() => {
    if (!selectedPipelineId) return [];

    const currentPipelineIndex = pipelines.findIndex((p) => p.id === selectedPipelineId);
    if (currentPipelineIndex <= 0) return [];

    const enrichments: Enrichment[] = [];
    for (let i = 0; i < currentPipelineIndex; i++) {
      enrichments.push(...pipelines[i].enrichments);
    }
    return enrichments;
  }, [pipelines, selectedPipelineId]);

  // Add a new pipeline
  const handleAddPipeline = useCallback(() => {
    const newPipeline: EnrichmentPipeline = {
      id: `pipeline-${Date.now()}`,
      name: `Pipeline ${pipelines.length + 1}`,
      triggerAfterSections: [],
      enrichments: [],
      postRules: [],
      onComplete: { type: 'evaluate_decision_rules' },
    };

    onUpdate([...pipelines, newPipeline]);
    setSelectedPipelineId(newPipeline.id);
  }, [pipelines, onUpdate]);

  // Update a pipeline
  const handleUpdatePipeline = useCallback(
    (pipelineId: string, updates: Partial<EnrichmentPipeline>) => {
      const newPipelines = pipelines.map((p) => {
        if (p.id === pipelineId) {
          return { ...p, ...updates };
        }
        return p;
      });
      onUpdate(newPipelines);
    },
    [pipelines, onUpdate]
  );

  // Delete a pipeline
  const handleDeletePipeline = useCallback(
    (pipelineId: string) => {
      const newPipelines = pipelines.filter((p) => p.id !== pipelineId);
      onUpdate(newPipelines);
      if (selectedPipelineId === pipelineId) {
        setSelectedPipelineId(newPipelines[0]?.id || null);
      }
    },
    [pipelines, onUpdate, selectedPipelineId]
  );

  // Add enrichment to pipeline
  const handleAddEnrichment = useCallback(() => {
    if (!selectedPipeline) return;

    const newEnrichment: Enrichment = {
      id: `enrichment-${Date.now()}`,
      name: `Check ${selectedPipeline.enrichments.length + 1}`,
      provider: providers[0]?.code || '',
      checkType: providers[0]?.checkTypes[0]?.code || '',
      inputMapping: {},
      outputKey: `check_${selectedPipeline.enrichments.length + 1}`,
      parallel: true,
      optional: false,
    };

    handleUpdatePipeline(selectedPipeline.id, {
      enrichments: [...selectedPipeline.enrichments, newEnrichment],
    });
    setEditingEnrichmentId(newEnrichment.id);
  }, [selectedPipeline, providers, handleUpdatePipeline]);

  // Update an enrichment
  const handleUpdateEnrichment = useCallback(
    (enrichmentId: string, updates: Partial<Enrichment>) => {
      if (!selectedPipeline) return;

      const newEnrichments = selectedPipeline.enrichments.map((e) => {
        if (e.id === enrichmentId) {
          return { ...e, ...updates };
        }
        return e;
      });

      handleUpdatePipeline(selectedPipeline.id, { enrichments: newEnrichments });
    },
    [selectedPipeline, handleUpdatePipeline]
  );

  // Delete an enrichment
  const handleDeleteEnrichment = useCallback(
    (enrichmentId: string) => {
      if (!selectedPipeline) return;

      const newEnrichments = selectedPipeline.enrichments.filter((e) => e.id !== enrichmentId);
      handleUpdatePipeline(selectedPipeline.id, { enrichments: newEnrichments });
      if (editingEnrichmentId === enrichmentId) {
        setEditingEnrichmentId(null);
      }
    },
    [selectedPipeline, handleUpdatePipeline, editingEnrichmentId]
  );

  // Add post-rule to pipeline
  const handleAddPostRule = useCallback(() => {
    if (!selectedPipeline) return;

    const newRule: PipelineRule = {
      id: `rule-${Date.now()}`,
      name: `Rule ${(selectedPipeline.postRules?.length || 0) + 1}`,
      priority: (selectedPipeline.postRules?.length || 0) + 1,
      conditions: [],
      action: { type: 'continue' },
    };

    handleUpdatePipeline(selectedPipeline.id, {
      postRules: [...(selectedPipeline.postRules || []), newRule],
    });
  }, [selectedPipeline, handleUpdatePipeline]);

  // Update a post-rule
  const handleUpdatePostRule = useCallback(
    (ruleId: string, updates: Partial<PipelineRule>) => {
      if (!selectedPipeline) return;

      const newRules = (selectedPipeline.postRules || []).map((r) => {
        if (r.id === ruleId) {
          return { ...r, ...updates };
        }
        return r;
      });

      handleUpdatePipeline(selectedPipeline.id, { postRules: newRules });
    },
    [selectedPipeline, handleUpdatePipeline]
  );

  // Delete a post-rule
  const handleDeletePostRule = useCallback(
    (ruleId: string) => {
      if (!selectedPipeline) return;

      const newRules = (selectedPipeline.postRules || []).filter((r) => r.id !== ruleId);
      handleUpdatePipeline(selectedPipeline.id, { postRules: newRules });
    },
    [selectedPipeline, handleUpdatePipeline]
  );

  // Build section usage info for each pipeline
  const pipelineUsage = useMemo(() => {
    const usage: Record<string, string[]> = {};
    for (const pipeline of pipelines) {
      usage[pipeline.id] = [];
    }
    for (const s of sections) {
      if (s.onComplete?.type === 'run_pipeline' && s.onComplete.pipelineId) {
        if (usage[s.onComplete.pipelineId]) {
          usage[s.onComplete.pipelineId].push(s.name || 'Unnamed');
        }
      }
    }
    // Auto-execute sections (no onComplete)
    const autoExecSections = sections.filter(s => !s.onComplete?.type);
    if (autoExecSections.length > 0 && pipelines.length > 0) {
      for (const pipeline of pipelines) {
        for (const s of autoExecSections) {
          const sName = s.name || 'Unnamed';
          if (!usage[pipeline.id].includes(`${sName} (auto)`)) {
            usage[pipeline.id].push(`${sName} (auto)`);
          }
        }
      }
    }
    return usage;
  }, [pipelines, sections]);

  // Check which sections have workflows vs pipelines
  const sectionsWithWorkflows = sections.filter(s => s.onComplete?.type === 'trigger_workflow');

  return (
    <div className="h-full flex flex-col">
      {/* Context Banner */}
      {pipelines.length > 0 && (
        <div className="px-4 pt-3 pb-0">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs text-blue-300 mb-3">
            {sectionsWithWorkflows.length > 0
              ? `Pipelines auto-execute on sections without a workflow action. ${sectionsWithWorkflows.length} section(s) use workflow verification instead.`
              : 'Pipelines will run when their linked sections complete.'
            }
          </div>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
      {/* Pipeline List */}
      <div className="w-64 border-r border-slate-700 p-4 overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-slate-100">Pipelines</h3>
          <button
            onClick={handleAddPipeline}
            className="p-1 text-purple-400 hover:text-purple-300 transition-colors"
            title="Add Pipeline"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        <div className="space-y-2">
          {pipelines.map((pipeline) => (
            <div
              key={pipeline.id}
              onClick={() => setSelectedPipelineId(pipeline.id)}
              className={`p-3 rounded-lg cursor-pointer transition-colors ${
                selectedPipelineId === pipeline.id
                  ? 'bg-purple-500/20 border border-purple-500/50'
                  : 'bg-slate-800/50 border border-slate-700 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-100">{pipeline.name}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeletePipeline(pipeline.id);
                  }}
                  className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {pipeline.enrichments.length} enrichment(s)
              </div>
              {pipelineUsage[pipeline.id]?.length > 0 ? (
                <div className="text-[10px] text-green-400/70 mt-0.5">
                  Used by: {pipelineUsage[pipeline.id].join(', ')}
                </div>
              ) : (
                <div className="text-[10px] text-amber-400/70 mt-0.5">
                  Not linked to any section
                </div>
              )}
            </div>
          ))}

          {pipelines.length === 0 && (
            <div className="text-center py-8 text-slate-500 text-sm">
              No pipelines yet.
              <br />
              Click + to add one.
            </div>
          )}
        </div>
      </div>

      {/* Pipeline Editor */}
      <div className="flex-1 p-4 overflow-y-auto">
        {!hasProviders && (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 text-sm">
            <svg className="w-12 h-12 mb-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div className="text-center">
              <p className="text-slate-400 mb-2">No providers configured</p>
              <p className="text-xs text-slate-500">
                Configure providers in Settings → Providers to enable enrichment pipelines.
              </p>
            </div>
          </div>
        )}
        {hasProviders && selectedPipeline ? (
          <div className="space-y-6">
            {/* Pipeline Name */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Pipeline Name
              </label>
              <input
                type="text"
                value={selectedPipeline.name}
                onChange={(e) => handleUpdatePipeline(selectedPipeline.id, { name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>

            {/* Trigger After Sections */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">
                Trigger After Sections
              </label>
              <div className="space-y-2">
                {sections.map((section) => (
                  <label key={section.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedPipeline.triggerAfterSections.includes(section.id)}
                      onChange={(e) => {
                        const newTriggers = e.target.checked
                          ? [...selectedPipeline.triggerAfterSections, section.id]
                          : selectedPipeline.triggerAfterSections.filter((id) => id !== section.id);
                        handleUpdatePipeline(selectedPipeline.id, { triggerAfterSections: newTriggers });
                      }}
                      className="rounded border-slate-600 bg-slate-800 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm text-slate-300">{section.name}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Enrichments */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-xs font-medium text-slate-400">Enrichments</label>
                <button
                  onClick={handleAddEnrichment}
                  className="text-xs text-purple-400 hover:text-purple-300"
                >
                  + Add Enrichment
                </button>
              </div>

              <div className="space-y-3">
                {selectedPipeline.enrichments.map((enrichment, index) => (
                  <EnrichmentCard
                    key={enrichment.id}
                    enrichment={enrichment}
                    index={index}
                    providers={providers}
                    previousEnrichments={[
                      ...enrichmentsFromPreviousPipelines, // From earlier pipelines (cross-pipeline chaining)
                      ...selectedPipeline.enrichments.slice(0, index), // From same pipeline
                    ]}
                    sections={sections}
                    isEditing={editingEnrichmentId === enrichment.id}
                    onEdit={() => setEditingEnrichmentId(enrichment.id)}
                    onUpdate={(updates) => handleUpdateEnrichment(enrichment.id, updates)}
                    onDelete={() => handleDeleteEnrichment(enrichment.id)}
                  />
                ))}

                {selectedPipeline.enrichments.length === 0 && (
                  <div className="text-center py-6 text-slate-500 text-sm border border-dashed border-slate-700 rounded-lg">
                    No enrichments yet. Click &quot;+ Add Enrichment&quot; to start.
                  </div>
                )}
              </div>
            </div>

            {/* Post Rules */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-xs font-medium text-slate-400">Post-Pipeline Rules</label>
                <button
                  onClick={handleAddPostRule}
                  className="text-xs text-purple-400 hover:text-purple-300"
                >
                  + Add Rule
                </button>
              </div>

              <div className="space-y-3">
                {(selectedPipeline.postRules || []).map((rule) => (
                  <PostRuleCard
                    key={rule.id}
                    rule={rule}
                    sections={sections}
                    pipelines={pipelines}
                    enrichments={selectedPipeline.enrichments}
                    sampleData={currentPipelineSampleData}
                    enrichmentKeys={currentEnrichmentKeys}
                    onUpdate={(updates) => handleUpdatePostRule(rule.id, updates)}
                    onDelete={() => handleDeletePostRule(rule.id)}
                  />
                ))}

                {(!selectedPipeline.postRules || selectedPipeline.postRules.length === 0) && (
                  <div className="text-center py-4 text-slate-500 text-xs">
                    No post-rules. Pipeline will proceed to onComplete action.
                  </div>
                )}
              </div>
            </div>

            {/* On Complete */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">
                On Complete (when no rules match)
              </label>
              <select
                value={selectedPipeline.onComplete.type}
                onChange={(e) => {
                  const type = e.target.value as 'evaluate_decision_rules' | 'run_pipeline' | 'goto_section';
                  handleUpdatePipeline(selectedPipeline.id, {
                    onComplete: { type },
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                <option value="evaluate_decision_rules">Evaluate Decision Rules</option>
                <option value="run_pipeline">Run Another Pipeline</option>
                <option value="goto_section">Go to Section</option>
              </select>
            </div>
          </div>
        ) : hasProviders ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-sm">
            Select a pipeline to edit or create a new one.
          </div>
        ) : null}
      </div>
      </div>
    </div>
  );
}

// ============================================================================
// Enrichment Card Component
// ============================================================================

interface EnrichmentCardProps {
  enrichment: Enrichment;
  index: number;
  providers: ProviderOption[];
  previousEnrichments: Enrichment[];
  sections: FormFlowSection[];
  isEditing: boolean;
  onEdit: () => void;
  onUpdate: (updates: Partial<Enrichment>) => void;
  onDelete: () => void;
}

function EnrichmentCard({
  enrichment,
  index,
  providers,
  previousEnrichments,
  sections,
  isEditing,
  onEdit,
  onUpdate,
  onDelete,
}: EnrichmentCardProps) {
  const selectedProvider = providers.find((p) => p.code === enrichment.provider);
  const selectedCheckType = selectedProvider?.checkTypes.find((ct) => ct.code === enrichment.checkType);

  // Build input sources array for two-step selection
  const inputSources = useMemo((): InputSource[] => {
    const sources: InputSource[] = [];

    // 1. Add form input source (fields from form sections)
    const inputFields: Record<string, unknown> = {};
    sections.forEach((section) => {
      section.fields?.forEach((field) => {
        // Use sample/placeholder value based on field type
        if (field.type === 'number') {
          inputFields[field.name] = 12345;
        } else if (field.type === 'date') {
          inputFields[field.name] = '2024-01-15';
        } else if (field.type === 'select') {
          inputFields[field.name] = field.options?.[0]?.value || '<selected>';
        } else {
          inputFields[field.name] = field.placeholder || `<${field.name}>`;
        }
      });
    });

    if (Object.keys(inputFields).length > 0) {
      sources.push({
        type: 'input',
        key: 'input',
        label: 'Form Input',
        sampleData: inputFields,
      });
    }

    // 2. Add previous enrichments as sources (for chaining)
    previousEnrichments.forEach((prevEnrichment) => {
      const provider = providers.find((p) => p.code === prevEnrichment.provider);
      const checkType = provider?.checkTypes.find((ct) => ct.code === prevEnrichment.checkType);

      sources.push({
        type: 'enrichment',
        key: prevEnrichment.outputKey,
        label: `${prevEnrichment.name} (${prevEnrichment.outputKey})`,
        sampleData: checkType?.sampleResponse
          ? {
              status: 'success',
              data: checkType.sampleResponse,
            }
          : undefined,
        provider: prevEnrichment.provider,
        checkType: prevEnrichment.checkType,
        isParallel: prevEnrichment.parallel !== false,
      });
    });

    return sources;
  }, [sections, previousEnrichments, providers]);

  return (
    <div className="bg-slate-800/30 rounded-lg p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">#{index + 1}</span>
          <span className="text-sm font-medium text-slate-100">{enrichment.name}</span>
          {enrichment.parallel && (
            <span className="text-[10px] bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded">
              parallel
            </span>
          )}
          {enrichment.optional && (
            <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
              optional
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onEdit}
            className="p-1 text-slate-500 hover:text-slate-300 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </button>
          <button
            onClick={onDelete}
            className="p-1 text-slate-500 hover:text-red-400 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      <div className="text-xs text-slate-400">
        {selectedProvider?.name || enrichment.provider} / {selectedCheckType?.name || enrichment.checkType}
        {selectedCheckType && (
          selectedCheckType.sampleResponse ? (
            <span className="ml-2 text-[10px] text-emerald-400/70" title="Sample response is available for field path suggestions">
              sample data available
            </span>
          ) : (
            <span className="ml-2 text-[10px] text-amber-400/70" title="No sample response configured. Ask admin to fetch one.">
              no sample data
            </span>
          )
        )}
      </div>

      {isEditing && (
        <div className="mt-3 pt-3 border-t border-slate-700 space-y-3">
          {/* Name */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Name</label>
            <input
              type="text"
              value={enrichment.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
            />
          </div>

          {/* Provider */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Provider</label>
            <select
              value={enrichment.provider}
              onChange={(e) => {
                const provider = providers.find((p) => p.code === e.target.value);
                onUpdate({
                  provider: e.target.value,
                  checkType: provider?.checkTypes[0]?.code || '',
                });
              }}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
            >
              {providers.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Check Type */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Check Type</label>
            <select
              value={enrichment.checkType}
              onChange={(e) => onUpdate({ checkType: e.target.value })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
            >
              {selectedProvider?.checkTypes.map((ct) => (
                <option key={ct.code} value={ct.code}>
                  {ct.name}
                </option>
              ))}
            </select>
          </div>

          {/* Output Key */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Output Key (for rules)</label>
            <input
              type="text"
              value={enrichment.outputKey}
              onChange={(e) => onUpdate({ outputKey: e.target.value })}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
              placeholder="e.g., wathiq"
            />
          </div>

          {/* Input Mappings - Two-Step Source Selection */}
          {selectedCheckType && selectedCheckType.inputFields.length > 0 && (
            <div>
              <label className="block text-xs text-slate-500 mb-2">
                Input Mappings
                {inputSources.length > 1 && (
                  <span className="text-slate-600 ml-1">
                    ({inputSources.length} sources available)
                  </span>
                )}
              </label>
              <div className="space-y-4">
                {selectedCheckType.inputFields.map((field) => (
                  <InputMappingField
                    key={field.name}
                    fieldName={field.name}
                    fieldLabel={field.label}
                    required={field.required}
                    value={enrichment.inputMapping[field.name] || ''}
                    onChange={(path) => {
                      onUpdate({
                        inputMapping: {
                          ...enrichment.inputMapping,
                          [field.name]: path,
                        },
                      });
                    }}
                    sources={inputSources}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Options */}
          <div className="flex gap-4">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={enrichment.parallel !== false}
                onChange={(e) => onUpdate({ parallel: e.target.checked })}
                className="rounded border-slate-600 bg-slate-800 text-purple-500"
              />
              <span className="text-xs text-slate-400">Parallel</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={enrichment.optional === true}
                onChange={(e) => onUpdate({ optional: e.target.checked })}
                className="rounded border-slate-600 bg-slate-800 text-purple-500"
              />
              <span className="text-xs text-slate-400">Optional</span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Post Rule Card Component
// ============================================================================

interface PostRuleCardProps {
  rule: PipelineRule;
  sections: FormFlowSection[];
  pipelines: EnrichmentPipeline[];
  enrichments: Enrichment[];
  sampleData: Record<string, unknown> | null;
  enrichmentKeys: string[];
  onUpdate: (updates: Partial<PipelineRule>) => void;
  onDelete: () => void;
}

function PostRuleCard({
  rule,
  sections,
  pipelines,
  enrichments,
  sampleData,
  enrichmentKeys,
  onUpdate,
  onDelete,
}: PostRuleCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  // Add condition to rule
  const handleAddCondition = () => {
    const newCondition: RuleCondition = {
      field: enrichments[0] ? `${enrichments[0].outputKey}.status` : '',
      operator: 'is_error',
    };
    onUpdate({ conditions: [...rule.conditions, newCondition] });
  };

  // Update condition
  const handleUpdateCondition = (index: number, updates: Partial<RuleCondition>) => {
    const newConditions = rule.conditions.map((c, i) => {
      if (i === index) {
        return { ...c, ...updates };
      }
      return c;
    });
    onUpdate({ conditions: newConditions });
  };

  // Delete condition
  const handleDeleteCondition = (index: number) => {
    const newConditions = rule.conditions.filter((_, i) => i !== index);
    onUpdate({ conditions: newConditions });
  };

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="text-slate-500 hover:text-slate-300"
          >
            <svg
              className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <input
            type="text"
            value={rule.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            className="text-sm bg-transparent border-none text-slate-100 focus:outline-none"
          />
        </div>
        <button
          onClick={onDelete}
          className="p-1 text-slate-500 hover:text-red-400 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-slate-700 space-y-3">
          {/* Conditions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs text-slate-500">Conditions (AND)</label>
              <button
                onClick={handleAddCondition}
                className="text-xs text-purple-400 hover:text-purple-300"
              >
                + Add
              </button>
            </div>
            <div className="space-y-2">
              {rule.conditions.map((condition, index) => (
                <div key={index} className="flex items-center gap-2">
                  <FieldPathPicker
                    value={condition.field}
                    onChange={(path) => handleUpdateCondition(index, { field: path })}
                    sampleData={sampleData}
                    enrichmentKeys={enrichmentKeys}
                    placeholder="e.g., wathiq.status"
                    className="flex-1"
                  />
                  <SimpleOperatorSelector
                    value={condition.operator}
                    onChange={(op) => handleUpdateCondition(index, { operator: op as ConditionOperator })}
                  />
                  {operatorRequiresValue(condition.operator) && (
                    <input
                      type="text"
                      value={String(condition.value ?? '')}
                      onChange={(e) => handleUpdateCondition(index, { value: e.target.value })}
                      className="w-24 px-2 py-1 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
                      placeholder="value"
                    />
                  )}
                  <button
                    onClick={() => handleDeleteCondition(index)}
                    className="p-1 text-slate-500 hover:text-red-400"
                  >
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
              {rule.conditions.length === 0 && (
                <div className="text-xs text-slate-500 italic">No conditions (always matches)</div>
              )}
            </div>
          </div>

          {/* Action */}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Then</label>
            <select
              value={rule.action.type}
              onChange={(e) => {
                const type = e.target.value as 'goto_section' | 'run_pipeline' | 'continue';
                onUpdate({ action: { type } });
              }}
              className="w-full px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
            >
              <option value="continue">Continue to next</option>
              <option value="goto_section">Go to Section</option>
              <option value="run_pipeline">Run Pipeline</option>
            </select>

            {rule.action.type === 'goto_section' && (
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

            {rule.action.type === 'run_pipeline' && (
              <select
                value={rule.action.pipelineId || ''}
                onChange={(e) => onUpdate({ action: { ...rule.action, pipelineId: e.target.value } })}
                className="w-full mt-2 px-2 py-1.5 text-xs bg-slate-900/50 border border-slate-600 rounded text-slate-200"
              >
                <option value="">Select pipeline...</option>
                {pipelines.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
