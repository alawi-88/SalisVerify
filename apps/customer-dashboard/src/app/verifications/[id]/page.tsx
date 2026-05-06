'use client';

import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';
import { Spinner } from '@/components/ui';
import { useState } from 'react';

export default function VerificationDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const id = params.id as string;

  const [expandedChecks, setExpandedChecks] = useState<Set<string>>(new Set());
  const [showOverrideModal, setShowOverrideModal] = useState<'approved' | 'denied' | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const { data: verification, isLoading, error } = useQuery({
    queryKey: ['verification', id],
    queryFn: () => api.verifications.get(id),
    enabled: !!id,
  });

  const { data: notes = [], isLoading: notesLoading } = useQuery({
    queryKey: ['verification-notes', id],
    queryFn: () => api.verifications.listNotes(id),
    enabled: !!id,
  });

  const overrideMutation = useMutation({
    mutationFn: ({ decision, reason }: { decision: 'approved' | 'denied'; reason: string }) =>
      api.verifications.overrideDecision(id, decision, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['verification', id] });
      queryClient.invalidateQueries({ queryKey: ['verifications-workflow'] });
      setShowOverrideModal(null);
      setOverrideReason('');
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: (content: string) => api.verifications.addNote(id, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['verification-notes', id] });
      setNoteContent('');
    },
  });

  const toggleCheckExpanded = (checkId: string) => {
    setExpandedChecks((prev) => {
      const next = new Set(prev);
      if (next.has(checkId)) {
        next.delete(checkId);
      } else {
        next.add(checkId);
      }
      return next;
    });
  };

  const getDecisionConfig = (decision?: string) => {
    switch (decision) {
      case 'approved':
        return {
          icon: '✓',
          title: 'Approved',
          bgClass: 'bg-green-500/10 border-green-500/30',
          textClass: 'text-green-400',
          iconBg: 'bg-green-500/20',
        };
      case 'denied':
        return {
          icon: '✗',
          title: 'Denied',
          bgClass: 'bg-red-500/10 border-red-500/30',
          textClass: 'text-red-400',
          iconBg: 'bg-red-500/20',
        };
      case 'review':
        return {
          icon: '!',
          title: 'Review Required',
          bgClass: 'bg-amber-500/10 border-amber-500/30',
          textClass: 'text-amber-400',
          iconBg: 'bg-amber-500/20',
        };
      default:
        return {
          icon: '?',
          title: 'Pending',
          bgClass: 'bg-slate-500/10 border-slate-500/30',
          textClass: 'text-slate-400',
          iconBg: 'bg-slate-500/20',
        };
    }
  };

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

  if (isLoading) {
    return (
      <div className="animate-fade-in flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    const errorMessage = (error as Error).message || 'An unexpected error occurred';
    const isNotFound = errorMessage.toLowerCase().includes('not found');
    return (
      <div className="animate-fade-in">
        <div className="glass-card p-12 text-center">
          <div className={`w-16 h-16 ${isNotFound ? 'bg-red-500/20' : 'bg-amber-500/20'} rounded-2xl flex items-center justify-center mx-auto mb-4`}>
            <span className={`${isNotFound ? 'text-red-400' : 'text-amber-400'} text-2xl`}>!</span>
          </div>
          <h3 className="text-xl font-semibold text-slate-100 mb-2">
            {isNotFound ? 'Verification Not Found' : 'Error Loading Verification'}
          </h3>
          <p className="text-slate-400 mb-6">
            {isNotFound
              ? "The verification you're looking for doesn't exist or you don't have access to it."
              : errorMessage}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => router.push('/verifications')} className="btn-secondary">
              Back to Verifications
            </button>
            {!isNotFound && (
              <button onClick={() => queryClient.invalidateQueries({ queryKey: ['verification', id] })} className="btn-primary">
                Retry
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!verification) {
    return (
      <div className="animate-fade-in">
        <div className="glass-card p-12 text-center">
          <div className="w-16 h-16 bg-red-500/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <span className="text-red-400 text-2xl">!</span>
          </div>
          <h3 className="text-xl font-semibold text-slate-100 mb-2">Verification Not Found</h3>
          <p className="text-slate-400 mb-6">
            The verification you&apos;re looking for doesn&apos;t exist or you don&apos;t have access to it.
          </p>
          <button onClick={() => router.push('/verifications')} className="btn-primary">
            Back to Verifications
          </button>
        </div>
      </div>
    );
  }

  const decision = verification.finalDecision || verification.decision;
  const decisionConfig = getDecisionConfig(decision);

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <button
          onClick={() => router.push('/verifications')}
          className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Verification Details</h1>
          <p className="text-slate-400 text-sm mt-1">
            <code className="bg-slate-800/50 px-2 py-0.5 rounded font-mono text-xs">
              {verification.id}
            </code>
          </p>
        </div>
      </div>

      {/* Decision Card */}
      <div className={`glass-card p-6 border ${decisionConfig.bgClass} mb-6`}>
        <div className="flex items-center gap-3 sm:gap-4">
          <div className={`w-12 h-12 sm:w-16 sm:h-16 rounded-2xl ${decisionConfig.iconBg} flex items-center justify-center`}>
            <span className={`text-2xl sm:text-3xl font-bold ${decisionConfig.textClass}`}>
              {decisionConfig.icon}
            </span>
          </div>
          <div className="flex-1">
            <h2 className={`text-xl sm:text-2xl font-bold ${decisionConfig.textClass}`}>
              {decisionConfig.title}
            </h2>
            <div className="flex items-center gap-2 sm:gap-4 mt-2 text-sm text-slate-400 flex-wrap">
              <span className={`px-2.5 py-1 text-xs font-medium rounded ${getStatusBadge(verification.status)}`}>
                {verification.status.replace('_', ' ')}
              </span>
              {verification.riskScore !== undefined && (
                <span>Risk Score: <strong className="text-slate-200">{verification.riskScore}</strong></span>
              )}
              <span>{formatRelativeTime(verification.createdAt)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Override Info Banner */}
      {verification.originalDecision && (
        <div className="glass-card p-4 mb-6 border border-blue-500/30 bg-blue-500/5">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
              <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            <div className="text-sm">
              <p className="text-blue-300">
                <span className="font-medium">Manually overridden</span>
                {' '}from <span className="font-medium capitalize">{verification.originalDecision}</span>
                {' '}to <span className="font-medium capitalize">{verification.finalDecision || verification.decision}</span>
              </p>
              {verification.overrideReason && (
                <p className="text-slate-400 mt-1">Reason: {verification.overrideReason}</p>
              )}
              {verification.overriddenAt && (
                <p className="text-slate-500 text-xs mt-1">{formatDate(verification.overriddenAt)}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Action Bar — only for review_required verifications */}
      {verification.status === 'review_required' && !verification.originalDecision && (
        <div className="glass-card p-6 mb-6 border border-amber-500/30 bg-amber-500/5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-amber-300">Manual Review Required</h3>
              <p className="text-sm text-slate-400 mt-1">This verification needs a manual decision. Review the details above and take action.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <button
                onClick={() => setShowOverrideModal('approved')}
                className="px-3 py-2 sm:px-5 sm:py-2.5 bg-green-600 hover:bg-green-500 text-white font-medium rounded-lg transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Approve
              </button>
              <button
                onClick={() => setShowOverrideModal('denied')}
                className="px-3 py-2 sm:px-5 sm:py-2.5 bg-red-600 hover:bg-red-500 text-white font-medium rounded-lg transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                Deny
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Override Confirmation Modal */}
      {showOverrideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="glass-card p-6 w-full max-w-md mx-4 border border-slate-700">
            <h3 className="text-lg font-semibold text-slate-100 mb-2">
              {showOverrideModal === 'approved' ? 'Approve' : 'Deny'} Verification
            </h3>
            <p className="text-sm text-slate-400 mb-4">
              You are about to manually {showOverrideModal === 'approved' ? 'approve' : 'deny'} this verification. This action will be logged.
            </p>
            <textarea
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 resize-none"
              rows={3}
              placeholder="Enter reason for this decision (required)"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
            />
            {overrideMutation.error && (
              <p className="text-sm text-red-400 mt-2">{(overrideMutation.error as Error).message}</p>
            )}
            <div className="flex items-center justify-end gap-3 mt-4">
              <button
                onClick={() => { setShowOverrideModal(null); setOverrideReason(''); }}
                className="px-4 py-2 text-slate-400 hover:text-slate-200 transition-colors"
                disabled={overrideMutation.isPending}
              >
                Cancel
              </button>
              <button
                onClick={() => overrideMutation.mutate({ decision: showOverrideModal, reason: overrideReason })}
                disabled={!overrideReason.trim() || overrideMutation.isPending}
                className={`px-5 py-2 font-medium rounded-lg transition-colors flex items-center gap-2 ${
                  showOverrideModal === 'approved'
                    ? 'bg-green-600 hover:bg-green-500 text-white'
                    : 'bg-red-600 hover:bg-red-500 text-white'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {overrideMutation.isPending ? (
                  <Spinner size="sm" />
                ) : null}
                Confirm {showOverrideModal === 'approved' ? 'Approve' : 'Deny'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Decision Reasons */}
      {verification.decisionReasons && verification.decisionReasons.length > 0 && (
        <div className="glass-card p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Decision Reasons
          </h3>
          <ul className="space-y-2">
            {verification.decisionReasons.map((reason: string, index: number) => (
              <li key={index} className="flex items-start gap-3 text-slate-300">
                <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${
                  decision === 'approved' ? 'bg-green-500' :
                  decision === 'denied' ? 'bg-red-500' : 'bg-amber-500'
                }`} />
                {reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Metadata */}
      {verification.metadata && Object.keys(verification.metadata).length > 0 && (
        <div className="glass-card p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
            </svg>
            Metadata
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {Object.entries(verification.metadata).map(([key, value]) => (
              <div key={key}>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">{key}</p>
                <p className="text-sm text-slate-300 truncate" title={String(value)}>
                  {String(value)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step-Level Rule Evaluations */}
      {verification.steps && verification.steps.length > 0 && (
        <div className="glass-card p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            Step Rule Evaluations
          </h3>
          <div className="space-y-4">
            {verification.steps.map((step: any, index: number) => {
              const ruleEval = step.ruleEvaluation;
              const getRuleDecisionStyle = (decision?: string) => {
                switch (decision) {
                  case 'continue':
                    return { bg: 'bg-green-500/20', text: 'text-green-400', border: 'border-green-500/30', icon: '✓', label: 'Passed' };
                  case 'deny':
                    return { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500/30', icon: '✗', label: 'Denied' };
                  case 'review':
                    return { bg: 'bg-amber-500/20', text: 'text-amber-400', border: 'border-amber-500/30', icon: '!', label: 'Review' };
                  default:
                    return { bg: 'bg-slate-500/20', text: 'text-slate-400', border: 'border-slate-500/30', icon: '?', label: 'No Rules' };
                }
              };
              const style = getRuleDecisionStyle(ruleEval?.decision);

              return (
                <div
                  key={step.stepId || index}
                  className={`border ${style.border} rounded-lg overflow-hidden`}
                >
                  <div className="p-4 flex items-start gap-4">
                    {/* Step Number & Status Icon */}
                    <div className={`w-12 h-12 rounded-xl ${style.bg} flex items-center justify-center flex-shrink-0`}>
                      <span className={`text-xl font-bold ${style.text}`}>{style.icon}</span>
                    </div>

                    {/* Step Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-slate-300">Step {index + 1}</span>
                        <span className="text-slate-600">•</span>
                        <span className="text-sm text-slate-400">{step.providerCode}</span>
                        {step.checkType && (
                          <>
                            <span className="text-slate-600">•</span>
                            <span className="text-sm text-slate-500">{step.checkType}</span>
                          </>
                        )}
                      </div>

                      {/* Rule Evaluation Result */}
                      {ruleEval?.evaluated ? (
                        <div className="space-y-2">
                          {/* Matched Rule */}
                          {ruleEval.matchedRule && (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-slate-500 uppercase tracking-wide">Rule:</span>
                              <span className={`px-2 py-0.5 text-xs font-medium rounded ${style.bg} ${style.text}`}>
                                {ruleEval.matchedRule.name || `Rule #${ruleEval.matchedRule.priority}`}
                              </span>
                            </div>
                          )}

                          {/* Decision */}
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500 uppercase tracking-wide">Result:</span>
                            <span className={`px-2.5 py-1 text-xs font-semibold rounded ${style.bg} ${style.text} border ${style.border}`}>
                              {style.label}
                            </span>
                          </div>

                          {/* Reason */}
                          {ruleEval.reason && (
                            <div className="mt-2 p-3 bg-slate-800/50 rounded-lg">
                              <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Reason:</p>
                              <p className="text-sm text-slate-300">{ruleEval.reason}</p>
                            </div>
                          )}

                          {/* Condition Details - Show actual vs expected values */}
                          {ruleEval.conditionResults && ruleEval.conditionResults.length > 0 && (
                            <div className="mt-3 p-3 bg-slate-800/30 rounded-lg border border-slate-700/50">
                              <p className="text-xs text-slate-500 uppercase tracking-wide mb-2">Evaluated Conditions:</p>
                              <div className="space-y-2">
                                {ruleEval.conditionResults.map((cond: any, condIndex: number) => {
                                  const formatOperator = (op: string) => {
                                    const operators: Record<string, string> = {
                                      equals: '=',
                                      not_equals: '≠',
                                      greater_than: '>',
                                      greater_than_or_equals: '≥',
                                      less_than: '<',
                                      less_than_or_equals: '≤',
                                      contains: 'contains',
                                      not_contains: 'not contains',
                                      starts_with: 'starts with',
                                      ends_with: 'ends with',
                                      is_empty: 'is empty',
                                      is_not_empty: 'is not empty',
                                    };
                                    return operators[op] || op;
                                  };
                                  const formatFieldName = (field: string) => {
                                    // Remove "step.data." prefix and format nicely
                                    return field
                                      .replace(/^step\.data\./, '')
                                      .replace(/([A-Z])/g, ' $1')
                                      .replace(/_/g, ' ')
                                      .replace(/^./, s => s.toUpperCase())
                                      .trim();
                                  };
                                  const formatValue = (val: unknown) => {
                                    if (val === null || val === undefined) return 'null';
                                    if (typeof val === 'number') return val.toLocaleString();
                                    if (typeof val === 'boolean') return val ? 'true' : 'false';
                                    return String(val);
                                  };

                                  return (
                                    <div key={condIndex} className="flex items-center gap-2 text-sm">
                                      <span className={`w-5 h-5 rounded flex items-center justify-center text-xs ${
                                        cond.matched ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                                      }`}>
                                        {cond.matched ? '✓' : '✗'}
                                      </span>
                                      <span className="text-slate-400">{formatFieldName(cond.field)}</span>
                                      <span className="text-slate-500 font-mono">{formatOperator(cond.operator)}</span>
                                      <span className="text-slate-400">{formatValue(cond.expectedValue)}</span>
                                      <span className="text-slate-600 mx-1">|</span>
                                      <span className="text-slate-500">actual:</span>
                                      <span className={`font-medium ${cond.matched ? 'text-green-400' : 'text-amber-400'}`}>
                                        {formatValue(cond.actualValue)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Risk Score Modifier */}
                          {ruleEval.riskScoreModifier !== undefined && ruleEval.riskScoreModifier !== 0 && (
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs text-slate-500 uppercase tracking-wide">Risk Modifier:</span>
                              <span className={`text-sm font-medium ${ruleEval.riskScoreModifier > 0 ? 'text-red-400' : 'text-green-400'}`}>
                                {ruleEval.riskScoreModifier > 0 ? '+' : ''}{ruleEval.riskScoreModifier}
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500 italic">No rules configured for this step</p>
                      )}
                    </div>

                    {/* Execution Time */}
                    {step.latencyMs && (
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs text-slate-500">Latency</p>
                        <p className="text-sm font-medium text-slate-400">{step.latencyMs}ms</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Verification Checks */}
      {verification.checks && verification.checks.length > 0 && (
        <div className="glass-card p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
            Provider Responses
          </h3>
          <div className="space-y-4">
            {verification.checks.map((check: any, index: number) => (
              <div
                key={check.id || index}
                className="border border-slate-700/50 rounded-lg overflow-hidden"
              >
                <button
                  onClick={() => toggleCheckExpanded(check.id || String(index))}
                  className="w-full flex items-center justify-between p-4 bg-slate-800/30 hover:bg-slate-800/50 transition-colors text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                      check.status === 'completed' ? 'bg-green-500/20' :
                      check.status === 'failed' ? 'bg-red-500/20' : 'bg-slate-500/20'
                    }`}>
                      <span className="text-lg font-bold text-slate-300">{index + 1}</span>
                    </div>
                    <div>
                      <p className="font-medium text-slate-200">
                        {check.providerCode}
                      </p>
                      <p className="text-sm text-slate-400">
                        {check.checkType} • {check.latencyMs ? `${check.latencyMs}ms` : 'N/A'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-2.5 py-1 text-xs font-medium rounded ${getStatusBadge(check.status)}`}>
                      {check.status}
                    </span>
                    <svg
                      className={`w-5 h-5 text-slate-400 transition-transform ${
                        expandedChecks.has(check.id || String(index)) ? 'rotate-180' : ''
                      }`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </button>

                {expandedChecks.has(check.id || String(index)) && check.resultData && (
                  <div className="p-4 border-t border-slate-700/50 bg-slate-900/30">
                    <p className="text-sm font-medium text-slate-400 mb-2">Provider Response:</p>
                    <pre className="text-xs text-slate-300 bg-slate-800/50 p-3 rounded-lg overflow-x-auto max-h-64 overflow-y-auto">
                      {JSON.stringify(check.resultData, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className="glass-card p-6 mb-6">
        <h3 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Timeline
        </h3>
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-sm">
            <div className="w-2 h-2 rounded-full bg-slate-500"></div>
            <span className="text-slate-400">Created:</span>
            <span className="text-slate-300">{formatDate(verification.createdAt)}</span>
          </div>
          {verification.startedAt && (
            <div className="flex items-center gap-3 text-sm">
              <div className="w-2 h-2 rounded-full bg-blue-500"></div>
              <span className="text-slate-400">Started:</span>
              <span className="text-slate-300">{formatDate(verification.startedAt)}</span>
            </div>
          )}
          {verification.completedAt && (
            <div className="flex items-center gap-3 text-sm">
              <div className="w-2 h-2 rounded-full bg-green-500"></div>
              <span className="text-slate-400">Completed:</span>
              <span className="text-slate-300">{formatDate(verification.completedAt)}</span>
            </div>
          )}
          {verification.overriddenAt && (
            <div className="flex items-center gap-3 text-sm">
              <div className="w-2 h-2 rounded-full bg-blue-400"></div>
              <span className="text-slate-400">Decision overridden:</span>
              <span className="text-slate-300">
                <span className="capitalize">{verification.originalDecision}</span>
                {' → '}
                <span className="capitalize">{verification.finalDecision || verification.decision}</span>
              </span>
              <span className="text-slate-500">({formatDate(verification.overriddenAt)})</span>
            </div>
          )}
        </div>
      </div>

      {/* Notes Section */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
          </svg>
          Notes
          {notes.length > 0 && (
            <span className="ml-1 px-2 py-0.5 text-xs font-medium bg-slate-700 text-slate-300 rounded-full">
              {notes.length}
            </span>
          )}
        </h3>

        {/* Add Note Form */}
        <div className="mb-6">
          <div className="flex gap-3">
            <textarea
              className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 resize-none text-sm"
              rows={2}
              placeholder="Add a note..."
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
            />
            <button
              onClick={() => noteContent.trim() && addNoteMutation.mutate(noteContent)}
              disabled={!noteContent.trim() || addNoteMutation.isPending}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed self-end"
            >
              {addNoteMutation.isPending ? <Spinner size="sm" /> : 'Add'}
            </button>
          </div>
        </div>

        {/* Notes List */}
        {notesLoading ? (
          <div className="flex justify-center py-4"><Spinner size="sm" /></div>
        ) : notes.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-4">No notes yet</p>
        ) : (
          <div className="space-y-4">
            {notes.map((note: any) => (
              <div key={note.id} className="border-l-2 border-slate-700 pl-4 py-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-medium text-slate-300">{note.authorName || 'System'}</span>
                  <span className="text-xs text-slate-500">{formatRelativeTime(note.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-400">{note.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
