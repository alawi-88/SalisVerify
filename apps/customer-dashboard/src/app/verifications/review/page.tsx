'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';
import { useState, useMemo } from 'react';
import Link from 'next/link';

export default function ReviewQueuePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const pageSize = 20;

  // Override modal state
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [selectedVerification, setSelectedVerification] = useState<{ id: string; decision: 'approved' | 'denied' } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  // Fetch only review_required verifications
  const { data, isLoading, error } = useQuery({
    queryKey: ['verifications-review-queue'],
    queryFn: () => api.verifications.list({ page: 1, limit: 200, status: 'review_required' }),
  });

  // Override mutation
  const overrideMutation = useMutation({
    mutationFn: ({ id, decision, reason }: { id: string; decision: 'approved' | 'denied'; reason: string }) =>
      api.verifications.overrideDecision(id, decision, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['verifications-review-queue'] });
      queryClient.invalidateQueries({ queryKey: ['verifications-workflow'] });
      queryClient.invalidateQueries({ queryKey: ['review-queue-count'] });
      setShowOverrideModal(false);
      setSelectedVerification(null);
      setOverrideReason('');
    },
  });

  const items = data?.items || [];
  const total = items.length;

  // Client-side pagination
  const paginatedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page]);

  const totalPages = Math.ceil(total / pageSize);

  const openOverrideModal = (id: string, decision: 'approved' | 'denied') => {
    setSelectedVerification({ id, decision });
    setOverrideReason('');
    setShowOverrideModal(true);
  };

  const handleConfirmOverride = () => {
    if (!selectedVerification || !overrideReason.trim()) return;
    overrideMutation.mutate({
      id: selectedVerification.id,
      decision: selectedVerification.decision,
      reason: overrideReason.trim(),
    });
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
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold text-slate-100">Review Queue</h1>
            {total > 0 && (
              <span className="inline-flex items-center justify-center px-3 py-1 text-sm font-bold rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                {total}
              </span>
            )}
          </div>
          <p className="text-slate-400 mt-1">
            Verifications awaiting manual review — approve or deny each case
          </p>
        </div>

        <Link href="/verifications" className="btn-secondary text-sm">
          <svg className="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          All Verifications
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-slate-100 mb-2">All caught up!</h3>
          <p className="text-slate-400 mb-6 max-w-md mx-auto">
            There are no verifications waiting for review. New items will appear here when a workflow returns a review decision.
          </p>
          <Link href="/verifications" className="btn-primary">
            View All Verifications
          </Link>
        </div>
      ) : (
        <>
          <div className="glass-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-left text-sm text-slate-400 border-b border-slate-700/50">
                    <th className="pb-3 px-4 font-medium">ID</th>
                    <th className="pb-3 px-4 font-medium">External ID</th>
                    <th className="pb-3 px-4 font-medium">Decision</th>
                    <th className="pb-3 px-4 font-medium">Risk Score</th>
                    <th className="pb-3 px-4 font-medium">Created</th>
                    <th className="pb-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedItems.map((verification) => (
                    <tr
                      key={verification.id}
                      className="border-b border-slate-700/30 last:border-0 hover:bg-slate-800/30 transition-colors"
                    >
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
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                          review required
                        </span>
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
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => openOverrideModal(verification.id, 'approved')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-green-400 bg-green-500/10 hover:bg-green-500/20 border border-green-500/30 rounded-lg transition-colors"
                            title="Approve"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            Approve
                          </button>
                          <button
                            onClick={() => openOverrideModal(verification.id, 'denied')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 rounded-lg transition-colors"
                            title="Deny"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                            Deny
                          </button>
                          <button
                            onClick={() => router.push(`/verifications/${verification.id}`)}
                            className="p-1.5 text-slate-400 hover:text-purple-400 hover:bg-purple-500/10 rounded-lg transition-colors"
                            title="View details"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {total > pageSize && (
            <div className="flex items-center justify-between mt-6">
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

      {/* Override Confirmation Modal */}
      {showOverrideModal && selectedVerification && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="glass-card p-6 max-w-md w-full space-y-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                selectedVerification.decision === 'approved'
                  ? 'bg-green-500/20 text-green-400'
                  : 'bg-red-500/20 text-red-400'
              }`}>
                {selectedVerification.decision === 'approved' ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                )}
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-100">
                  {selectedVerification.decision === 'approved' ? 'Approve' : 'Deny'} Verification
                </h3>
                <p className="text-sm text-slate-400">
                  ID: {selectedVerification.id.slice(0, 8)}...
                </p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Reason <span className="text-red-400">*</span>
              </label>
              <textarea
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder={`Why are you ${selectedVerification.decision === 'approved' ? 'approving' : 'denying'} this verification?`}
                className="input w-full h-24 resize-none"
                autoFocus
              />
            </div>

            {overrideMutation.isError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400">
                {(overrideMutation.error as Error)?.message || 'Failed to override decision'}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setShowOverrideModal(false);
                  setSelectedVerification(null);
                  setOverrideReason('');
                }}
                className="btn-secondary"
                disabled={overrideMutation.isPending}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmOverride}
                disabled={!overrideReason.trim() || overrideMutation.isPending}
                className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  selectedVerification.decision === 'approved'
                    ? 'bg-green-600 hover:bg-green-700 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {overrideMutation.isPending ? (
                  <span className="flex items-center gap-2">
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                    </svg>
                    Processing...
                  </span>
                ) : (
                  `Confirm ${selectedVerification.decision === 'approved' ? 'Approval' : 'Denial'}`
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
