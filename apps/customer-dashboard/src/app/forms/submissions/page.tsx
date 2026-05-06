'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, FormFlowSubmissionListItem, FormFlow } from '@/lib/api';
import { Spinner, EmptyState, StatusBadge } from '@/components/ui';

/**
 * Form Flow Submissions Dashboard
 *
 * Lists all form flow submissions with filtering and search capabilities.
 * Shows submission status, decision, and links to detailed views.
 */
export default function SubmissionsPage() {
  const [filterFormFlowId, setFilterFormFlowId] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  // Fetch all form flows for the filter dropdown
  const { data: formFlows } = useQuery({
    queryKey: ['form-flows'],
    queryFn: () => api.formFlows.list(),
  });

  // Fetch submissions
  const {
    data: submissionsData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['form-flow-submissions', filterFormFlowId, filterStatus],
    queryFn: () =>
      api.formFlows.listSubmissions({
        formFlowId: filterFormFlowId || undefined,
        status: filterStatus || undefined,
        limit: 100,
      }),
  });

  // Get status badge
  const getStatusBadge = (status: string, decision: string | null) => {
    if (decision === 'verified') {
      return <StatusBadge status="success">Verified</StatusBadge>;
    }
    if (decision === 'denied') {
      return <StatusBadge status="danger">Denied</StatusBadge>;
    }
    if (decision === 'review') {
      return <StatusBadge status="warning">Review</StatusBadge>;
    }

    // Fall back to status
    switch (status) {
      case 'completed':
        return <StatusBadge status="success">Completed</StatusBadge>;
      case 'failed':
        return <StatusBadge status="danger">Failed</StatusBadge>;
      case 'pending_review':
        return <StatusBadge status="warning">Pending Review</StatusBadge>;
      case 'in_progress':
        return <StatusBadge status="info">In Progress</StatusBadge>;
      default:
        return <StatusBadge status="neutral">{status}</StatusBadge>;
    }
  };

  // Format date
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Get sections progress
  const getSectionsProgress = (submission: FormFlowSubmissionListItem) => {
    const states = submission.sectionStates || {};
    const total = Object.keys(states).length;
    const completed = Object.values(states).filter(
      (s) => s.status === 'completed'
    ).length;
    return { completed, total };
  };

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
        <p className="text-red-400">
          Failed to load submissions: {(error as Error).message}
        </p>
      </div>
    );
  }

  const submissions = submissionsData?.submissions || [];
  const total = submissionsData?.total || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-400 mb-1">
            <Link href="/forms" className="hover:text-purple-400 transition-colors">
              Forms
            </Link>
            <span>/</span>
            <span>Submissions</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-100">Submissions</h1>
          <p className="text-slate-400 mt-1">
            View and manage form flow submissions.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card p-4">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Form Flow
            </label>
            <select
              value={filterFormFlowId}
              onChange={(e) => setFilterFormFlowId(e.target.value)}
              className="w-full bg-slate-800/50 border border-slate-700/50 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50"
            >
              <option value="">All Form Flows</option>
              {formFlows?.map((flow: FormFlow) => (
                <option key={flow.id} value={flow.id}>
                  {flow.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Status
            </label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full bg-slate-800/50 border border-slate-700/50 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50"
            >
              <option value="">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="pending_review">Pending Review</option>
              <option value="in_progress">In Progress</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={() => {
                setFilterFormFlowId('');
                setFilterStatus('');
              }}
              className="px-4 py-2 text-sm text-slate-400 hover:text-slate-200 transition-colors"
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Results count */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">
          Showing {submissions.length} of {total} submissions
        </p>
      </div>

      {/* Submissions Table */}
      {submissions.length === 0 ? (
        <EmptyState
          icon={
            <svg
              className="w-12 h-12"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          }
          title="No submissions yet"
          description={
            filterFormFlowId || filterStatus
              ? 'No submissions match your filters. Try adjusting the filters.'
              : 'When users submit your published forms, their submissions will appear here.'
          }
          action={
            filterFormFlowId || filterStatus ? (
              <button
                onClick={() => {
                  setFilterFormFlowId('');
                  setFilterStatus('');
                }}
                className="btn-secondary"
              >
                Clear Filters
              </button>
            ) : (
              <Link href="/forms" className="btn-primary">
                View Forms
              </Link>
            )
          }
        />
      ) : (
        <div className="glass-card overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                  Submission ID
                </th>
                <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                  Form Flow
                </th>
                <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                  Status
                </th>
                <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                  Progress
                </th>
                <th className="text-left text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                  Submitted
                </th>
                <th className="text-right text-xs font-semibold text-slate-400 uppercase tracking-wider px-6 py-4">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/30">
              {submissions.map((submission: FormFlowSubmissionListItem) => {
                const progress = getSectionsProgress(submission);
                return (
                  <tr
                    key={submission.id}
                    className="hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <code className="text-sm text-purple-400 bg-slate-800/50 px-2 py-0.5 rounded">
                        {submission.id.substring(0, 8)}...
                      </code>
                    </td>
                    <td className="px-6 py-4">
                      <div>
                        <p className="text-slate-100 font-medium">
                          {submission.formFlowName}
                        </p>
                        <code className="text-xs text-slate-500">
                          /f/{submission.formFlowSlug}
                        </code>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {getStatusBadge(submission.status, submission.decision)}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-1.5 bg-slate-700/50 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-purple-500 rounded-full transition-all"
                            style={{
                              width:
                                progress.total > 0
                                  ? `${(progress.completed / progress.total) * 100}%`
                                  : '0%',
                            }}
                          />
                        </div>
                        <span className="text-xs text-slate-400">
                          {progress.completed}/{progress.total}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-400">
                      {formatDate(submission.createdAt)}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/forms/submissions/${submission.id}`}
                          className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                        >
                          View Details
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
