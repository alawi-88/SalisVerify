'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, WorkflowStepV2, StepRule, StepConnectorType, ProviderCatalogEntry, StepDefaultAction } from '@/lib/api';
import Link from 'next/link';
import StepRulesBuilder from '@/components/workflow/StepRulesBuilder';
import StepConnector from '@/components/workflow/StepConnector';
import WorkflowTestPanel from '@/components/workflow/WorkflowTestPanel';
import { Tabs, Tab } from '@/components/ui/Tabs';
import { WebhookQuickSetup } from '@/components/webhooks/WebhookQuickSetup';

// System fields that are always valid for rule conditions
const SYSTEM_FIELDS = ['step.status', 'step.resultCode', 'step.latencyMs'];

type TabId = 'overview' | 'steps' | 'test' | 'notifications';

interface WorkflowEditorProps {
  workflowId?: string; // undefined for create, string for edit
  initialTab?: TabId;
}

interface WorkflowData {
  id: string;
  name: string;
  description?: string;
  endpointSlug?: string;
  isDefault: boolean;
  status: 'draft' | 'active' | 'archived';
  definition: {
    version: number;
    steps: WorkflowStepV2[];
    settings?: {
      timeoutSeconds?: number;
      defaultDecision?: 'approved' | 'denied' | 'review';
    };
  };
}

export default function WorkflowEditor({ workflowId, initialTab = 'overview' }: WorkflowEditorProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEditMode = !!workflowId;

  // Tab state
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId as TabId);
    if (isEditMode) {
      router.push(`/workflows/${workflowId}?tab=${tabId}`, { scroll: false });
    }
  };

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [endpointSlug, setEndpointSlug] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [defaultDecision, setDefaultDecision] = useState<'approved' | 'denied' | 'review'>('approved');
  const [steps, setSteps] = useState<WorkflowStepV2[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showWebhookNudge, setShowWebhookNudge] = useState(false);

  // Fetch existing workflow (only in edit mode)
  const { data: workflow, isLoading, error } = useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => api.workflows.get(workflowId!),
    enabled: isEditMode,
  });

  // Fetch provider catalog for dropdown
  const { data: providers, isLoading: providersLoading } = useQuery({
    queryKey: ['providerCatalog'],
    queryFn: () => api.providerCatalog.list(),
    staleTime: 1000 * 60 * 5,
  });

  // Build check types from provider catalog
  const checkTypes = useMemo(() => {
    if (!providers || providers.length === 0) {
      return [];
    }
    const types: Array<{ provider: string; code: string; name: string; providerName: string }> = [];
    providers.forEach((provider: ProviderCatalogEntry) => {
      if (provider.isActive && provider.checkTypes) {
        provider.checkTypes.forEach((ct) => {
          if (ct.isActive) {
            types.push({
              provider: provider.code,
              code: ct.code,
              name: ct.name,
              providerName: provider.name,
            });
          }
        });
      }
    });
    return types;
  }, [providers]);

  // Initialize form with workflow data (edit mode)
  useEffect(() => {
    if (workflow && !initialized) {
      setName(workflow.name);
      setDescription(workflow.description || '');
      setEndpointSlug(workflow.endpointSlug || '');
      setIsDefault(workflow.isDefault);
      setDefaultDecision(workflow.definition.settings?.defaultDecision || 'review');
      setSteps(workflow.definition.steps as WorkflowStepV2[]);
      setInitialized(true);
    }
  }, [workflow, initialized]);

  // Auto-generate slug from name (create mode only)
  const generateSlug = (workflowName: string) => {
    return workflowName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .substring(0, 50);
  };

  const handleNameChange = (newName: string) => {
    setName(newName);
    setHasUnsavedChanges(true);
    // Auto-generate slug if not manually set (create mode) or if slug matches old auto-generated
    if (!isEditMode && (!endpointSlug || endpointSlug === generateSlug(name))) {
      setEndpointSlug(generateSlug(newName));
    }
  };

  // Mutations
  const createMutation = useMutation({
    mutationFn: (data: any) => api.workflows.create(data),
    onSuccess: (newWorkflow: any) => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      // Redirect to edit page so user can test
      router.push(`/workflows/${newWorkflow.id}?tab=test`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => api.workflows.update(workflowId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['workflow', workflowId] });
      setHasUnsavedChanges(false);
    },
  });

  const publishMutation = useMutation({
    mutationFn: () => api.workflows.activate(workflowId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['workflow', workflowId] });
      setShowWebhookNudge(true);
    },
  });

  const unpublishMutation = useMutation({
    mutationFn: () => api.workflows.archive(workflowId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['workflow', workflowId] });
    },
  });

  const copyEndpoint = () => {
    if (endpointSlug) {
      navigator.clipboard.writeText(`POST /api/v1/workflows/${endpointSlug}/verify`);
    }
  };

  const addStep = () => {
    const firstCheck = checkTypes[0];
    const newStep: WorkflowStepV2 = {
      id: `step_${Date.now()}`,
      name: '',
      providerCode: firstCheck?.provider || '',
      checkType: firstCheck?.code || '',
      required: true,
      timeout: 60,
      rules: [],
      connector: 'AND',
    };
    setSteps([...steps, newStep]);
    setHasUnsavedChanges(true);
  };

  const updateStep = (index: number, updates: Partial<WorkflowStepV2>) => {
    const newSteps = [...steps];
    newSteps[index] = { ...newSteps[index], ...updates };
    setSteps(newSteps);
    setHasUnsavedChanges(true);
  };

  const updateStepRules = (index: number, rules: StepRule[], defaultAction?: StepDefaultAction) => {
    updateStep(index, { rules, defaultAction });
  };

  const updateStepConnector = (index: number, connector: StepConnectorType) => {
    updateStep(index, { connector });
  };

  const removeStep = (index: number) => {
    setSteps(steps.filter((_, i) => i !== index));
    setHasUnsavedChanges(true);
  };

  // Validation state
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Validate rule field paths against provider catalog
  const validateWorkflow = async (): Promise<string[]> => {
    const errors: string[] = [];

    if (!name.trim()) {
      errors.push('Workflow name is required');
    }

    if (steps.length === 0) {
      errors.push('At least one step is required');
    }

    for (const step of steps) {
      if (!step.name.trim()) {
        errors.push(`Step ${steps.indexOf(step) + 1} requires a name`);
      }

      if (!step.rules || step.rules.length === 0) continue;

      let validFields: string[] = [...SYSTEM_FIELDS];
      try {
        const ruleFields = await api.providerCatalog.getRuleFields(step.providerCode, step.checkType);
        validFields = [...validFields, ...ruleFields.map(f => f.path)];
      } catch {
        console.warn(`Could not fetch rule fields for ${step.providerCode}/${step.checkType}`);
        continue;
      }

      for (const rule of step.rules) {
        const checkConditions = (conditions: any[]) => {
          for (const cond of conditions) {
            if ('logic' in cond && cond.conditions) {
              checkConditions(cond.conditions);
            } else if (cond.field) {
              if (!validFields.includes(cond.field)) {
                errors.push(
                  `Step "${step.name || 'Unnamed'}": Rule "${rule.name || 'Unnamed'}" uses invalid field "${cond.field}"`
                );
              }
            }
          }
        };

        if (rule.conditions?.conditions) {
          checkConditions(rule.conditions.conditions);
        }
      }
    }

    return errors;
  };

  // Check which tabs have errors
  const tabHasErrors = useMemo(() => ({
    overview: validationErrors.some(e => e.toLowerCase().includes('name')),
    steps: validationErrors.some(e => e.toLowerCase().includes('step') || e.toLowerCase().includes('rule')),
    test: false,
  }), [validationErrors]);

  // Count total rules
  const totalRules = useMemo(() => {
    return steps.reduce((acc, step) => acc + (step.rules?.length || 0), 0);
  }, [steps]);

  const handleSaveDraft = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setValidationErrors([]);

    const errors = await validateWorkflow();
    if (errors.length > 0) {
      setValidationErrors(errors);
      if (errors.some(e => e.toLowerCase().includes('step') || e.toLowerCase().includes('rule'))) {
        setActiveTab('steps');
      }
      return;
    }

    const workflowData = {
      name,
      description,
      endpointSlug: endpointSlug || undefined,
      isDefault,
      definition: {
        version: 2,
        steps,
        settings: {
          timeoutSeconds: 300,
          defaultDecision,
        },
      },
    };

    if (isEditMode) {
      updateMutation.mutate(workflowData);
    } else {
      createMutation.mutate(workflowData);
    }
  };

  const handlePublish = async () => {
    // First save any changes
    if (hasUnsavedChanges) {
      await handleSaveDraft();
    }
    publishMutation.mutate();
  };

  const handleUnpublish = () => {
    unpublishMutation.mutate();
  };

  // Define tabs with badges
  const tabs: Tab[] = [
    { id: 'overview', label: 'Overview', hasError: tabHasErrors.overview },
    { id: 'steps', label: 'Steps & Rules', badge: steps.length > 0 ? `${steps.length}` : undefined, hasError: tabHasErrors.steps },
    { id: 'test', label: 'Test', badge: isEditMode && workflow?.status === 'draft' ? '!' : undefined },
    { id: 'notifications', label: 'Notifications' },
  ];

  // Loading state (edit mode only)
  if (isEditMode && isLoading) {
    return <div className="animate-pulse text-slate-400">Loading workflow...</div>;
  }

  if (isEditMode && error) {
    return (
      <div className="text-red-400">
        Error loading workflow: {(error as Error).message}
      </div>
    );
  }

  const isDraft = !isEditMode || workflow?.status === 'draft';
  const isPublished = isEditMode && workflow?.status === 'active';

  return (
    <div className="flex flex-col min-h-[calc(100vh-120px)] overflow-x-hidden">
      {/* Header */}
      <div className="mb-6">
        <Link href="/workflows" className="text-purple-400 hover:text-purple-300 text-sm transition-colors">
          &larr; Back to Workflows
        </Link>
        <div className="flex items-center justify-between mt-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-100">
              {isEditMode ? 'Edit Workflow' : 'Create Workflow'}
            </h1>
            <p className="text-slate-400 mt-1">
              {isDraft
                ? 'Configure and test your workflow before publishing'
                : 'Update verification steps and decision rules'
              }
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Badge */}
            {isEditMode && (
              <span className={`px-3 py-1 text-xs font-medium rounded-full ${
                workflow?.status === 'active'
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : workflow?.status === 'draft'
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
              }`}>
                {workflow?.status === 'active' ? 'Published' : workflow?.status}
              </span>
            )}
            {!isEditMode && (
              <span className="px-3 py-1 text-xs font-medium rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                New Draft
              </span>
            )}
            {hasUnsavedChanges && (
              <span className="text-xs text-amber-400">Unsaved changes</span>
            )}
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <Tabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />

      {/* Tab Content */}
      <form onSubmit={handleSaveDraft} className="flex-1 flex flex-col">
        <div className="flex-1">
          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Basic Information */}
              <div className="glass-card">
                <h2 className="text-lg font-semibold text-slate-100 mb-4">Basic Information</h2>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="label">Workflow Name</label>
                      <input
                        type="text"
                        className="input"
                        placeholder="e.g., Premium Loan Application"
                        value={name}
                        onChange={(e) => handleNameChange(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <label className="label">
                        API Endpoint Slug
                        <span className="text-slate-500 font-normal ml-1">
                          {isPublished ? '(locked)' : '(optional)'}
                        </span>
                      </label>
                      <div className="flex flex-wrap items-center">
                        <span className="text-slate-500 text-sm mr-1">/workflows/</span>
                        <input
                          type="text"
                          className="input"
                          placeholder="premium_loan"
                          value={endpointSlug}
                          onChange={(e) => {
                            setEndpointSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                            setHasUnsavedChanges(true);
                          }}
                          disabled={isPublished}
                        />
                        <span className="text-slate-500 text-sm ml-1">/verify</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {isPublished
                          ? 'Cannot change endpoint slug after publishing'
                          : 'Creates a dedicated API endpoint for this workflow'
                        }
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="label">Description</label>
                    <textarea
                      className="input"
                      rows={2}
                      placeholder="Describe what this workflow is used for"
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        setHasUnsavedChanges(true);
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-6 flex-wrap">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={isDefault}
                        onChange={(e) => {
                          setIsDefault(e.target.checked);
                          setHasUnsavedChanges(true);
                        }}
                        className="mr-2 accent-purple-500"
                      />
                      <span className="text-sm text-slate-300">Set as default workflow</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="text-sm text-slate-300">Default decision if all steps pass:</span>
                      <select
                        className="select text-sm py-1"
                        value={defaultDecision}
                        onChange={(e) => {
                          setDefaultDecision(e.target.value as 'approved' | 'denied' | 'review');
                          setHasUnsavedChanges(true);
                        }}
                      >
                        <option value="approved">Approve</option>
                        <option value="review">Review</option>
                        <option value="denied">Deny</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Workflow Summary */}
              {steps.length > 0 && (
                <div className="glass-card bg-slate-800/50">
                  <h3 className="text-lg font-semibold text-slate-100 mb-4">Workflow Summary</h3>

                  {/* Quick Stats */}
                  <div className="grid grid-cols-3 gap-4 mb-4">
                    <div className="bg-slate-700/30 rounded-lg p-3 text-center">
                      <p className="text-2xl font-bold text-purple-400">{steps.length}</p>
                      <p className="text-xs text-slate-400">Steps</p>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-3 text-center">
                      <p className="text-2xl font-bold text-purple-400">{totalRules}</p>
                      <p className="text-xs text-slate-400">Rules</p>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-3 text-center">
                      <p className={`text-2xl font-bold ${isPublished ? 'text-green-400' : 'text-amber-400'}`}>
                        {isPublished ? '●' : '○'}
                      </p>
                      <p className="text-xs text-slate-400">{isPublished ? 'Published' : 'Draft'}</p>
                    </div>
                  </div>

                  {/* Visual Flow */}
                  <div className="flex items-center flex-wrap gap-2 text-sm mb-4">
                    {steps.map((step, index) => (
                      <span key={step.id} className="flex items-center">
                        <span className="bg-slate-700/50 border border-slate-600/50 rounded px-2 py-1 text-slate-300">
                          {step.name || `Step ${index + 1}`}
                          {step.rules && step.rules.length > 0 && (
                            <span className="ml-1 text-xs text-purple-400">
                              ({step.rules.length} rule{step.rules.length > 1 ? 's' : ''})
                            </span>
                          )}
                        </span>
                        {index < steps.length - 1 && (
                          <span className="mx-2 text-slate-500 font-medium">
                            {step.connector || 'AND'}
                          </span>
                        )}
                      </span>
                    ))}
                    <span className="text-slate-500">→</span>
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      defaultDecision === 'approved' ? 'bg-green-500/20 text-green-400 border border-green-500/30' :
                      defaultDecision === 'denied' ? 'bg-red-500/20 text-red-400 border border-red-500/30' :
                      'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    }`}>
                      {defaultDecision.toUpperCase()}
                    </span>
                  </div>

                  {/* API Endpoint */}
                  {endpointSlug && isPublished && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 pt-4 border-t border-slate-700/50">
                      <p className="text-sm text-slate-400 flex-shrink-0">API Endpoint:</p>
                      <code className="bg-slate-700/50 px-2 py-1 rounded text-purple-400 text-sm break-all">
                        POST /api/v1/workflows/{endpointSlug}/verify
                      </code>
                      <button
                        type="button"
                        onClick={copyEndpoint}
                        className="text-sm text-purple-400 hover:text-purple-300 transition-colors ml-2"
                      >
                        Copy
                      </button>
                    </div>
                  )}

                  {/* Public Form URL (Salis Apply) */}
                  {endpointSlug && isPublished && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 pt-4 border-t border-slate-700/50">
                      <p className="text-sm text-slate-400 flex-shrink-0">Public Form:</p>
                      <code className="bg-slate-700/50 px-2 py-1 rounded text-green-400 text-sm break-all">
                        /apply/{endpointSlug}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/apply/${endpointSlug}`;
                          navigator.clipboard.writeText(url);
                        }}
                        className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                      >
                        Copy
                      </button>
                      <a
                        href={`/apply/${endpointSlug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                      >
                        Open →
                      </a>
                    </div>
                  )}

                  {!isPublished && endpointSlug && (
                    <div className="pt-4 border-t border-slate-700/50">
                      <p className="text-sm text-amber-400">
                        API endpoint and public form will be available after publishing
                      </p>
                    </div>
                  )}
                </div>
              )}

              {steps.length === 0 && (
                <div className="glass-card text-center py-12">
                  <p className="text-slate-400 mb-2">No steps configured yet</p>
                  <p className="text-sm text-slate-500 mb-4">
                    Go to the Steps & Rules tab to add verification steps
                  </p>
                  <button
                    type="button"
                    onClick={() => handleTabChange('steps')}
                    className="btn-primary text-sm"
                  >
                    Configure Steps
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Steps & Rules Tab */}
          {activeTab === 'steps' && (
            <div className="glass-card">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-100">Verification Steps</h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Add provider checks with decision rules that evaluate after each step
                  </p>
                </div>
                <button type="button" onClick={addStep} className="btn-secondary text-sm">
                  + Add Step
                </button>
              </div>

              {steps.length === 0 ? (
                <div className="text-center py-8 border-2 border-dashed border-slate-700 rounded-lg">
                  <p className="text-slate-400 mb-2">No steps added yet</p>
                  <p className="text-xs text-slate-500 mb-4">
                    Each step runs a provider check and can have rules that short-circuit the workflow
                  </p>
                  <button type="button" onClick={addStep} className="btn-primary text-sm">
                    Add your first step
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {steps.map((step, index) => (
                    <div key={step.id}>
                      {/* Step Card */}
                      <div className="border border-slate-700/50 rounded-lg p-4 bg-slate-800/30">
                        <div className="flex items-center justify-between mb-4">
                          <span className="text-sm font-medium text-slate-400">
                            Step {index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeStep(index)}
                            className="text-red-400 hover:text-red-300 text-sm transition-colors"
                          >
                            Remove
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="label">Step Name</label>
                            <input
                              type="text"
                              className="input"
                              placeholder="e.g., Credit Check"
                              value={step.name}
                              onChange={(e) => updateStep(index, { name: e.target.value })}
                              required
                            />
                          </div>

                          <div>
                            <label className="label">Provider</label>
                            <select
                              className="select"
                              value={step.providerCode}
                              onChange={(e) => {
                                const newProvider = e.target.value;
                                const firstCheck = checkTypes.find(ct => ct.provider === newProvider);
                                updateStep(index, {
                                  providerCode: newProvider,
                                  checkType: firstCheck?.code || '',
                                });
                              }}
                            >
                              {providersLoading && (
                                <option disabled>Loading providers...</option>
                              )}
                              {checkTypes.length === 0 && !providersLoading && (
                                <option disabled>No providers configured</option>
                              )}
                              {Array.from(new Set(checkTypes.map(ct => ct.provider))).map((providerCode) => {
                                const providerInfo = checkTypes.find(ct => ct.provider === providerCode);
                                return (
                                  <option key={providerCode} value={providerCode}>
                                    {providerInfo?.providerName || providerCode}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div>
                            <label className="label">Check Type</label>
                            <select
                              className="select"
                              value={step.checkType}
                              onChange={(e) => updateStep(index, { checkType: e.target.value })}
                            >
                              {checkTypes
                                .filter(ct => ct.provider === step.providerCode)
                                .map((check) => (
                                  <option key={check.code} value={check.code}>
                                    {check.name}
                                  </option>
                                ))}
                            </select>
                          </div>

                          <div>
                            <label className="label">Timeout (seconds)</label>
                            <input
                              type="number"
                              className="input"
                              value={step.timeout}
                              onChange={(e) => updateStep(index, { timeout: parseInt(e.target.value) })}
                              min={5}
                              max={300}
                            />
                          </div>

                          <div className="flex items-end">
                            <label className="flex items-center">
                              <input
                                type="checkbox"
                                checked={step.required}
                                onChange={(e) => updateStep(index, { required: e.target.checked })}
                                className="mr-2 accent-purple-500"
                              />
                              <span className="text-sm text-slate-300">Required step</span>
                            </label>
                          </div>
                        </div>

                        {/* Embedded Rules Builder */}
                        <StepRulesBuilder
                          rules={step.rules || []}
                          defaultAction={step.defaultAction}
                          onChange={(rules, defaultAction) => updateStepRules(index, rules, defaultAction)}
                          stepName={step.name}
                          providerCode={step.providerCode}
                          checkType={step.checkType}
                        />
                      </div>

                      {/* Connector between steps */}
                      {index < steps.length - 1 && (
                        <StepConnector
                          connector={step.connector || 'AND'}
                          onChange={(connector) => updateStepConnector(index, connector)}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Test Tab */}
          {activeTab === 'test' && (
            <div>
              {!isEditMode ? (
                <div className="glass-card text-center py-12">
                  <p className="text-slate-400 mb-2">Save your workflow first</p>
                  <p className="text-sm text-slate-500 mb-4">
                    You need to save the workflow as a draft before you can test it
                  </p>
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="btn-primary text-sm"
                    disabled={createMutation.isPending || steps.length === 0 || !name}
                  >
                    {createMutation.isPending ? 'Saving...' : 'Save Draft & Continue to Test'}
                  </button>
                </div>
              ) : steps.length > 0 ? (
                <div className="space-y-6">
                  <WorkflowTestPanel
                    workflowId={workflowId!}
                    steps={steps}
                    workflowName={name}
                    isActive={workflow?.status === 'active'}
                  />

                  {/* Publish Section */}
                  {isDraft && (
                    <div className="glass-card bg-gradient-to-r from-green-500/10 to-slate-800/50 border-green-500/30">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-lg font-semibold text-green-400">Ready to Publish?</h3>
                          <p className="text-sm text-slate-400 mt-1">
                            Once published, your workflow will be available via the API endpoint.
                            {endpointSlug && (
                              <code className="ml-1 bg-slate-700/50 px-1 rounded text-purple-400">
                                /workflows/{endpointSlug}/verify
                              </code>
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handlePublish}
                          className="btn-primary bg-green-600 hover:bg-green-500"
                          disabled={publishMutation.isPending || hasUnsavedChanges}
                        >
                          {publishMutation.isPending ? 'Publishing...' : 'Publish Workflow'}
                        </button>
                      </div>
                      {hasUnsavedChanges && (
                        <p className="text-xs text-amber-400 mt-2">
                          Save your changes before publishing
                        </p>
                      )}
                    </div>
                  )}

                  {isPublished && (
                    <div className="glass-card bg-gradient-to-r from-amber-500/10 to-slate-800/50 border-amber-500/30">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-lg font-semibold text-amber-400">Workflow is Published</h3>
                          <p className="text-sm text-slate-400 mt-1">
                            This workflow is currently active and accessible via the API.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleUnpublish}
                          className="btn-secondary text-amber-400 border-amber-500/30 hover:bg-amber-500/10"
                          disabled={unpublishMutation.isPending}
                        >
                          {unpublishMutation.isPending ? 'Unpublishing...' : 'Unpublish'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Post-publish webhook nudge */}
                  {showWebhookNudge && (
                    <div className="glass-card bg-gradient-to-r from-purple-500/10 to-slate-800/50 border-purple-500/30">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <svg className="w-5 h-5 text-purple-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                          </svg>
                          <div>
                            <p className="text-sm text-slate-300">
                              Workflow published! Set up a webhook to receive real-time results.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 ml-4">
                          <button
                            type="button"
                            onClick={() => handleTabChange('notifications' as TabId)}
                            className="px-3 py-1.5 text-xs font-medium text-purple-400 bg-purple-500/10 hover:bg-purple-500/20 rounded-lg transition-colors"
                          >
                            Configure webhooks
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowWebhookNudge(false)}
                            className="text-slate-500 hover:text-slate-300 transition-colors"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="glass-card text-center py-12">
                  <p className="text-slate-400 mb-2">No steps to test</p>
                  <p className="text-sm text-slate-500 mb-4">
                    Add verification steps before testing the workflow
                  </p>
                  <button
                    type="button"
                    onClick={() => handleTabChange('steps')}
                    className="btn-primary text-sm"
                  >
                    Add Steps
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Notifications Tab */}
          {activeTab === 'notifications' && (
            <div>
              <WebhookQuickSetup context="workflow" contextName={name || 'this workflow'} />
            </div>
          )}
        </div>

        {/* Sticky Footer with Save/Cancel */}
        <div className="sticky bottom-0 bg-slate-900/95 backdrop-blur-sm border-t border-slate-700/50 mt-6 py-4 px-4 md:px-6">
          <div className="flex justify-between items-center max-w-7xl mx-auto">
            <div className="flex items-center gap-4">
              {validationErrors.length > 0 && (
                <div className="text-red-400 text-sm flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500" />
                  {validationErrors.length} validation error{validationErrors.length > 1 ? 's' : ''}
                </div>
              )}
              {hasUnsavedChanges && validationErrors.length === 0 && (
                <div className="text-amber-400 text-sm flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Unsaved changes
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <Link href="/workflows" className="btn-secondary">
                Cancel
              </Link>
              <button
                type="submit"
                className="btn-primary"
                disabled={
                  (isEditMode ? updateMutation.isPending : createMutation.isPending) ||
                  steps.length === 0 ||
                  !name
                }
              >
                {isEditMode
                  ? (updateMutation.isPending ? 'Saving...' : 'Save Draft')
                  : (createMutation.isPending ? 'Creating...' : 'Save Draft')
                }
              </button>
            </div>
          </div>
        </div>

        {/* Error Messages */}
        {validationErrors.length > 0 && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mt-4">
            <p className="text-red-400 font-medium mb-2">Workflow validation failed:</p>
            <ul className="list-disc list-inside text-red-300/80 text-sm space-y-1">
              {validationErrors.map((error, i) => (
                <li key={i}>{error}</li>
              ))}
            </ul>
          </div>
        )}

        {(createMutation.isError || updateMutation.isError) && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 text-red-400 text-sm mt-4">
            Error saving workflow: {((createMutation.error || updateMutation.error) as Error)?.message || 'Unknown error'}
          </div>
        )}

        {(publishMutation.isError || unpublishMutation.isError) && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 text-red-400 text-sm mt-4">
            Error updating workflow status: {((publishMutation.error || unpublishMutation.error) as Error)?.message || 'Unknown error'}
          </div>
        )}
      </form>
    </div>
  );
}
