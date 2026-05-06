'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, CreateFormInput, Workflow } from '@/lib/api';
import { Spinner } from '@/components/ui';

/**
 * Create New Form Page
 *
 * This is the first step in the form builder flow:
 * 1. Enter form name and description
 * 2. Select workflows to bind to
 * 3. Create form and redirect to form builder
 */
export default function NewFormPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedWorkflows, setSelectedWorkflows] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Fetch workflows for selection
  const { data: workflows, isLoading: isLoadingWorkflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  // Filter to only active workflows
  const activeWorkflows = workflows?.filter(
    (w: Workflow) => w.status === 'active' || w.status === 'draft'
  ) || [];

  // Create form mutation
  const createForm = useMutation({
    mutationFn: (data: CreateFormInput) => api.forms.create(data),
    onSuccess: (form) => {
      // Redirect to form builder
      router.push(`/forms/${form.id}`);
    },
    onError: (err: Error) => {
      setError(err.message || 'Failed to create form');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Form name is required');
      return;
    }

    if (selectedWorkflows.length === 0) {
      setError('Select at least one workflow');
      return;
    }

    // Build initial config with selected workflows
    const workflowRefs = selectedWorkflows.map((id, index) => {
      const workflow = activeWorkflows.find((w: Workflow) => w.id === id);
      return {
        workflowId: id,
        workflowName: workflow?.name || 'Unknown',
        isPrimary: index === 0, // First selected is primary
      };
    });

    createForm.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      config: {
        version: 1,
        workflows: workflowRefs,
        sections: [
          {
            id: crypto.randomUUID(),
            title: 'Form Fields',
            description: 'Add fields and configure bindings',
            order: 0,
            collapsible: false,
            fields: [],
          },
        ],
        settings: {
          submitButtonText: 'Submit',
          successMessage: 'Your application has been submitted successfully.',
          showProgressBar: false,
          theme: 'light',
        },
      },
    });
  };

  const toggleWorkflow = (id: string) => {
    setSelectedWorkflows((prev) =>
      prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]
    );
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-400 mb-2">
            <Link href="/forms" className="hover:text-slate-300 transition-colors">
              Forms
            </Link>
            <span>/</span>
            <span className="text-slate-300">New Form</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-100">Create New Form</h1>
          <p className="text-slate-400 mt-1">
            Create a custom form with visual field builder
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Error Message */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        {/* Form Name */}
        <div className="glass-card">
          <h2 className="text-lg font-semibold text-slate-100 mb-4">Basic Information</h2>

          <div className="space-y-4">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-slate-300 mb-1">
                Form Name <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Business Verification Form"
                className="w-full px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500"
              />
            </div>

            <div>
              <label htmlFor="description" className="block text-sm font-medium text-slate-300 mb-1">
                Description
              </label>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the purpose of this form..."
                rows={3}
                className="w-full px-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500 resize-none"
              />
            </div>
          </div>
        </div>

        {/* Workflow Selection */}
        <div className="glass-card">
          <h2 className="text-lg font-semibold text-slate-100 mb-2">Connect Workflows</h2>
          <p className="text-sm text-slate-400 mb-4">
            Select which workflows this form should trigger when submitted. Form fields will be bound to workflow input fields.
          </p>

          {isLoadingWorkflows ? (
            <div className="flex items-center justify-center py-8">
              <Spinner size="md" />
            </div>
          ) : activeWorkflows.length === 0 ? (
            <div className="text-center py-8 text-slate-400">
              <p className="mb-2">No workflows available</p>
              <Link href="/workflows/new" className="text-purple-400 hover:text-purple-300">
                Create a workflow first
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {activeWorkflows.map((workflow: Workflow) => (
                <label
                  key={workflow.id}
                  className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                    selectedWorkflows.includes(workflow.id)
                      ? 'bg-purple-500/10 border-purple-500/50'
                      : 'bg-slate-800/30 border-slate-700 hover:border-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedWorkflows.includes(workflow.id)}
                    onChange={() => toggleWorkflow(workflow.id)}
                    className="mt-1 w-4 h-4 rounded border-slate-600 text-purple-500 focus:ring-purple-500/50 bg-slate-800"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-100 font-medium">{workflow.name}</span>
                      {selectedWorkflows.indexOf(workflow.id) === 0 && selectedWorkflows.length > 1 && (
                        <span className="px-2 py-0.5 text-xs rounded-full bg-purple-500/20 text-purple-400">
                          Primary
                        </span>
                      )}
                      <span className={`px-2 py-0.5 text-xs rounded-full ${
                        workflow.status === 'active'
                          ? 'bg-green-500/20 text-green-400'
                          : 'bg-amber-500/20 text-amber-400'
                      }`}>
                        {workflow.status}
                      </span>
                    </div>
                    {workflow.description && (
                      <p className="text-sm text-slate-400 mt-1 truncate">
                        {workflow.description}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-1">
                      {workflow.definition?.steps?.length || 0} step{(workflow.definition?.steps?.length || 0) !== 1 ? 's' : ''}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          )}

          {selectedWorkflows.length > 1 && (
            <p className="text-xs text-slate-500 mt-3">
              The first selected workflow will be the primary workflow.
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/forms"
            className="px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-slate-100 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={createForm.isPending || !name.trim() || selectedWorkflows.length === 0}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {createForm.isPending ? (
              <>
                <Spinner size="sm" className="mr-2" />
                Creating...
              </>
            ) : (
              'Create Form'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
