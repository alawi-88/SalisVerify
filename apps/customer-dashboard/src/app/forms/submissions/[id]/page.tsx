'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api, FormFlowSubmissionDetails, FormFlowSectionState } from '@/lib/api';
import { Spinner, StatusBadge } from '@/components/ui';

// Pipeline audit types (matches backend)
interface EnrichmentAuditEntry {
  enrichmentId: string;
  name: string;
  provider: string;
  checkType: string;
  outputKey: string;
  status: 'success' | 'error' | 'skipped';
  latencyMs?: number;
  inputMapping: Record<string, string>;
  resolvedInputs: Record<string, unknown>;
  responseData?: Record<string, unknown>;
  error?: string;
}

interface PipelineAuditData {
  pipelineId: string;
  pipelineName: string;
  startedAt: string;
  completedAt: string;
  enrichments: EnrichmentAuditEntry[];
}

interface ConditionAuditResult {
  field: string;
  operator: string;
  expectedValue: unknown;
  actualValue: unknown;
  matched: boolean;
  /** Three-valued result: pass/fail/unknown (unknown = field missing/null) */
  result?: 'pass' | 'fail' | 'unknown';
}

interface DecisionRuleAuditEntry {
  ruleId: string;
  ruleName: string;
  priority: number;
  matched: boolean;
  /** True when rule was auto-escalated to review due to inconclusive evaluation */
  escalatedToReview?: boolean;
  /** The rule's originally configured action before escalation */
  originalAction?: { type: string; message?: string; reason?: string };
  action: { type: string; message?: string; reason?: string };
  logic: 'AND' | 'OR';
  conditionResults: ConditionAuditResult[];
  /** Field paths that resolved to null/undefined */
  unknownFields?: string[];
}

interface FullPipelineAudit {
  pipelines: PipelineAuditData[];
  decisionRules: DecisionRuleAuditEntry[];
  finalDecision: {
    type: string;
    message?: string;
    matchedRuleId?: string;
    matchedRuleName?: string;
    escalatedToReview?: boolean;
    originalAction?: string;
    unknownFields?: string[];
  } | null;
  executedAt: string;
}

// Helpers
const formatOperator = (op: string) => {
  const operators: Record<string, string> = {
    equals: '=',
    not_equals: '\u2260',
    greater_than: '>',
    greater_than_or_equals: '\u2265',
    less_than: '<',
    less_than_or_equals: '\u2264',
    contains: 'contains',
    not_contains: 'not contains',
    exists: 'exists',
    not_exists: 'not exists',
    is_error: 'is error',
    is_success: 'is success',
    in: 'in',
    not_in: 'not in',
  };
  return operators[op] || op;
};

const formatFieldName = (field: string) => {
  return field
    .replace(/^step\.data\./, '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/\./g, ' > ')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
};

const formatAuditValue = (val: unknown): string => {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'number') return val.toLocaleString();
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
};

const getDecisionStyle = (type: string) => {
  switch (type) {
    case 'approve':
      return { bg: 'bg-green-500/20', text: 'text-green-400', border: 'border-green-500/30', icon: '\u2713', label: 'Approve' };
    case 'deny':
      return { bg: 'bg-red-500/20', text: 'text-red-400', border: 'border-red-500/30', icon: '\u2717', label: 'Deny' };
    case 'review':
      return { bg: 'bg-amber-500/20', text: 'text-amber-400', border: 'border-amber-500/30', icon: '!', label: 'Review' };
    case 'error':
      return { bg: 'bg-red-500/10', text: 'text-red-400', border: 'border-red-500/30', icon: '\u26A0', label: 'Error' };
    default:
      return { bg: 'bg-slate-500/20', text: 'text-slate-400', border: 'border-slate-500/30', icon: '?', label: type };
  }
};

const getEnrichmentStatusStyle = (status: string) => {
  switch (status) {
    case 'success':
      return 'bg-green-500/20 text-green-400 border-green-500/30';
    case 'error':
      return 'bg-red-500/20 text-red-400 border-red-500/30';
    case 'skipped':
      return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
    default:
      return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
  }
};

export default function SubmissionDetailPage() {
  const params = useParams();
  const submissionId = params.id as string;
  const [expandedEnrichments, setExpandedEnrichments] = useState<Set<string>>(new Set());

  const {
    data: submission,
    isLoading,
    error,
  } = useQuery<FormFlowSubmissionDetails>({
    queryKey: ['form-flow-submission', submissionId],
    queryFn: () => api.formFlows.getSubmissionDetails(submissionId),
    enabled: !!submissionId,
  });

  const toggleEnrichmentExpanded = (id: string) => {
    setExpandedEnrichments((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getStatusBadge = (status: string, decision: string | null) => {
    if (decision === 'verified') return <StatusBadge status="success">Verified</StatusBadge>;
    if (decision === 'denied') return <StatusBadge status="danger">Denied</StatusBadge>;
    if (decision === 'review') return <StatusBadge status="warning">Review</StatusBadge>;
    switch (status) {
      case 'completed': return <StatusBadge status="success">Completed</StatusBadge>;
      case 'failed': return <StatusBadge status="danger">Failed</StatusBadge>;
      case 'pending_review': return <StatusBadge status="warning">Pending Review</StatusBadge>;
      case 'in_progress': return <StatusBadge status="info">In Progress</StatusBadge>;
      default: return <StatusBadge status="neutral">{status}</StatusBadge>;
    }
  };

  const getSectionStatusIcon = (sectionState: FormFlowSectionState | undefined) => {
    if (!sectionState) {
      return (
        <div className="w-6 h-6 rounded-full bg-slate-700/50 flex items-center justify-center">
          <span className="text-xs text-slate-500">-</span>
        </div>
      );
    }
    switch (sectionState.status) {
      case 'completed':
        return (
          <div className="w-6 h-6 rounded-full bg-green-500/20 flex items-center justify-center">
            <svg className="w-3.5 h-3.5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        );
      case 'active':
        return (
          <div className="w-6 h-6 rounded-full bg-purple-500/20 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
          </div>
        );
      case 'pending':
        return (
          <div className="w-6 h-6 rounded-full bg-slate-700/50 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-slate-500" />
          </div>
        );
      default:
        return (
          <div className="w-6 h-6 rounded-full bg-slate-700/50 flex items-center justify-center">
            <span className="text-xs text-slate-500">?</span>
          </div>
        );
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const formatValue = (value: unknown): string => {
    if (value === null || value === undefined) return '-';
    if (typeof value === 'object') return JSON.stringify(value, null, 2);
    return String(value);
  };

  const formatFieldLabel = (key: string): string => {
    const labels: Record<string, string> = {
      companyNameEn: 'Company Name',
      crStatus: 'CR Status',
      capitalSAR: 'Capital (SAR)',
      contactPhone: 'Contact Phone',
      creditScore: 'Credit Score',
      riskGrade: 'Risk Grade',
      sanctionsHit: 'Sanctions Hit',
      pepHit: 'PEP Hit',
      phoneValid: 'Phone Valid',
      phoneMatchesNationalId: 'Phone Matches NID',
      ownerNameEn: 'Owner Name',
      ownerCreditScore: 'Owner Credit Score',
      decision: 'Decision',
      matchedRuleName: 'Matched Rule',
      executedAt: 'Evaluated At',
      message: 'Message',
    };
    return labels[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase()).trim();
  };

  const getDisplayData = (collectedData: Record<string, unknown>) => {
    return Object.entries(collectedData).filter(
      ([key]) => !key.startsWith('_workflow_') && !key.startsWith('_pipeline') && !key.startsWith('_dataContext')
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !submission) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Link href="/forms" className="hover:text-purple-400 transition-colors">Forms</Link>
          <span>/</span>
          <Link href="/forms/submissions" className="hover:text-purple-400 transition-colors">Submissions</Link>
          <span>/</span>
          <span>Details</span>
        </div>
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
          <p className="text-red-400">
            {error ? `Failed to load submission: ${(error as Error).message}` : 'Submission not found'}
          </p>
          <Link href="/forms/submissions" className="btn-secondary mt-4 inline-block">Back to Submissions</Link>
        </div>
      </div>
    );
  }

  const displayData = getDisplayData(submission.collectedData);
  const rawAudit = submission.collectedData['_pipelineAudit'];
  const pipelineAudit: FullPipelineAudit | undefined = rawAudit ? rawAudit as FullPipelineAudit : undefined;

  const renderFinalDecision = (): React.ReactNode => {
    if (!pipelineAudit?.finalDecision) return null;
    const fd = pipelineAudit.finalDecision;
    return (
      <div className={`glass-card p-6 border ${getDecisionStyle(fd.type).border}`}>
        <div className="flex items-center gap-4">
          <div className={`w-16 h-16 rounded-2xl ${getDecisionStyle(fd.type).bg} flex items-center justify-center`}>
            <span className={`text-3xl font-bold ${getDecisionStyle(fd.type).text}`}>
              {getDecisionStyle(fd.type).icon}
            </span>
          </div>
          <div className="flex-1">
            <h2 className={`text-2xl font-bold ${getDecisionStyle(fd.type).text}`}>
              {getDecisionStyle(fd.type).label}
            </h2>
            <div className="flex items-center gap-4 mt-2 text-sm text-slate-400">
              {fd.matchedRuleName && (
                <span>
                  Rule: <strong className="text-slate-200">{fd.matchedRuleName}</strong>
                </span>
              )}
              {fd.message && (
                <span className="text-slate-500">{fd.message}</span>
              )}
            </div>
          </div>
        </div>
        {fd.escalatedToReview && (
          <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
            <div className="flex items-start gap-2">
              <span className="text-amber-400 text-lg flex-shrink-0">&#9888;</span>
              <div>
                <p className="text-sm font-medium text-amber-300">
                  Auto-escalated to Review
                </p>
                <p className="text-xs text-amber-400/80 mt-1">
                  Originally configured as &ldquo;{fd.originalAction}&rdquo;
                  but escalated because {fd.unknownFields?.length || 0} field(s)
                  could not be resolved (null or missing in API response).
                </p>
                {fd.unknownFields && fd.unknownFields.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {fd.unknownFields.map((field: string) => (
                      <code key={field} className="text-xs bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-mono">
                        {field}
                      </code>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-slate-400">
        <Link href="/forms" className="hover:text-purple-400 transition-colors">Forms</Link>
        <span>/</span>
        <Link href="/forms/submissions" className="hover:text-purple-400 transition-colors">Submissions</Link>
        <span>/</span>
        <span className="text-slate-200">{submission.id.substring(0, 8)}...</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Submission Details</h1>
          <p className="text-slate-400 mt-1">
            View the details and collected data for this submission.
          </p>
        </div>
        {getStatusBadge(submission.status, submission.decision)}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-4">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-1">Form Flow</p>
          <p className="text-lg font-semibold text-slate-100">{submission.formFlowName}</p>
          <code className="text-xs text-slate-500">/f/{submission.formFlowSlug}</code>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-1">Submitted</p>
          <p className="text-lg font-semibold text-slate-100">{formatDate(submission.createdAt)}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-1">
            {pipelineAudit ? 'Pipelines Executed' : 'Verifications'}
          </p>
          <p className="text-lg font-semibold text-slate-100">
            {pipelineAudit
              ? `${pipelineAudit.pipelines.length} pipeline${pipelineAudit.pipelines.length !== 1 ? 's' : ''}`
              : `${submission.verificationIds.length} workflow${submission.verificationIds.length !== 1 ? 's' : ''}`}
          </p>
        </div>
      </div>

      {/* Final Decision Card (from pipeline audit) */}
      {renderFinalDecision()}

      {/* Pipeline Execution - Enrichment Results */}
      {pipelineAudit && pipelineAudit.pipelines.length > 0 && (
        <div className="glass-card">
          <div className="border-b border-slate-700/50 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
              <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
              Pipeline Enrichments
            </h2>
          </div>
          <div className="p-6 space-y-4">
            {pipelineAudit.pipelines.map((pipeline) => (
              <div key={pipeline.pipelineId}>
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-sm font-medium text-slate-300">{pipeline.pipelineName}</span>
                  <span className="text-xs text-slate-500">
                    {pipeline.enrichments.length} enrichment{pipeline.enrichments.length !== 1 ? 's' : ''}
                  </span>
                  {pipeline.startedAt && pipeline.completedAt && (
                    <span className="text-xs text-slate-500">
                      {Math.round(new Date(pipeline.completedAt).getTime() - new Date(pipeline.startedAt).getTime())}ms total
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {pipeline.enrichments.map((enrichment, eIdx) => (
                    <div
                      key={enrichment.enrichmentId || eIdx}
                      className="border border-slate-700/50 rounded-lg overflow-hidden"
                    >
                      <button
                        onClick={() => toggleEnrichmentExpanded(`${pipeline.pipelineId}-${eIdx}`)}
                        className="w-full flex items-center justify-between p-4 bg-slate-800/30 hover:bg-slate-800/50 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                            enrichment.status === 'success' ? 'bg-green-500/20' :
                            enrichment.status === 'error' ? 'bg-red-500/20' : 'bg-slate-500/20'
                          }`}>
                            <span className="text-lg font-bold text-slate-300">{eIdx + 1}</span>
                          </div>
                          <div>
                            <p className="font-medium text-slate-200">{enrichment.name || enrichment.provider}</p>
                            <p className="text-sm text-slate-400">
                              {enrichment.provider} / {enrichment.checkType}
                              {enrichment.latencyMs ? ` \u2022 ${enrichment.latencyMs}ms` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`px-2.5 py-1 text-xs font-medium rounded border ${getEnrichmentStatusStyle(enrichment.status)}`}>
                            {enrichment.status}
                          </span>
                          <svg
                            className={`w-5 h-5 text-slate-400 transition-transform ${
                              expandedEnrichments.has(`${pipeline.pipelineId}-${eIdx}`) ? 'rotate-180' : ''
                            }`}
                            fill="none" stroke="currentColor" viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </button>

                      {expandedEnrichments.has(`${pipeline.pipelineId}-${eIdx}`) && (
                        <div className="p-4 border-t border-slate-700/50 bg-slate-900/30 space-y-4">
                          {/* Resolved Inputs */}
                          {enrichment.resolvedInputs && Object.keys(enrichment.resolvedInputs).length > 0 && (
                            <div>
                              <p className="text-sm font-medium text-slate-400 mb-2">Resolved Inputs:</p>
                              <div className="space-y-1">
                                {Object.entries(enrichment.resolvedInputs).map(([key, val]) => (
                                  <div key={key} className="flex items-center gap-2 text-sm">
                                    <code className="text-xs text-purple-400 bg-slate-800/50 px-1.5 py-0.5 rounded">{key}</code>
                                    <span className="text-slate-500">=</span>
                                    <span className="text-slate-300">{formatAuditValue(val)}</span>
                                    {enrichment.inputMapping[key] && (
                                      <span className="text-xs text-slate-600">
                                        (from {enrichment.inputMapping[key]})
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Error */}
                          {enrichment.error && (
                            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                              <p className="text-sm text-red-400">{enrichment.error}</p>
                            </div>
                          )}

                          {/* Response Data */}
                          {enrichment.responseData && (
                            <div>
                              <p className="text-sm font-medium text-slate-400 mb-2">Provider Response:</p>
                              <pre className="text-xs text-slate-300 bg-slate-800/50 p-3 rounded-lg overflow-x-auto max-h-64 overflow-y-auto">
                                {JSON.stringify(enrichment.responseData, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Decision Rules Evaluation */}
      {pipelineAudit && pipelineAudit.decisionRules.length > 0 && (
        <div className="glass-card">
          <div className="border-b border-slate-700/50 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
              <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              Decision Rules Evaluation
            </h2>
          </div>
          <div className="p-6 space-y-4">
            {pipelineAudit.decisionRules.map((rule, rIdx) => {
              const style = getDecisionStyle(rule.action.type);
              const isMatched = rule.matched;

              return (
                <div
                  key={rule.ruleId || rIdx}
                  className={`border ${isMatched ? style.border : 'border-slate-700/50'} rounded-lg overflow-hidden ${!isMatched ? 'opacity-60' : ''}`}
                >
                  <div className="p-4 flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-xl ${isMatched ? style.bg : 'bg-slate-700/30'} flex items-center justify-center flex-shrink-0`}>
                      <span className={`text-xl font-bold ${isMatched ? style.text : 'text-slate-500'}`}>
                        {isMatched ? style.icon : '-'}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-slate-300">
                          {rule.ruleName || `Rule #${rule.priority}`}
                        </span>
                        <span className="text-xs text-slate-500">Priority: {rule.priority}</span>
                        <span className="text-xs text-slate-600">({rule.logic})</span>
                      </div>

                      {/* Result */}
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xs text-slate-500 uppercase tracking-wide">Action:</span>
                        <span className={`px-2 py-0.5 text-xs font-medium rounded ${style.bg} ${style.text}`}>
                          {style.label}
                        </span>
                        {isMatched && (
                          <span className="px-2 py-0.5 text-xs font-semibold rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">
                            MATCHED
                          </span>
                        )}
                        {rule.escalatedToReview && (
                          <span className="px-2 py-0.5 text-xs font-semibold rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                            ESCALATED
                          </span>
                        )}
                      </div>

                      {/* Condition Details */}
                      {rule.conditionResults.length > 0 && (
                        <div className="mt-3 p-3 bg-slate-800/30 rounded-lg border border-slate-700/50">
                          <p className="text-xs text-slate-500 uppercase tracking-wide mb-2">
                            Conditions ({rule.logic}):
                          </p>
                          <div className="space-y-2">
                            {rule.conditionResults.map((cond, condIndex) => {
                              // Use three-valued result if available, fall back to matched boolean
                              const condResult = cond.result || (cond.matched ? 'pass' : 'fail');
                              return (
                              <div key={condIndex} className="flex items-center gap-2 text-sm flex-wrap">
                                <span className={`w-5 h-5 rounded flex items-center justify-center text-xs flex-shrink-0 ${
                                  condResult === 'pass' ? 'bg-green-500/20 text-green-400' :
                                  condResult === 'unknown' ? 'bg-amber-500/20 text-amber-400' :
                                  'bg-red-500/20 text-red-400'
                                }`}>
                                  {condResult === 'pass' ? '\u2713' : condResult === 'unknown' ? '?' : '\u2717'}
                                </span>
                                <span className="text-slate-400 text-xs">{formatFieldName(cond.field)}</span>
                                <span className="text-slate-500 font-mono text-xs">{formatOperator(cond.operator)}</span>
                                <span className="text-slate-400 text-xs">{formatAuditValue(cond.expectedValue)}</span>
                                <span className="text-slate-600 mx-1">|</span>
                                <span className="text-slate-500 text-xs">actual:</span>
                                <span
                                  className={`font-medium text-xs ${
                                    condResult === 'pass' ? 'text-green-400' :
                                    condResult === 'unknown' ? 'text-orange-400' :
                                    String(cond.actualValue).startsWith('ERROR') ? 'text-red-400' : 'text-amber-400'
                                  }`}
                                  title={
                                    condResult === 'unknown'
                                      ? 'Field resolved to null/undefined — evaluation is inconclusive. The API response structure may differ from the sample used when building rules.'
                                      : undefined
                                  }
                                >
                                  {formatAuditValue(cond.actualValue)}
                                  {condResult === 'unknown' && (
                                    <span className="ml-1 text-amber-400/60 text-[10px]" title="Field path not found — condition is inconclusive">
                                      (inconclusive)
                                    </span>
                                  )}
                                </span>
                              </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Escalation info */}
                      {rule.escalatedToReview && rule.unknownFields && rule.unknownFields.length > 0 && (
                        <div className="mt-3 p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                          <p className="text-xs text-amber-400">
                            <span className="font-medium">Escalated:</span>{' '}
                            Originally &ldquo;{rule.originalAction?.type}&rdquo;, auto-escalated to &ldquo;review&rdquo; because{' '}
                            {rule.unknownFields.length} field(s) resolved to null:
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {rule.unknownFields.map((field: string) => (
                              <code key={field} className="text-[10px] bg-amber-500/15 text-amber-300 px-1 py-0.5 rounded font-mono">
                                {field}
                              </code>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Empty conditions = default rule */}
                      {rule.conditionResults.length === 0 && (
                        <p className="text-xs text-slate-500 italic mt-1">Default rule (no conditions - always matches)</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Section Progression */}
        <div className="glass-card">
          <div className="border-b border-slate-700/50 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-100">Section Progression</h2>
          </div>
          <div className="p-6 space-y-4">
            {submission.sections && submission.sections.length > 0 ? (
              submission.sections.map((section) => {
                const sectionState = submission.sectionStates[section.id];
                return (
                  <div key={section.id} className="flex items-start gap-4">
                    {getSectionStatusIcon(sectionState)}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-slate-100 font-medium">{section.name}</p>
                        <span className="text-xs px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-400">
                          {section.sectionType}
                        </span>
                      </div>
                      {section.description && (
                        <p className="text-sm text-slate-400 mt-0.5">{section.description}</p>
                      )}
                      {sectionState?.workflowResult && (
                        <div className="mt-2">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${
                              sectionState.workflowResult === 'verified'
                                ? 'bg-green-500/20 text-green-400'
                                : sectionState.workflowResult === 'denied'
                                ? 'bg-red-500/20 text-red-400'
                                : sectionState.workflowResult === 'review'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-slate-500/20 text-slate-400'
                            }`}
                          >
                            Workflow: {sectionState.workflowResult}
                          </span>
                        </div>
                      )}
                      {/* Decision badge for decision sections */}
                      {!!sectionState?.data?.decision && (
                        <div className="mt-2">
                          <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                            sectionState.data.decision === 'approve'
                              ? 'bg-green-500/20 text-green-400'
                              : sectionState.data.decision === 'deny'
                              ? 'bg-red-500/20 text-red-400'
                              : 'bg-amber-500/20 text-amber-400'
                          }`}>
                            {(sectionState.data.decision as string).toUpperCase()}
                          </span>
                          {!!sectionState.data.matchedRuleName && (
                            <span className="ml-2 text-xs text-slate-500">
                              Rule: {sectionState.data.matchedRuleName as string}
                            </span>
                          )}
                        </div>
                      )}
                      {/* Show resolved field values for silent sections, field count for visible */}
                      {sectionState?.data && Object.keys(sectionState.data).length > 0 && !sectionState.data['decision'] && (
                        <div className="mt-2">
                          {section.sectionType === 'silent' ? (
                            <div className="space-y-1 mt-1">
                              {Object.entries(sectionState.data).map(([key, value]) => (
                                <div key={key} className="flex items-center gap-2 text-xs">
                                  <span className="text-slate-500 w-36 flex-shrink-0">{formatFieldLabel(key)}</span>
                                  <span className={`font-medium ${
                                    value === true ? 'text-red-400' :
                                    value === false ? 'text-green-400' :
                                    'text-slate-300'
                                  }`}>
                                    {typeof value === 'boolean' ? (value ? 'Yes' : 'No') : formatValue(value)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500">
                              {Object.keys(sectionState.data).length} field{Object.keys(sectionState.data).length !== 1 ? 's' : ''} collected
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-slate-400 text-sm">No section information available.</p>
            )}
          </div>
        </div>

        {/* Collected Data */}
        <div className="glass-card">
          <div className="border-b border-slate-700/50 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-100">Collected Data</h2>
          </div>
          <div className="p-6">
            {displayData.length > 0 ? (
              <div className="space-y-3">
                {displayData.map(([key, value]) => (
                  <div key={key} className="flex items-start gap-4">
                    <div className="flex-shrink-0 w-32">
                      <code className="text-xs text-purple-400 bg-slate-800/50 px-1.5 py-0.5 rounded">
                        {key}
                      </code>
                    </div>
                    <div className="flex-1 min-w-0">
                      {typeof value === 'object' ? (
                        <pre className="text-sm text-slate-300 bg-slate-800/50 rounded p-2 overflow-x-auto">
                          {formatValue(value)}
                        </pre>
                      ) : (
                        <p className="text-sm text-slate-300">{formatValue(value)}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-slate-400 text-sm">No data collected yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Enrichment Data Context */}
      {!!submission.collectedData['_dataContext'] && (
        <div className="glass-card">
          <div className="border-b border-slate-700/50 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
              <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
              </svg>
              Enrichment Data
            </h2>
          </div>
          <div className="p-6 space-y-3">
            {Object.entries(submission.collectedData['_dataContext'] as Record<string, unknown>)
              .filter(([key]) => key !== 'input')
              .map(([enrichmentKey, enrichmentResult]) => {
                const result = enrichmentResult as { status?: string; data?: Record<string, unknown> };
                return (
                  <details key={enrichmentKey} className="border border-slate-700/50 rounded-lg overflow-hidden">
                    <summary className="px-4 py-3 bg-slate-800/30 cursor-pointer hover:bg-slate-800/50 transition-colors">
                      <div className="inline-flex items-center gap-2 ml-1">
                        <span className={`w-2 h-2 rounded-full ${result.status === 'success' ? 'bg-green-400' : result.status === 'error' ? 'bg-red-400' : 'bg-slate-400'}`} />
                        <span className="text-sm font-medium text-slate-200">{formatFieldLabel(enrichmentKey)}</span>
                        {result.status && (
                          <span className={`text-xs px-2 py-0.5 rounded ${result.status === 'success' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                            {result.status}
                          </span>
                        )}
                      </div>
                    </summary>
                    {result.data && (
                      <div className="px-4 py-3 border-t border-slate-700/50 space-y-1.5">
                        {Object.entries(result.data).map(([key, value]) => (
                          <div key={key} className="flex items-start gap-2 text-xs">
                            <span className="text-slate-500 w-40 flex-shrink-0">{formatFieldLabel(key)}</span>
                            {typeof value === 'object' && value !== null ? (
                              <pre className="text-slate-300 bg-slate-900/50 rounded px-2 py-1 overflow-x-auto text-xs flex-1">
                                {JSON.stringify(value, null, 2)}
                              </pre>
                            ) : (
                              <span className={`font-medium ${
                                value === true ? 'text-red-400' :
                                value === false ? 'text-green-400' :
                                'text-slate-300'
                              }`}>
                                {typeof value === 'boolean' ? (value ? 'Yes' : 'No') : formatValue(value)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </details>
                );
              })}
          </div>
        </div>
      )}

      {/* Verification IDs (legacy workflow executions) */}
      {submission.verificationIds.length > 0 && (
        <div className="glass-card">
          <div className="border-b border-slate-700/50 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-100">Workflow Executions</h2>
          </div>
          <div className="p-6">
            <div className="space-y-2">
              {submission.verificationIds.map((verificationId, index) => (
                <div
                  key={verificationId}
                  className="flex items-center justify-between bg-slate-800/30 rounded-lg px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-400">#{index + 1}</span>
                    <code className="text-sm text-slate-200">{verificationId}</code>
                  </div>
                  <Link
                    href={`/verifications/${verificationId}`}
                    className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
                  >
                    View Details
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Raw Data (Expandable) */}
      <details className="glass-card">
        <summary className="px-6 py-4 cursor-pointer text-slate-400 hover:text-slate-200 transition-colors">
          <span className="text-lg font-semibold">Raw Submission Data</span>
        </summary>
        <div className="px-6 pb-6">
          <pre className="text-xs text-slate-400 bg-slate-900/50 rounded-lg p-4 overflow-x-auto">
            {JSON.stringify(submission, null, 2)}
          </pre>
        </div>
      </details>
    </div>
  );
}
