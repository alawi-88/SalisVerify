'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api, FormFlow, FormFlowSection, UpdateFormFlowInput } from '@/lib/api';
import { Spinner, StatusBadge, useToast } from '@/components/ui';
import { FormFlowBuilder } from '@/components/form-flow-builder/FormFlowBuilder';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

/**
 * Form Flow Editor Page
 *
 * Main editor for designing form flows with sections, fields, and branching.
 */
export default function FormFlowEditorPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const formFlowId = params.id as string;
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [showWebhookNudge, setShowWebhookNudge] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Fetch form flow
  const {
    data: formFlow,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['form-flow', formFlowId],
    queryFn: () => api.formFlows.get(formFlowId),
  });

  // Fetch workflows for binding
  const { data: workflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  // Update mutation
  const updateFormFlow = useMutation({
    mutationFn: (data: UpdateFormFlowInput) => api.formFlows.update(formFlowId, data),
    onSuccess: (updated) => {
      queryClient.setQueryData(['form-flow', formFlowId], updated);
      setHasUnsavedChanges(false);
      addToast({
        type: 'success',
        message: 'Form flow saved successfully',
      });
    },
    onError: (error: Error) => {
      addToast({
        type: 'error',
        message: `Failed to save: ${error.message}`,
      });
    },
  });

  // Publish mutation
  const publishFormFlow = useMutation({
    mutationFn: () => api.formFlows.publish(formFlowId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['form-flow', formFlowId], updated);
      addToast({
        type: 'success',
        message: 'Form flow published successfully',
      });
      setShowWebhookNudge(true);
    },
    onError: (error: Error) => {
      addToast({
        type: 'error',
        message: `Failed to publish: ${error.message}`,
      });
    },
  });

  // Unpublish mutation
  const unpublishFormFlow = useMutation({
    mutationFn: () => api.formFlows.unpublish(formFlowId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['form-flow', formFlowId], updated);
      addToast({
        type: 'success',
        message: 'Form flow unpublished',
      });
    },
    onError: (error: Error) => {
      addToast({
        type: 'error',
        message: `Failed to unpublish: ${error.message}`,
      });
    },
  });

  // Delete mutation
  const deleteFormFlow = useMutation({
    mutationFn: () => api.formFlows.delete(formFlowId),
    onSuccess: () => {
      addToast({
        type: 'success',
        message: 'Form flow deleted',
      });
      router.push('/forms');
    },
    onError: (error: Error) => {
      addToast({
        type: 'error',
        message: `Failed to delete: ${error.message}`,
      });
    },
  });

  // Handle form flow update
  const handleUpdate = useCallback((updates: Partial<UpdateFormFlowInput>) => {
    if (!formFlow) return;

    // Optimistically update local state
    queryClient.setQueryData(['form-flow', formFlowId], {
      ...formFlow,
      ...updates,
    });
    setHasUnsavedChanges(true);
  }, [formFlow, formFlowId, queryClient]);

  // Handle save
  const handleSave = useCallback(() => {
    if (!formFlow) return;
    updateFormFlow.mutate({
      name: formFlow.name,
      slug: formFlow.slug,
      description: formFlow.description,
      sections: formFlow.sections,
      pipelines: formFlow.pipelines,
      decisionRules: formFlow.decisionRules,
      settings: formFlow.settings,
    });
  }, [formFlow, updateFormFlow]);

  // Handle publish/unpublish toggle
  const handlePublishToggle = () => {
    if (formFlow?.isPublished) {
      unpublishFormFlow.mutate();
    } else {
      // Save first, then publish
      if (hasUnsavedChanges) {
        handleSave();
      }
      publishFormFlow.mutate();
    }
  };

  // Handle delete
  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !formFlow) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
          <p className="text-red-400">
            {error ? `Failed to load form flow: ${(error as Error).message}` : 'Form flow not found'}
          </p>
          <Link href="/forms" className="text-purple-400 hover:text-purple-300 text-sm mt-2 inline-block">
            Back to Forms
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <Link
            href="/forms"
            className="text-slate-400 hover:text-slate-300 transition-colors flex-shrink-0"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-100 truncate">{formFlow.name}</h1>
              <StatusBadge status={formFlow.isPublished ? 'success' : 'warning'}>
                {formFlow.isPublished ? 'Published' : 'Draft'}
              </StatusBadge>
              {hasUnsavedChanges && (
                <span className="text-amber-400 text-xs">Unsaved changes</span>
              )}
            </div>
            <p className="text-slate-500 text-sm truncate">
              Public URL: <code className="text-purple-400">/f/{formFlow.slug}</code>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Embed Button */}
          <Link
            href={`/forms/flows/${formFlowId}/embed`}
            className="px-3 py-1.5 text-sm text-purple-400 hover:text-purple-300 border border-purple-500/30 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
            </svg>
            Embed
          </Link>

          {/* Preview Button */}
          {formFlow.isPublished && (
            <a
              href={`/f/${formFlow.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-sm text-slate-400 hover:text-slate-300 border border-slate-700 rounded-lg transition-colors"
            >
              Preview
            </a>
          )}

          {/* Delete Button */}
          <button
            onClick={handleDelete}
            disabled={deleteFormFlow.isPending}
            className="px-3 py-1.5 text-sm text-red-400 hover:text-red-300 border border-red-500/30 rounded-lg transition-colors disabled:opacity-50"
          >
            Delete
          </button>

          {/* Save Button */}
          <button
            onClick={handleSave}
            disabled={updateFormFlow.isPending || !hasUnsavedChanges}
            className="px-4 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 text-slate-100 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {updateFormFlow.isPending ? 'Saving...' : 'Save'}
          </button>

          {/* Publish/Unpublish Button */}
          <button
            onClick={handlePublishToggle}
            disabled={publishFormFlow.isPending || unpublishFormFlow.isPending}
            className={`px-4 py-1.5 text-sm rounded-lg transition-colors disabled:opacity-50 ${
              formFlow.isPublished
                ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30'
                : 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
            }`}
          >
            {publishFormFlow.isPending || unpublishFormFlow.isPending
              ? 'Processing...'
              : formFlow.isPublished
              ? 'Unpublish'
              : 'Publish'}
          </button>
        </div>
      </div>

      {/* Post-publish webhook nudge */}
      {showWebhookNudge && (
        <div className="flex items-center justify-between p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl">
          <div className="flex items-center gap-3">
            <svg className="w-5 h-5 text-purple-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            <p className="text-sm text-slate-300">
              Form flow published! Set up a webhook to receive real-time verification results.
            </p>
          </div>
          <div className="flex items-center gap-2 ml-4">
            <Link
              href="/webhooks?setup=true&events=verification.completed,verification.approved,verification.denied"
              className="px-3 py-1.5 text-xs font-medium text-purple-400 bg-purple-500/10 hover:bg-purple-500/20 rounded-lg transition-colors whitespace-nowrap"
            >
              Configure webhooks
            </Link>
            <button
              onClick={() => setShowWebhookNudge(false)}
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Form Flow Builder */}
      <FormFlowBuilder
        formFlow={formFlow}
        workflows={workflows || []}
        onUpdate={handleUpdate}
      />

      <ConfirmModal
        open={showDeleteConfirm}
        title="Delete Form Flow"
        message="Are you sure you want to delete this form flow? This action cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          deleteFormFlow.mutate();
          setShowDeleteConfirm(false);
        }}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}
