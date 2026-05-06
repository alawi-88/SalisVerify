'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api, FormFlowSubmissionListItem } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';
import { useState, useMemo } from 'react';
import Link from 'next/link';

// Unified type for both workflow verifications and form flow submissions
interface UnifiedVerification {
  id: string;
  externalId?: string;
  status: string;
  finalDecision?: string;
  riskScore?: number;
  createdAt: string;
  source: 'workflow' | 'form_flow';
  sourceName?: string; // workflow name or form flow name
  detailUrl: string;
}

// Map form flow status to verification status
function mapFormFlowStatus(status: string): string {
  switch (status) {
    case 'completed': return 'completed';
    case 'in_progress': return 'in_progress';
    case 'failed': return 'failed';
    case 'pending_review': return 'review_required';
    default: return status;
  }
}

// Map form flow decision to verification decision
function mapFormFlowDecision(decision: string | null): string | undefined {
  if (!decision) return undefined;
  switch (decision) {
    case 'verified': return 'approved';
    case 'denied': return 'denied';
    case 'review': return 'review';
    default: return decision;
  }
}

// Normalize a form flow submission into the unified format
function normalizeFormFlowSubmission(sub: FormFlowSubmissionListItem): UnifiedVerification {
  // Try to extract risk score from pipeline audit if available
  const audit = sub.collectedData?.['_pipelineAudit'] as Record<string, unknown> | undefined;
  let riskScore: number | undefined;
  if (audit && typeof audit === 'object') {
    const auditAny = audit as Record<string, unknown>;
    if (typeof auditAny.riskScore === 'number') {
      riskScore = auditAny.riskScore;
    }
  }

  return {
    id: sub.id,
    status: mapFormFlowStatus(sub.status),
    finalDecision: mapFormFlowDecision(sub.decision),
    riskScore,
    createdAt: sub.createdAt,
    source: 'form_flow',
    sourceName: sub.formFlowName || sub.formFlowSlug,
    detailUrl: `/forms/submissions/${sub.id}`,
  };
}

export default function VerificationsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<string>('');
  const pageSize = 20;

  // Fetch workflow verifications
  const { data: workflowData, isLoading: workflowLoading } = useQuery({
    queryKey: ['verifications-workflow', statusFilter],
    queryFn: () => api.verifications.list({ page: 1, limit: 200, status: statusFilter || undefined }),
  });

  // Fetch form flow submissions
  const { data: formFlowData, isLoading: formFlowLoading } = useQuery({
    queryKey: ['verifications-formflow', statusFilter],
    queryFn: () => {
      // Map status filter to form flow status format
      let ffStatus: string | undefined;
      if (statusFilter === 'completed') ffStatus = 'completed';
      else if (statusFilter === 'in_progress') ffStatus = 'in_progress';
      else if (statusFilter === 'failed') ffStatus = 'failed';
      else if (statusFilter === 'review_required') ffStatus = 'pending_review';
      return api.formFlows.listSubmissions({ status: ffStatus, limit: 200 });
    },
  });

  const isLoading = workflowLoading || formFlowLoading;

  // Merge and sort both sources
  const { items, total } = useMemo(() => {
    const workflowItems: UnifiedVerification[] = (workflowData?.items || []).map((v) => ({
      id: v.id,
      externalId: v.externalId,
      status: v.status,
      finalDecision: v.finalDecision,
      riskScore: v.riskScore,
      createdAt: v.createdAt,
      source: 'workflow' as const,
      sourceName: undefined,
      detailUrl: `/verifications/${v.id}`,
    }));

    const formFlowItems: UnifiedVerification[] = (formFlowData?.submissions || []).map(normalizeFormFlowSubmission);

    let merged: UnifiedVerification[];
    if (sourceFilter === 'workflow') {
      merged = workflowItems;
    } else if (sourceFilter === 'form_flow') {
      merged = formFlowItems;
    } else {
      merged = [...workflowItems, ...formFlowItems];
    }

    // Sort by createdAt descending
    merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return { items: merged, total: merged.length };
  }, [workflowData, formFlowData, sourceFilter]);

  // Client-side pagination
  const paginatedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page]);

  const totalPages = Math.ceil(total / pageSize);

  // Stats from all merged items
  const stats = useMemo(() => ({
    total,
    approved: items.filter(v => v.finalDecision === 'approved').length,
    denied: items.filter(v => v.finalDecision === 'denied').length,
    review: items.filter(v => v.status === 'review_required' || v.finalDecision === 'review').length,
  }), [items, total]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-500/20 text-green-400 border border-green-500/30';
      case 'failed':
        return 'bg-red-500/20 text-red-400 border border-red-500/30';
      case 'in_progress':
        return 'bg-blue-500/20 text-blue-400 border border-blue-500/30';
      case 'review_required':
        return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      default:
        return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        );
      case 'failed':
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        );
      case 'in_progress':
        return (
          <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        );
      case 'review_required':
        return (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
          </svg>
        );
      default:
        return null;
    }
  };

  const getDecisionBadge = (decision: string | undefined) => {
    switch (decision) {
      case 'approved':
        return 'bg-green-500/20 text-green-400 border border-green-500/30';
      case 'denied':
        return 'bg-red-500/20 text-red-400 border border-red-500/30';
      case 'review':
        return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      default:
        return '';
    }
  };

  const getRiskScoreColor = (score: number) => {
    if (score <= 30) return 'text-green-400';
    if (score <= 60) return 'text-amber-400';
    return 'text-red-400';
  };

  const getRiskScoreBg = (score: number) => {
    if (score <= 30) return 'bg-green-500/20';
    if (score <= 60) return 'bg-amber-500/20';
    return 'bg-red-500/20';
  };

  const getSourceBadge = (source: 'workflow' | 'form_flow') => {
    if (source === 'workflow') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          API
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        Form Flow
      </span>
    );
  };

  if (isLoading) {
    return (
      <div className="animate-fade-in">
        <div className="h-8 bg-slate-700 rounded w-48 mb-4 animate-pulse"></div>
        <div className="glass-card p-6 animate-pulse">
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 bg-slate-700/50 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-100">Verifications</h1>
          <p className="text-slate-400 mt-1">
            View verification history from workflows and form flows
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3">
          <select
            className="select w-full sm:w-40"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All sources</option>
            <option value="workflow">API Workflows</option>
            <option value="form_flow">Form Flows</option>
          </select>
          <select
            className="select w-full sm:w-44"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="completed">Completed</option>
            <option value="in_progress">In Progress</option>
            <option value="failed">Failed</option>
            <option value="review_required">Review Required</option>
          </select>
        </div>
      </div>

      {/* Stats Summary */}
      {items.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="glass-card p-4">
            <p className="text-2xl font-bold text-slate-100">{stats.total}</p>
            <p className="text-sm text-slate-400">Total</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-2xl font-bold text-green-400">{stats.approved}</p>
            <p className="text-sm text-slate-400">Approved</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-2xl font-bold text-red-400">{stats.denied}</p>
            <p className="text-sm text-slate-400">Denied</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-2xl font-bold text-amber-400">{stats.review}</p>
            <p className="text-sm text-slate-400">Review Required</p>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-slate-100 mb-2">No verifications yet</h3>
          <p className="text-slate-400 mb-6 max-w-md mx-auto">
            Verifications will appear here when you start using the API to verify customers or submit form flows.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link href="/testing" className="btn-primary">
              Test a Workflow
            </Link>
            <Link href="/api-keys" className="btn-secondary">
              Get API Key
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="glass-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-left text-sm text-slate-400 border-b border-slate-700/50">
                    <th className="pb-3 px-4 font-medium">Source</th>
                    <th className="pb-3 px-4 font-medium">ID</th>
                    <th className="pb-3 px-4 font-medium">External ID</th>
                    <th className="pb-3 px-4 font-medium">Status</th>
                    <th className="pb-3 px-4 font-medium">Decision</th>
                    <th className="pb-3 px-4 font-medium">Risk Score</th>
                    <th className="pb-3 px-4 font-medium">Created</th>
                    <th className="pb-3 px-4 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedItems.map((verification) => (
                    <tr
                      key={`${verification.source}-${verification.id}`}
                      className="border-b border-slate-700/30 last:border-0 hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-4 px-4">
                        <div className="flex flex-col gap-1">
                          {getSourceBadge(verification.source)}
                          {verification.sourceName && (
                            <span className="text-xs text-slate-500 truncate max-w-[120px]" title={verification.sourceName}>
                              {verification.sourceName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <code className="text-sm text-slate-300 bg-slate-800/50 px-2 py-1 rounded font-mono">
                          {verification.id.slice(0, 8)}...
                        </code>
                      </td>
                      <td className="py-4 px-4 text-sm text-slate-400">
                        {verification.externalId || (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded ${getStatusBadge(
                            verification.status
                          )}`}
                        >
                          {getStatusIcon(verification.status)}
                          {verification.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        {verification.finalDecision ? (
                          <span
                            className={`px-2.5 py-1 text-xs font-medium rounded ${getDecisionBadge(
                              verification.finalDecision
                            )}`}
                          >
                            {verification.finalDecision.toUpperCase()}
                          </span>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        {verification.riskScore !== undefined && verification.riskScore !== null ? (
                          <div className="flex items-center gap-2">
                            <div className={`w-8 h-8 rounded-lg ${getRiskScoreBg(verification.riskScore)} flex items-center justify-center`}>
                              <span className={`text-sm font-bold ${getRiskScoreColor(verification.riskScore)}`}>
                                {Math.round(verification.riskScore)}
                              </span>
                            </div>
                            <div className="w-16 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  verification.riskScore <= 30
                                    ? 'bg-green-500'
                                    : verification.riskScore <= 60
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                                }`}
                                style={{ width: `${verification.riskScore}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <div className="text-sm">
                          <p className="text-slate-300">{formatRelativeTime(verification.createdAt)}</p>
                          <p className="text-xs text-slate-500">{formatDate(verification.createdAt)}</p>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <button
                          onClick={() => router.push(verification.detailUrl)}
                          className="p-2 text-slate-400 hover:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                          title="View details"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {total > pageSize && (
            <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-3 mt-6">
              <p className="text-sm text-slate-400">
                Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, total)} of {total} verifications
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="btn-secondary text-sm"
                >
                  <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                  Previous
                </button>
                <span className="px-4 py-2 text-sm text-slate-400 bg-slate-800/50 rounded-lg">
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={page >= totalPages}
                  className="btn-secondary text-sm"
                >
                  Next
                  <svg className="w-4 h-4 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
