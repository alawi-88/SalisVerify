'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api, Form, FormConfig, FormSection, FormFieldConfig, Workflow, AvailableField } from '@/lib/api';
import { Spinner, StatusBadge } from '@/components/ui';
import { FormBuilder } from '@/components/form-builder';
import { PublicFormRenderer } from '@/components/forms/PublicFormRenderer';
import { validateFormForPublishing, FormValidationResult } from '@/lib/form-validator';

/**
 * Form Builder Page
 *
 * This is the main form builder with three tabs:
 * 1. Overview - Form settings and workflow connections
 * 2. Fields - Drag-and-drop field editor (Phase 4B)
 * 3. Preview - Live form preview (Phase 4C)
 *
 * Current implementation: Shell/scaffold for Phase 4A
 * Full implementation will be in Phase 4B-4D
 */
export default function FormBuilderPage() {
  const router = useRouter();
  const params = useParams();
  const queryClient = useQueryClient();
  const formId = params.id as string;

  const [activeTab, setActiveTab] = useState<'overview' | 'fields' | 'preview'>('overview');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [localForm, setLocalForm] = useState<Form | null>(null);
  const [validationResult, setValidationResult] = useState<FormValidationResult | null>(null);
  const [showValidationModal, setShowValidationModal] = useState(false);

  // Fetch form data
  const {
    data: form,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['form', formId],
    queryFn: () => api.forms.get(formId),
    enabled: !!formId,
  });

  // Fetch all workflows for reference
  const { data: workflows = [], isLoading: isLoadingWorkflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  // Extract connected workflow IDs
  const connectedWorkflowIds = useMemo(() => {
    return localForm?.config.workflows.map((w) => w.workflowId) || [];
  }, [localForm?.config.workflows]);

  // Fetch available fields from connected workflows
  const {
    data: availableFields = [],
    isLoading: isLoadingFields,
    error: fieldsError,
    refetch: refetchFields,
  } = useQuery({
    queryKey: ['available-fields', connectedWorkflowIds],
    queryFn: () => api.forms.getAvailableFields(connectedWorkflowIds),
    enabled: connectedWorkflowIds.length > 0,
    retry: 2,
  });

  // Initialize local form state when data loads
  useEffect(() => {
    if (form && !localForm) {
      setLocalForm(form);
    }
  }, [form, localForm]);

  // Update form mutation
  const updateForm = useMutation({
    mutationFn: (data: Partial<Form>) =>
      api.forms.update(formId, {
        name: data.name,
        description: data.description,
        config: data.config,
      }),
    onSuccess: (updatedForm) => {
      setLocalForm(updatedForm);
      setHasUnsavedChanges(false);
      queryClient.invalidateQueries({ queryKey: ['form', formId] });
      queryClient.invalidateQueries({ queryKey: ['forms'] });
    },
  });

  // Publish form mutation
  const publishForm = useMutation({
    mutationFn: () => api.forms.publish(formId),
    onSuccess: (updatedForm) => {
      setLocalForm(updatedForm);
      queryClient.invalidateQueries({ queryKey: ['form', formId] });
      queryClient.invalidateQueries({ queryKey: ['forms'] });
    },
  });

  // Unpublish form mutation
  const unpublishForm = useMutation({
    mutationFn: () => api.forms.unpublish(formId),
    onSuccess: (updatedForm) => {
      setLocalForm(updatedForm);
      queryClient.invalidateQueries({ queryKey: ['form', formId] });
      queryClient.invalidateQueries({ queryKey: ['forms'] });
    },
  });

  // Delete form mutation
  const deleteForm = useMutation({
    mutationFn: () => api.forms.delete(formId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['forms'] });
      router.push('/forms');
    },
  });

  // Handle local changes
  const updateLocalForm = (updates: Partial<Form>) => {
    if (localForm) {
      setLocalForm({ ...localForm, ...updates });
      setHasUnsavedChanges(true);
    }
  };

  // Handle save
  const handleSave = () => {
    if (localForm) {
      updateForm.mutate(localForm);
    }
  };

  // Handle publish with validation
  const handlePublish = () => {
    if (!localForm) return;

    // Validate the form first
    const result = validateFormForPublishing(localForm, availableFields);
    setValidationResult(result);

    if (result.isValid) {
      // If there are warnings, show them but allow publishing
      if (result.warnings.length > 0) {
        setShowValidationModal(true);
      } else {
        // No errors or warnings, publish directly
        publishForm.mutate();
      }
    } else {
      // Errors found, show modal
      setShowValidationModal(true);
    }
  };

  // Confirm publish after validation
  const handleConfirmPublish = () => {
    setShowValidationModal(false);
    publishForm.mutate();
  };

  // Get status badge
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'published':
        return <StatusBadge status="success">Published</StatusBadge>;
      case 'draft':
        return <StatusBadge status="warning">Draft</StatusBadge>;
      case 'archived':
        return <StatusBadge status="neutral">Archived</StatusBadge>;
      default:
        return <StatusBadge status="neutral">{status}</StatusBadge>;
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !localForm) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
        <p className="text-red-400">
          {error ? `Failed to load form: ${(error as Error).message}` : 'Form not found'}
        </p>
        <Link href="/forms" className="text-purple-400 hover:text-purple-300 mt-2 inline-block">
          Back to Forms
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-400 mb-2">
            <Link href="/forms" className="hover:text-slate-300 transition-colors">
              Forms
            </Link>
            <span>/</span>
            <span className="text-slate-300">{localForm.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-100">{localForm.name}</h1>
            {getStatusBadge(localForm.status)}
            {hasUnsavedChanges && (
              <span className="text-xs text-amber-400 bg-amber-500/10 px-2 py-1 rounded">
                Unsaved changes
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {localForm.status === 'draft' ? (
            <button
              onClick={handlePublish}
              disabled={publishForm.isPending || hasUnsavedChanges}
              className="px-4 py-2 text-sm font-medium text-green-400 border border-green-500/50 rounded-lg hover:bg-green-500/10 transition-colors disabled:opacity-50"
            >
              {publishForm.isPending ? 'Publishing...' : 'Publish'}
            </button>
          ) : (
            <button
              onClick={() => unpublishForm.mutate()}
              disabled={unpublishForm.isPending}
              className="px-4 py-2 text-sm font-medium text-amber-400 border border-amber-500/50 rounded-lg hover:bg-amber-500/10 transition-colors disabled:opacity-50"
            >
              {unpublishForm.isPending ? 'Unpublishing...' : 'Unpublish'}
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={updateForm.isPending || !hasUnsavedChanges}
            className="btn-primary disabled:opacity-50"
          >
            {updateForm.isPending ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {/* Validation Modal */}
      {showValidationModal && validationResult && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-100 mb-4">
              {validationResult.isValid ? 'Review Before Publishing' : 'Cannot Publish Form'}
            </h3>

            {/* Errors */}
            {validationResult.errors.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-medium text-red-400 mb-2">
                  Errors ({validationResult.errors.length})
                </h4>
                <ul className="space-y-2">
                  {validationResult.errors.map((error, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3"
                    >
                      <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {error.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Warnings */}
            {validationResult.warnings.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-medium text-amber-400 mb-2">
                  Warnings ({validationResult.warnings.length})
                </h4>
                <ul className="space-y-2">
                  {validationResult.warnings.map((warning, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3"
                    >
                      <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      {warning.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowValidationModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100 transition-colors"
              >
                {validationResult.isValid ? 'Cancel' : 'Close'}
              </button>
              {validationResult.isValid && (
                <button
                  onClick={handleConfirmPublish}
                  disabled={publishForm.isPending}
                  className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-500 transition-colors disabled:opacity-50"
                >
                  {publishForm.isPending ? 'Publishing...' : 'Publish Anyway'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-700/50">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'overview'
                ? 'text-purple-400 border-purple-500'
                : 'text-slate-400 border-transparent hover:text-slate-300'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab('fields')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'fields'
                ? 'text-purple-400 border-purple-500'
                : 'text-slate-400 border-transparent hover:text-slate-300'
            }`}
          >
            Fields
          </button>
          <button
            onClick={() => setActiveTab('preview')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'preview'
                ? 'text-purple-400 border-purple-500'
                : 'text-slate-400 border-transparent hover:text-slate-300'
            }`}
          >
            Preview
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <OverviewTab
          form={localForm}
          onUpdate={updateLocalForm}
          onDelete={() => deleteForm.mutate()}
          isDeleting={deleteForm.isPending}
        />
      )}

      {activeTab === 'fields' && (
        <FieldsTab
          form={localForm}
          workflows={workflows}
          availableFields={availableFields}
          onUpdate={updateLocalForm}
          isLoadingWorkflows={isLoadingWorkflows}
          isLoadingFields={isLoadingFields}
          fieldsError={fieldsError as Error | null}
          onRetryFields={refetchFields}
        />
      )}

      {activeTab === 'preview' && <PreviewTab form={localForm} />}
    </div>
  );
}

// ============================================================================
// Overview Tab
// ============================================================================

function OverviewTab({
  form,
  onUpdate,
  onDelete,
  isDeleting,
}: {
  form: Form;
  onUpdate: (updates: Partial<Form>) => void;
  onDelete: () => void;
  isDeleting: boolean;
}) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  return (
    <div className="space-y-6">
      {/* Basic Info */}
      <div className="glass-card">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Basic Information</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Form Name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              className="w-full px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Description</label>
            <textarea
              value={form.description || ''}
              onChange={(e) => onUpdate({ description: e.target.value })}
              rows={3}
              className="w-full px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50 resize-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Public URL</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-purple-400">
                {typeof window !== 'undefined' ? window.location.origin : ''}/f/{form.slug}
              </code>
              <button
                onClick={() => {
                  const url = `${window.location.origin}/f/${form.slug}`;
                  navigator.clipboard.writeText(url);
                }}
                className="px-4 py-2.5 text-sm font-medium text-purple-400 border border-purple-500/50 rounded-lg hover:bg-purple-500/10 transition-colors"
              >
                Copy
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Connected Workflows */}
      <div className="glass-card">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Connected Workflows</h2>
        <div className="space-y-2">
          {form.config.workflows.length === 0 ? (
            <p className="text-slate-400 text-sm">No workflows connected</p>
          ) : (
            form.config.workflows.map((workflowRef, index) => (
              <div
                key={workflowRef.workflowId}
                className="flex items-center justify-between p-4 bg-slate-800/30 border border-slate-700 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="text-slate-100 font-medium">{workflowRef.workflowName}</span>
                  {index === 0 && (
                    <span className="px-2 py-0.5 text-xs rounded-full bg-purple-500/20 text-purple-400">
                      Primary
                    </span>
                  )}
                </div>
                <Link
                  href={`/workflows/${workflowRef.workflowId}`}
                  className="text-sm text-purple-400 hover:text-purple-300"
                >
                  View Workflow
                </Link>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Form Settings */}
      <div className="glass-card">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">Form Settings</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Submit Button Text</label>
            <input
              type="text"
              value={form.config.settings?.submitButtonText || 'Submit'}
              onChange={(e) =>
                onUpdate({
                  config: {
                    ...form.config,
                    settings: { ...form.config.settings, submitButtonText: e.target.value },
                  },
                })
              }
              className="w-full px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">Success Message</label>
            <input
              type="text"
              value={form.config.settings?.successMessage || 'Submitted successfully'}
              onChange={(e) =>
                onUpdate({
                  config: {
                    ...form.config,
                    settings: { ...form.config.settings, successMessage: e.target.value },
                  },
                })
              }
              className="w-full px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            />
          </div>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="glass-card border-red-500/30">
        <h2 className="text-lg font-semibold text-red-400 mb-4">Danger Zone</h2>
        {showDeleteConfirm ? (
          <div className="flex items-center gap-3">
            <p className="text-slate-300 text-sm">Are you sure you want to delete this form?</p>
            <button
              onClick={onDelete}
              disabled={isDeleting}
              className="px-4 py-2 text-sm font-medium text-white bg-red-500 rounded-lg hover:bg-red-600 transition-colors disabled:opacity-50"
            >
              {isDeleting ? 'Deleting...' : 'Yes, Delete'}
            </button>
            <button
              onClick={() => setShowDeleteConfirm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-100"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="px-4 py-2 text-sm font-medium text-red-400 border border-red-500/50 rounded-lg hover:bg-red-500/10 transition-colors"
          >
            Delete Form
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Fields Tab - Visual Form Builder
// ============================================================================

function FieldsTab({
  form,
  workflows,
  availableFields,
  onUpdate,
  isLoadingWorkflows,
  isLoadingFields,
  fieldsError,
  onRetryFields,
}: {
  form: Form;
  workflows: Workflow[];
  availableFields: AvailableField[];
  onUpdate: (updates: Partial<Form>) => void;
  isLoadingWorkflows: boolean;
  isLoadingFields: boolean;
  fieldsError: Error | null;
  onRetryFields: () => void;
}) {
  // Filter workflows to only those connected to this form
  const connectedWorkflows = useMemo(() => {
    const connectedIds = form.config.workflows.map((w) => w.workflowId);
    return workflows.filter((w) => connectedIds.includes(w.id));
  }, [form.config.workflows, workflows]);

  // Check for missing workflows (workflow was deleted but still referenced)
  const missingWorkflows = useMemo(() => {
    const connectedIds = form.config.workflows.map((w) => w.workflowId);
    const foundIds = new Set(connectedWorkflows.map((w) => w.id));
    return form.config.workflows.filter((w) => !foundIds.has(w.workflowId));
  }, [form.config.workflows, connectedWorkflows]);

  // Handle form config updates from FormBuilder
  const handleFormBuilderUpdate = (config: FormConfig) => {
    onUpdate({ config });
  };

  if (isLoadingWorkflows || isLoadingFields) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Warning for missing workflows */}
      {missingWorkflows.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <h4 className="text-amber-400 font-medium">Missing Workflows</h4>
              <p className="text-amber-300/80 text-sm mt-1">
                The following connected workflows no longer exist or have been deleted:
              </p>
              <ul className="mt-2 text-sm text-amber-300/80">
                {missingWorkflows.map((w) => (
                  <li key={w.workflowId} className="flex items-center gap-2">
                    <span className="text-amber-500">-</span>
                    {w.workflowName} (ID: {w.workflowId.substring(0, 8)}...)
                  </li>
                ))}
              </ul>
              <p className="text-amber-300/60 text-xs mt-2">
                Field bindings to these workflows will not work. Remove them from the Overview tab.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Error fetching available fields */}
      {fieldsError && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-red-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1">
              <h4 className="text-red-400 font-medium">Failed to Load Available Fields</h4>
              <p className="text-red-300/80 text-sm mt-1">
                {fieldsError.message || 'Could not fetch available fields from connected workflows.'}
              </p>
              <p className="text-red-300/60 text-xs mt-1">
                You can still edit the form, but field bindings may be incomplete.
              </p>
              <button
                onClick={onRetryFields}
                className="mt-3 px-3 py-1.5 text-sm text-red-400 border border-red-500/50 rounded-lg hover:bg-red-500/10 transition-colors"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Form Builder */}
      <FormBuilder
        form={form}
        workflows={connectedWorkflows}
        availableFields={availableFields}
        onUpdate={handleFormBuilderUpdate}
      />
    </div>
  );
}

// ============================================================================
// Preview Tab - Live Form Preview with Visibility Rules
// ============================================================================

type DeviceType = 'desktop' | 'tablet' | 'mobile';

const deviceWidths: Record<DeviceType, string> = {
  desktop: '100%',
  tablet: '768px',
  mobile: '375px',
};

function PreviewTab({ form }: { form: Form }) {
  const [previewValues, setPreviewValues] = useState<Record<string, string>>({});
  const [selectedDevice, setSelectedDevice] = useState<DeviceType>('desktop');
  const isInitialMount = useRef(true);

  // Initialize theme from localStorage or form config
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>(() => {
    // Check localStorage first (only runs on client)
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('formPreviewTheme') as 'light' | 'dark' | null;
      if (savedTheme) {
        return savedTheme;
      }
    }
    // Fall back to form config default
    return form.config.settings?.theme || 'dark';
  });

  // Save theme to localStorage when it changes (skip initial mount)
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    localStorage.setItem('formPreviewTheme', previewTheme);
  }, [previewTheme]);

  // Handle field changes in preview
  const handleFieldChange = (name: string, value: string) => {
    setPreviewValues((prev) => ({ ...prev, [name]: value }));
  };

  // Clear preview form
  const handleClearPreview = () => {
    setPreviewValues({});
  };

  // Get fields that have visibility rules
  const fieldsWithVisibility = useMemo(() => {
    return form.config.sections
      .flatMap((s) => s.fields || [])
      .filter((f) => f.visibilityRules?.conditions && f.visibilityRules.conditions.length > 0);
  }, [form.config.sections]);

  return (
    <div className="space-y-6">
      {/* Preview Controls */}
      <div className="glass-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-semibold text-slate-100">Live Preview</h2>
            <div className="flex items-center gap-2 ml-4">
              {/* Device Selector */}
              <div className="flex items-center bg-slate-800/50 rounded-lg p-1">
                <button
                  onClick={() => setSelectedDevice('desktop')}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    selectedDevice === 'desktop'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'text-slate-400 hover:text-slate-300'
                  }`}
                  title="Desktop"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </button>
                <button
                  onClick={() => setSelectedDevice('tablet')}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    selectedDevice === 'tablet'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'text-slate-400 hover:text-slate-300'
                  }`}
                  title="Tablet"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                </button>
                <button
                  onClick={() => setSelectedDevice('mobile')}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    selectedDevice === 'mobile'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'text-slate-400 hover:text-slate-300'
                  }`}
                  title="Mobile"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                </button>
              </div>

              {/* Theme Toggle */}
              <div className="flex items-center bg-slate-800/50 rounded-lg p-1 ml-2">
                <button
                  onClick={() => setPreviewTheme('light')}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    previewTheme === 'light'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'text-slate-400 hover:text-slate-300'
                  }`}
                >
                  Light
                </button>
                <button
                  onClick={() => setPreviewTheme('dark')}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                    previewTheme === 'dark'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'text-slate-400 hover:text-slate-300'
                  }`}
                >
                  Dark
                </button>
              </div>
            </div>
          </div>

          <button
            onClick={handleClearPreview}
            className="text-sm text-slate-400 hover:text-slate-300 transition-colors"
          >
            Clear Form
          </button>
        </div>

        {/* Visibility Rules Info */}
        {fieldsWithVisibility.length > 0 && (
          <div className="mt-4 p-3 bg-purple-500/10 border border-purple-500/30 rounded-lg">
            <p className="text-sm text-purple-400">
              <span className="font-medium">{fieldsWithVisibility.length}</span> field(s) have visibility
              rules. Fill in the form to see conditional fields appear/disappear.
            </p>
          </div>
        )}
      </div>

      {/* Preview Container */}
      <div
        className="flex justify-center"
        style={{
          minHeight: '600px',
        }}
      >
        <div
          className={`transition-all duration-300 ${
            selectedDevice !== 'desktop' ? 'border-4 border-slate-700 rounded-xl shadow-2xl' : ''
          }`}
          style={{
            width: deviceWidths[selectedDevice],
            maxWidth: '100%',
          }}
        >
          {/* Device Frame Header for Mobile/Tablet */}
          {selectedDevice !== 'desktop' && (
            <div className="h-6 bg-slate-800 rounded-t-lg flex items-center justify-center">
              <div className="w-16 h-1 bg-slate-600 rounded-full" />
            </div>
          )}

          {/* Form Preview */}
          <div
            className={`${
              previewTheme === 'light' ? 'bg-gray-50' : 'bg-slate-900'
            } ${selectedDevice !== 'desktop' ? 'rounded-b-lg' : 'rounded-lg'} overflow-hidden`}
          >
            <div className="p-6">
              {/* Form Header */}
              <div className="text-center mb-6">
                <h1
                  className={`text-2xl font-bold ${
                    previewTheme === 'light' ? 'text-gray-900' : 'text-slate-100'
                  }`}
                >
                  {form.name}
                </h1>
                {form.description && (
                  <p
                    className={`mt-2 ${
                      previewTheme === 'light' ? 'text-gray-600' : 'text-slate-400'
                    }`}
                  >
                    {form.description}
                  </p>
                )}
              </div>

              {/* Form Renderer */}
              <PublicFormRenderer
                sections={form.config.sections}
                values={previewValues}
                onChange={handleFieldChange}
                errors={{}}
                disabled={false}
                theme={previewTheme}
              />

              {/* Submit Button Preview */}
              <div className="mt-8">
                <button
                  type="button"
                  className="w-full px-8 py-3 rounded-lg font-medium bg-purple-600 hover:bg-purple-500 text-white transition-colors"
                >
                  {form.config.settings?.submitButtonText || 'Submit'}
                </button>
              </div>

              {/* Footer */}
              <p
                className={`text-center text-xs mt-6 ${
                  previewTheme === 'light' ? 'text-gray-400' : 'text-slate-500'
                }`}
              >
                Powered by Salis Platform
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Instructions */}
      <div className="glass-card bg-slate-800/30">
        <h3 className="text-sm font-medium text-slate-300 mb-2">Preview Tips</h3>
        <ul className="text-sm text-slate-400 space-y-1">
          <li>
            Fill in form fields to test visibility rules in action
          </li>
          <li>
            Use the device selector to preview responsive behavior
          </li>
          <li>
            Toggle between light and dark themes to match your form settings
          </li>
          <li>
            This is a preview only - form submissions will not be processed
          </li>
        </ul>
      </div>
    </div>
  );
}
