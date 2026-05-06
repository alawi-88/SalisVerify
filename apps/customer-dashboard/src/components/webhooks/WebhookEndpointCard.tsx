'use client';

import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, WebhookEndpoint, WebhookDelivery } from '@/lib/api';
import { getEventTitle } from './WebhookEventPicker';

// ============================================================================
// Icons
// ============================================================================

function LinkIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function DotsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
    </svg>
  );
}

// ============================================================================
// Delivery Status Badge
// ============================================================================

function DeliveryStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    success: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    failed: 'bg-red-500/20 text-red-400 border-red-500/30',
    pending: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    retrying: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
        styles[status] || styles.pending
      }`}
    >
      {status}
    </span>
  );
}

// ============================================================================
// Delivery Log (expandable)
// ============================================================================

function DeliveryLog({ endpointId }: { endpointId: string }) {
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['webhook-deliveries', endpointId, page],
    queryFn: () => api.webhooks.listDeliveries(endpointId, page, 10),
  });

  if (isLoading) {
    return (
      <div className="border-t border-slate-700/50 p-4">
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500" />
        </div>
      </div>
    );
  }

  if (!data || data.items.length === 0) {
    return (
      <div className="border-t border-slate-700/50 p-4">
        <p className="text-sm text-slate-500 text-center py-4">
          No deliveries yet. Send a test event or trigger a verification to see delivery logs.
        </p>
      </div>
    );
  }

  return (
    <div className="border-t border-slate-700/50">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 border-b border-slate-700/50">
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Event</th>
              <th className="px-4 py-3 font-medium">Response</th>
              <th className="px-4 py-3 font-medium">Attempts</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((delivery: WebhookDelivery) => (
              <tr key={delivery.id} className="border-b border-slate-800/50 hover:bg-slate-800/30">
                <td className="px-4 py-3">
                  <DeliveryStatusBadge status={delivery.status} />
                </td>
                <td className="px-4 py-3">
                  <span className="text-xs text-slate-300">{getEventTitle(delivery.eventType)}</span>
                </td>
                <td className="px-4 py-3">
                  {delivery.responseStatus ? (
                    <span
                      className={`text-xs font-mono ${
                        delivery.responseStatus >= 200 && delivery.responseStatus < 300
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }`}
                    >
                      {delivery.responseStatus}
                    </span>
                  ) : delivery.errorMessage ? (
                    <span className="text-xs text-red-400 truncate max-w-[200px] block">
                      {delivery.errorMessage}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">&mdash;</span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-400 text-xs">
                  {delivery.attempts}/{3}
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs">
                  {new Date(delivery.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {data.totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-700/50">
          <span className="text-xs text-slate-500">
            Page {data.page} of {data.totalPages} ({data.total} deliveries)
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1 text-xs text-slate-400 bg-slate-800 rounded-lg hover:bg-slate-700 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
              disabled={page >= data.totalPages}
              className="px-3 py-1 text-xs text-slate-400 bg-slate-800 rounded-lg hover:bg-slate-700 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Actions Dropdown Menu
// ============================================================================

function ActionsDropdown({
  onTest,
  onRotateSecret,
  onDelete,
  isTestLoading,
  isActive,
}: {
  onTest: () => void;
  onRotateSecret: () => void;
  onDelete: () => void;
  isTestLoading: boolean;
  isActive: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-700/50 rounded-lg transition-colors"
        title="More actions"
      >
        <DotsIcon className="w-5 h-5" />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-44 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-20 py-1">
          <button
            onClick={() => { onTest(); setIsOpen(false); }}
            disabled={isTestLoading || !isActive}
            className="w-full text-left px-3 py-2 text-sm text-slate-300 hover:bg-slate-700/50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isTestLoading ? (
              <span className="animate-spin inline-block w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full" />
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            )}
            Send Test Event
          </button>
          <button
            onClick={() => { onRotateSecret(); setIsOpen(false); }}
            className="w-full text-left px-3 py-2 text-sm text-slate-300 hover:bg-slate-700/50 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Rotate Secret
          </button>
          <div className="border-t border-slate-700/50 my-1" />
          <button
            onClick={() => { onDelete(); setIsOpen(false); }}
            className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-red-500/10 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// WebhookEndpointCard — Single endpoint card with improved UX
// ============================================================================

interface WebhookEndpointCardProps {
  endpoint: WebhookEndpoint;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleActive: () => void;
  onTest: () => void;
  onRotateSecret: () => void;
  onDelete: () => void;
  isTestLoading: boolean;
  testResult?: { success: boolean; deliveryId: string };
}

export function WebhookEndpointCard({
  endpoint,
  isExpanded,
  onToggleExpand,
  onToggleActive,
  onTest,
  onRotateSecret,
  onDelete,
  isTestLoading,
  testResult,
}: WebhookEndpointCardProps) {
  // Fetch recent deliveries for health indicator (only get page 1 with limit 5)
  const { data: deliveryData } = useQuery({
    queryKey: ['webhook-deliveries-health', endpoint.id],
    queryFn: () => api.webhooks.listDeliveries(endpoint.id, 1, 5),
    staleTime: 30000, // Cache for 30s
  });

  // Determine health status
  const getHealthIndicator = () => {
    if (!endpoint.isActive) return { color: 'bg-slate-500', label: 'Inactive' };
    if (!deliveryData || deliveryData.items.length === 0) {
      return { color: 'bg-slate-500', label: 'No deliveries yet' };
    }
    const recentItems = deliveryData.items;
    const hasFailures = recentItems.some((d: WebhookDelivery) => d.status === 'failed');
    const hasRetrying = recentItems.some((d: WebhookDelivery) => d.status === 'retrying');
    if (hasFailures) return { color: 'bg-red-500', label: 'Recent failures' };
    if (hasRetrying) return { color: 'bg-amber-500', label: 'Retrying' };
    return { color: 'bg-emerald-500', label: 'Healthy' };
  };

  const health = getHealthIndicator();

  // Mini delivery summary
  const getDeliverySummary = () => {
    if (!deliveryData || deliveryData.items.length === 0) return null;
    const latest = deliveryData.items[0];
    const timeAgo = getTimeAgo(new Date(latest.createdAt));
    return `Last delivery: ${timeAgo} — ${latest.status}`;
  };

  return (
    <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="p-3 sm:p-5">
        <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-3">
          <div className="flex-1 min-w-0">
            {/* Status + description + health */}
            <div className="flex items-center gap-3 mb-2">
              <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${health.color}`} title={health.label} />
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                    endpoint.isActive
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-600/20 text-slate-400 border border-slate-600/30'
                  }`}
                >
                  {endpoint.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              {endpoint.description && (
                <span className="text-sm text-slate-300 font-medium truncate">
                  {endpoint.description}
                </span>
              )}
            </div>

            {/* URL */}
            <div className="flex items-center gap-2 text-sm text-slate-400 font-mono bg-slate-900/50 rounded-lg px-3 py-2">
              <LinkIcon className="w-4 h-4 text-slate-500 flex-shrink-0" />
              <span className="truncate">{endpoint.url}</span>
            </div>

            {/* Events — human-readable */}
            <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-2 sm:mt-3">
              {endpoint.events.map((event) => (
                <span
                  key={event}
                  className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-purple-500/10 text-purple-400 border border-purple-500/20"
                >
                  {getEventTitle(event)}
                </span>
              ))}
            </div>

            {/* Mini delivery summary */}
            {getDeliverySummary() && (
              <p className="mt-2 text-xs text-slate-500">{getDeliverySummary()}</p>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {/* Toggle switch */}
            <button
              onClick={onToggleActive}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                endpoint.isActive ? 'bg-purple-500' : 'bg-slate-600'
              }`}
              title={endpoint.isActive ? 'Disable webhook' : 'Enable webhook'}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  endpoint.isActive ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>

            {/* Actions dropdown */}
            <ActionsDropdown
              onTest={onTest}
              onRotateSecret={onRotateSecret}
              onDelete={onDelete}
              isTestLoading={isTestLoading}
              isActive={endpoint.isActive}
            />
          </div>
        </div>

        {/* Test result toast */}
        {testResult && (
          <div
            className={`mt-3 px-3 py-2 rounded-lg text-xs ${
              testResult.success
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                : 'bg-red-500/10 text-red-400 border border-red-500/20'
            }`}
          >
            {testResult.success
              ? `Test event sent successfully (delivery: ${testResult.deliveryId.slice(0, 8)}...)`
              : 'Test event delivery failed'}
          </div>
        )}

        {/* Expand toggle */}
        <button
          onClick={onToggleExpand}
          className="mt-3 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300 transition-colors"
        >
          <ChevronIcon className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          {isExpanded ? 'Hide delivery log' : 'Show delivery log'}
        </button>
      </div>

      {/* Delivery log (expanded) */}
      {isExpanded && <DeliveryLog endpointId={endpoint.id} />}
    </div>
  );
}

// ============================================================================
// Helper
// ============================================================================

function getTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}
