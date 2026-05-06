'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, Workflow, FormFlow } from '@/lib/api';
import { Spinner, EmptyState, StatusBadge } from '@/components/ui';

/**
 * Forms Management Page
 *
 * Shows two types of forms:
 * 1. Form Flows - multi-stage conditional verification flows with branching (replaces Custom Forms)
 * 2. Workflow Forms - workflows with an endpoint slug (legacy Salis Apply)
 */
export default function FormsPage() {
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'flows' | 'workflow'>('flows');

  // Fetch workflows (for workflow-based forms)
  const {
    data: workflows,
    isLoading: isLoadingWorkflows,
    error: workflowsError,
  } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  // Filter to only workflows with endpointSlug (these are "workflow forms")
  const workflowForms = workflows?.filter((w: Workflow) => w.endpointSlug) || [];

  // Fetch form flows (multi-stage conditional flows)
  const {
    data: formFlows,
    isLoading: isLoadingFormFlows,
    error: formFlowsError,
  } = useQuery({
    queryKey: ['form-flows'],
    queryFn: () => api.formFlows.list(),
  });

  // Copy URL to clipboard
  const copyUrl = (slug: string, type: 'flow' | 'workflow') => {
    const pathMap = {
      flow: `/f/${slug}`,
      workflow: `/apply/${slug}`,
    };
    const url = `${window.location.origin}${pathMap[type]}`;
    navigator.clipboard.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  // Get status badge for form
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'published':
      case 'active':
        return <StatusBadge status="success">Published</StatusBadge>;
      case 'draft':
        return <StatusBadge status="warning">Draft</StatusBadge>;
      case 'archived':
        return <StatusBadge status="neutral">Archived</StatusBadge>;
      default:
        return <StatusBadge status="neutral">{status}</StatusBadge>;
    }
  };

  const isLoading = isLoadingWorkflows || isLoadingFormFlows;
  const error = workflowsError || formFlowsError;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
        <p className="text-red-400">Failed to load forms: {(error as Error).message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Forms</h1>
          <p className="text-slate-400 mt-1">
            Create and manage public verification forms.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/forms/submissions"
            className="btn-secondary flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            View Submissions
          </Link>
          <Link href="/forms/flows/new" className="btn-primary">
            + Create Form Flow
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-700/50">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('flows')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'flows'
                ? 'text-purple-400 border-purple-500'
                : 'text-slate-400 border-transparent hover:text-slate-300'
            }`}
          >
            Form Flows
            {formFlows && formFlows.length > 0 && (
              <span className="ml-2 px-1.5 py-0.5 text-xs rounded-full bg-purple-500/30 text-purple-300">
                {formFlows.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('workflow')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'workflow'
                ? 'text-purple-400 border-purple-500'
                : 'text-slate-400 border-transparent hover:text-slate-300'
            }`}
          >
            Workflow Forms
            {workflowForms.length > 0 && (
              <span className="ml-2 px-1.5 py-0.5 text-xs rounded-full bg-slate-700 text-slate-300">
                {workflowForms.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Form Flows Tab */}
      {activeTab === 'flows' && (
        <>
          {(!formFlows || formFlows.length === 0) ? (
            <EmptyState
              icon={
                <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
                </svg>
              }
              title="No form flows yet"
              description="Create multi-stage verification flows with conditional branching and silent workflow chaining."
              action={
                <Link href="/forms/flows/new" className="btn-primary">
                  Create Form Flow
                </Link>
              }
            />
          ) : (
            <div className="glass-card overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-700/50">
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Flow Name
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Public URL
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Sections
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Status
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Updated
                    </th>
                    <th className="text-right text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/30">
                  {formFlows.map((flow: FormFlow) => (
                    <tr key={flow.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-slate-100 font-medium">{flow.name}</p>
                          {flow.description && (
                            <p className="text-slate-500 text-sm mt-0.5 truncate max-w-xs">
                              {flow.description}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <code className="bg-slate-800/50 px-2 py-1 rounded text-purple-400 text-sm">
                          /f/{flow.slug}
                        </code>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-400">
                        {flow.sections?.length || 0} section{(flow.sections?.length || 0) !== 1 ? 's' : ''}
                      </td>
                      <td className="px-6 py-4">
                        {getStatusBadge(flow.isPublished ? 'published' : 'draft')}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-400">
                        {flow.updatedAt
                          ? new Date(flow.updatedAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })
                          : '-'}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => copyUrl(flow.slug, 'flow')}
                            className={`text-sm transition-colors ${
                              copiedSlug === flow.slug
                                ? 'text-green-400'
                                : 'text-purple-400 hover:text-purple-300'
                            }`}
                            title="Copy public URL"
                          >
                            {copiedSlug === flow.slug ? 'Copied!' : 'Copy URL'}
                          </button>
                          <span className="text-slate-600">|</span>
                          {flow.isPublished ? (
                            <a
                              href={`/f/${flow.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                              title="Preview form flow"
                            >
                              Preview
                            </a>
                          ) : (
                            <span className="text-sm text-slate-500" title="Form flow must be published to preview">
                              Preview
                            </span>
                          )}
                          <span className="text-slate-600">|</span>
                          <Link
                            href={`/forms/flows/${flow.id}`}
                            className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                            title="Edit form flow"
                          >
                            Edit
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Help Section for Form Flows */}
          <div className="glass-card bg-slate-800/30 border-slate-700/30">
            <h3 className="text-lg font-semibold text-slate-100 mb-3">What are Form Flows?</h3>
            <p className="text-slate-400 text-sm mb-4">
              Form Flows are multi-stage verification flows with conditional branching. They allow you to:
            </p>
            <div className="grid md:grid-cols-3 gap-4 text-sm">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-xs font-medium">1</span>
                  <span className="font-medium text-slate-200">Minimal Input</span>
                </div>
                <p className="text-slate-400 ml-8">
                  Only ask for what's needed. Data flows automatically between workflows.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-xs font-medium">2</span>
                  <span className="font-medium text-slate-200">Silent Chaining</span>
                </div>
                <p className="text-slate-400 ml-8">
                  Workflows execute in the background, passing data automatically.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-xs font-medium">3</span>
                  <span className="font-medium text-slate-200">Conditional Branching</span>
                </div>
                <p className="text-slate-400 ml-8">
                  Different paths based on workflow results (verified, denied, review).
                </p>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Workflow Forms Tab */}
      {activeTab === 'workflow' && (
        <>
          {workflowForms.length === 0 ? (
            <EmptyState
              icon={
                <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              }
              title="No workflow forms yet"
              description="Create a workflow with an Endpoint Slug and publish it to create a public form."
              action={
                <Link href="/workflows/new" className="btn-primary">
                  Create Workflow
                </Link>
              }
            />
          ) : (
            <div className="glass-card overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-700/50">
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Workflow Name
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Public URL
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Status
                    </th>
                    <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Updated
                    </th>
                    <th className="text-right text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/30">
                  {workflowForms.map((workflow: Workflow) => (
                    <tr key={workflow.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-slate-100 font-medium">{workflow.name}</p>
                          {workflow.description && (
                            <p className="text-slate-500 text-sm mt-0.5 truncate max-w-xs">
                              {workflow.description}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <code className="bg-slate-800/50 px-2 py-1 rounded text-purple-400 text-sm">
                          /apply/{workflow.endpointSlug}
                        </code>
                      </td>
                      <td className="px-6 py-4">
                        {getStatusBadge(workflow.status)}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-400">
                        {workflow.updatedAt
                          ? new Date(workflow.updatedAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })
                          : '-'}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => copyUrl(workflow.endpointSlug!, 'workflow')}
                            className={`text-sm transition-colors ${
                              copiedSlug === workflow.endpointSlug
                                ? 'text-green-400'
                                : 'text-purple-400 hover:text-purple-300'
                            }`}
                            title="Copy public URL"
                          >
                            {copiedSlug === workflow.endpointSlug ? 'Copied!' : 'Copy URL'}
                          </button>
                          <span className="text-slate-600">|</span>
                          {workflow.status === 'active' ? (
                            <a
                              href={`/apply/${workflow.endpointSlug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                              title="Preview form"
                            >
                              Preview
                            </a>
                          ) : (
                            <span className="text-sm text-slate-500" title="Workflow must be published to preview">
                              Preview
                            </span>
                          )}
                          <span className="text-slate-600">|</span>
                          <Link
                            href={`/workflows/${workflow.id}`}
                            className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                            title="Edit workflow"
                          >
                            Edit
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Help Section for Workflow Forms */}
          <div className="glass-card bg-slate-800/30 border-slate-700/30">
            <h3 className="text-lg font-semibold text-slate-100 mb-3">How Workflow Forms Work</h3>
            <p className="text-slate-400 text-sm mb-4">
              Workflow Forms are auto-generated forms from workflows with an Endpoint Slug. For more flexibility, use Form Flows instead.
            </p>
            <div className="grid md:grid-cols-3 gap-4 text-sm">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-slate-600/50 text-slate-400 flex items-center justify-center text-xs font-medium">1</span>
                  <span className="font-medium text-slate-200">Create a Workflow</span>
                </div>
                <p className="text-slate-400 ml-8">
                  Configure verification steps with provider checks and rules.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-slate-600/50 text-slate-400 flex items-center justify-center text-xs font-medium">2</span>
                  <span className="font-medium text-slate-200">Set Endpoint Slug</span>
                </div>
                <p className="text-slate-400 ml-8">
                  Add an endpoint slug in the workflow settings to enable the public form.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-slate-600/50 text-slate-400 flex items-center justify-center text-xs font-medium">3</span>
                  <span className="font-medium text-slate-200">Publish & Share</span>
                </div>
                <p className="text-slate-400 ml-8">
                  Publish the workflow and share the public URL for form submissions.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
