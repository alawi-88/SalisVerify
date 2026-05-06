'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, Workflow } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import Link from 'next/link';
import { useState } from 'react';

interface WorkflowCardProps {
  workflow: Workflow;
  onActivate: () => void;
  onArchive: () => void;
  onDelete: () => void;
  isActivating: boolean;
  isArchiving: boolean;
}

function WorkflowCard({
  workflow,
  onActivate,
  onArchive,
  onDelete,
  isActivating,
  isArchiving,
}: WorkflowCardProps) {
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-500/20 text-green-400 border border-green-500/30';
      case 'draft':
        return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      case 'archived':
        return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
      default:
        return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  };

  return (
    <div className="glass-card p-6 hover:border-purple-500/30 transition-all duration-300 group">
      <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href={`/workflows/${workflow.id}`}
              className="font-semibold text-lg text-slate-100 hover:text-purple-400 transition-colors"
            >
              {workflow.name}
            </Link>
            <span className={`px-2 py-0.5 text-xs font-medium rounded ${getStatusBadge(workflow.status)}`}>
              {workflow.status}
            </span>
            {workflow.isDefault && (
              <span className="px-2 py-0.5 text-xs font-medium bg-purple-500/20 text-purple-400 rounded border border-purple-500/30">
                Default
              </span>
            )}
          </div>
          {workflow.description && (
            <p className="text-sm text-slate-400 mt-2 line-clamp-2">{workflow.description}</p>
          )}
          <div className="flex items-center gap-2 sm:gap-4 text-sm text-slate-500 mt-2 sm:mt-3 flex-wrap">
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6z" />
              </svg>
              {workflow.definition.steps.length} steps
            </span>
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {formatDate(workflow.createdAt)}
            </span>
            {workflow.endpointSlug && (
              <span className="font-mono text-xs text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded">
                /{workflow.endpointSlug}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {workflow.status === 'draft' && (
            <button
              onClick={onActivate}
              className="btn-primary text-sm"
              disabled={isActivating}
            >
              {isActivating ? 'Activating...' : 'Activate'}
            </button>
          )}
          {workflow.status === 'active' && !workflow.isDefault && (
            <button
              onClick={onArchive}
              className="btn-secondary text-sm"
              disabled={isArchiving}
            >
              {isArchiving ? 'Archiving...' : 'Archive'}
            </button>
          )}
          {workflow.status === 'archived' && (
            <button
              onClick={onActivate}
              className="btn-primary text-sm"
              disabled={isActivating}
            >
              {isActivating ? 'Reactivating...' : 'Reactivate'}
            </button>
          )}
          <Link
            href={`/workflows/${workflow.id}`}
            className="btn-secondary text-sm"
          >
            Edit
          </Link>
          <button
            onClick={onDelete}
            className="p-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
            disabled={workflow.isDefault || workflow.status === 'active'}
            title={
              workflow.isDefault
                ? 'Cannot delete default workflow'
                : workflow.status === 'active'
                ? 'Archive workflow before deleting'
                : 'Delete workflow'
            }
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Steps visualization */}
      {workflow.definition.steps.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-700/50">
          <div className="flex items-center gap-2 flex-wrap">
            {workflow.definition.steps.map((step: any, index: number) => (
              <div key={step.id} className="flex items-center">
                <div className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-slate-700/50 text-slate-300 rounded-lg border border-slate-600/50 group-hover:border-slate-500/50 transition-colors">
                  <span className="w-5 h-5 rounded-full bg-slate-600 text-slate-300 flex items-center justify-center text-[10px] font-semibold">
                    {index + 1}
                  </span>
                  <span>{step.name || `Step ${index + 1}`}</span>
                  {step.rules && step.rules.length > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] bg-purple-500/20 text-purple-400 rounded">
                      {step.rules.length} rule{step.rules.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                {index < workflow.definition.steps.length - 1 && (
                  <div className="flex items-center mx-2">
                    <div className="w-4 h-0.5 bg-slate-600"></div>
                    <span className="text-[10px] font-medium text-slate-500 mx-1">
                      {step.connector || 'AND'}
                    </span>
                    <div className="w-4 h-0.5 bg-slate-600"></div>
                  </div>
                )}
              </div>
            ))}
            <div className="flex items-center ml-1">
              <svg className="w-4 h-4 text-slate-500 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
              </svg>
              <span className={`px-2 py-0.5 text-xs font-medium rounded ${
                workflow.definition.settings?.defaultDecision === 'approved'
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : workflow.definition.settings?.defaultDecision === 'denied'
                  ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              }`}>
                {(workflow.definition.settings?.defaultDecision || 'review').toUpperCase()}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorkflowsPage() {
  const queryClient = useQueryClient();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'draft' | 'archived'>('all');

  const { data: workflows, isLoading } = useQuery({
    queryKey: ['workflows'],
    queryFn: () => api.workflows.list(),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.workflows.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      setDeleteId(null);
      setDeleteError(null);
    },
    onError: (error: Error) => {
      console.error('Delete failed:', error);
      setDeleteError(error.message || 'Failed to delete workflow');
    },
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => api.workflows.activate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.workflows.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
  });

  if (isLoading) {
    return (
      <div className="animate-fade-in">
        <div className="h-8 bg-slate-700 rounded w-48 mb-4 animate-pulse"></div>
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="glass-card p-6 h-32 animate-pulse bg-slate-800/50"></div>
          ))}
        </div>
      </div>
    );
  }

  const activeWorkflows = workflows?.filter((w) => w.status === 'active') || [];
  const draftWorkflows = workflows?.filter((w) => w.status === 'draft') || [];
  const archivedWorkflows = workflows?.filter((w) => w.status === 'archived') || [];

  const filteredWorkflows = filter === 'all'
    ? workflows
    : workflows?.filter(w => w.status === filter) || [];

  const statusCounts = {
    all: workflows?.length || 0,
    active: activeWorkflows.length,
    draft: draftWorkflows.length,
    archived: archivedWorkflows.length,
  };

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-100">Workflows</h1>
          <p className="text-slate-400 mt-1">
            Define verification steps and decision rules for different use cases
          </p>
        </div>
        <Link href="/workflows/new" className="btn-primary flex items-center gap-2">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Create Workflow
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-2">
        {(['all', 'active', 'draft', 'archived'] as const).map((status) => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
              filter === status
                ? 'bg-purple-500/20 text-purple-400 border border-purple-500/50'
                : 'bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:border-slate-600/50 hover:text-slate-200'
            }`}
          >
            {status === 'all' ? 'All' : status.charAt(0).toUpperCase() + status.slice(1)}
            <span className={`ml-2 px-1.5 py-0.5 text-xs rounded ${
              filter === status ? 'bg-purple-500/30' : 'bg-slate-700/50'
            }`}>
              {statusCounts[status]}
            </span>
          </button>
        ))}
      </div>

      {/* Workflows List */}
      {workflows?.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-slate-100 mb-2">No workflows yet</h3>
          <p className="text-slate-400 mb-6 max-w-md mx-auto">
            Create your first workflow to define verification steps and decision rules for your use cases.
          </p>
          <Link href="/workflows/new" className="btn-primary inline-flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Create your first workflow
          </Link>
        </div>
      ) : filteredWorkflows?.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <p className="text-slate-400">No {filter} workflows found</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredWorkflows?.map((workflow) => (
            <WorkflowCard
              key={workflow.id}
              workflow={workflow}
              onActivate={() => activateMutation.mutate(workflow.id)}
              onArchive={() => archiveMutation.mutate(workflow.id)}
              onDelete={() => setDeleteId(workflow.id)}
              isActivating={activateMutation.isPending}
              isArchiving={archiveMutation.isPending}
            />
          ))}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="glass-card max-w-md w-full mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center">
                <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-100">Delete Workflow</h3>
                <p className="text-sm text-slate-400">This action cannot be undone</p>
              </div>
            </div>
            <p className="text-slate-300 mb-6">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-white">
                {workflows?.find((w) => w.id === deleteId)?.name}
              </span>
              ?
            </p>
            {deleteError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-4">
                <p className="text-sm text-red-400">{deleteError}</p>
              </div>
            )}
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setDeleteId(null);
                  setDeleteError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={() => deleteMutation.mutate(deleteId)}
                className="btn-danger"
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Workflow'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
