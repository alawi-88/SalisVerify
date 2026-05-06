'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, WebhookEndpoint, WEBHOOK_EVENT_TYPES } from '@/lib/api';
import Link from 'next/link';
import { getEventTitle } from './WebhookEventPicker';
import { WebhookEventPicker } from './WebhookEventPicker';

// ============================================================================
// Icons
// ============================================================================

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
    </svg>
  );
}

function ExternalLinkIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  );
}

function CheckCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

// ============================================================================
// WebhookQuickSetup — Lightweight panel for contextual webhook config
// ============================================================================

interface WebhookQuickSetupProps {
  context?: 'workflow' | 'form-flow';
  contextName?: string;
}

export function WebhookQuickSetup({ context, contextName }: WebhookQuickSetupProps) {
  const queryClient = useQueryClient();
  const [showInlineForm, setShowInlineForm] = useState(false);
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    'verification.completed',
    'verification.approved',
    'verification.denied',
  ]);
  const [error, setError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Fetch existing endpoints
  const { data: endpoints, isLoading } = useQuery({
    queryKey: ['webhooks'],
    queryFn: api.webhooks.list,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.webhooks.create({
        url,
        events: selectedEvents,
        description: description || undefined,
      }),
    onSuccess: (data) => {
      setCreatedSecret(data.secret);
      setShowInlineForm(false);
      setUrl('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
    },
    onError: (err) => {
      setError((err as Error).message);
    },
  });

  const toggleEvent = (event: string) => {
    setSelectedEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    );
  };

  const handleCreate = () => {
    setError(null);
    if (!url) {
      setError('Please enter an endpoint URL');
      return;
    }
    if (!url.startsWith('https://')) {
      setError('URL must start with https://');
      return;
    }
    if (selectedEvents.length === 0) {
      setError('Select at least one event type');
      return;
    }
    createMutation.mutate();
  };

  const handleCopySecret = () => {
    if (createdSecret) {
      navigator.clipboard.writeText(createdSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    }
  };

  const activeEndpoints = endpoints?.filter((e: WebhookEndpoint) => e.isActive) || [];

  return (
    <div className="space-y-6">
      {/* Context explanation */}
      <div className="glass-card">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-1">Webhook Notifications</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Webhooks send real-time HTTP POST requests to your server when verifications are processed.
              {context === 'workflow' && (
                <span> Events from all workflows in your account are sent to the same webhook endpoints.</span>
              )}
            </p>
            {context === 'workflow' && (
              <p className="text-xs text-slate-500 mt-1">
                <span className="font-medium text-slate-400">Tip:</span> Filter events by <code className="text-purple-400 bg-slate-900/50 px-1 rounded">workflowId</code> in your server-side handler to process only events from specific workflows.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Secret banner (shown after creation) */}
      {createdSecret && (
        <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl">
          <div className="flex items-center gap-2 mb-2">
            <svg className="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <h4 className="text-sm font-medium text-amber-300">Save your signing secret</h4>
          </div>
          <p className="text-xs text-amber-400/80 mb-2">Copy this now — it won&apos;t be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-slate-900/60 rounded-lg px-3 py-2 text-xs font-mono text-amber-300 select-all overflow-x-auto">
              {createdSecret}
            </code>
            <button
              onClick={handleCopySecret}
              className="px-3 py-2 text-xs font-medium bg-amber-500/20 text-amber-300 rounded-lg hover:bg-amber-500/30"
            >
              {copiedSecret ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <button
            onClick={() => setCreatedSecret(null)}
            className="mt-2 text-xs text-amber-400/60 hover:text-amber-400"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Existing endpoints */}
      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500" />
        </div>
      ) : activeEndpoints.length > 0 ? (
        <div>
          <h4 className="text-sm font-medium text-slate-300 mb-3">
            Active Webhook Endpoints ({activeEndpoints.length})
          </h4>
          <div className="space-y-2">
            {activeEndpoints.map((endpoint: WebhookEndpoint) => (
              <div
                key={endpoint.id}
                className="p-3 bg-slate-900/30 border border-slate-700/30 rounded-lg"
              >
                <div className="flex items-center gap-2 mb-1">
                  <CheckCircleIcon className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span className="text-sm text-slate-300 font-mono truncate">{endpoint.url}</span>
                </div>
                {endpoint.description && (
                  <p className="text-xs text-slate-500 ml-6 mb-1">{endpoint.description}</p>
                )}
                <div className="flex flex-wrap gap-1.5 ml-6">
                  {endpoint.events.map((event) => (
                    <span
                      key={event}
                      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-purple-500/10 text-purple-400"
                    >
                      {getEventTitle(event)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-center py-6 bg-slate-900/30 border border-slate-700/30 border-dashed rounded-xl">
          <p className="text-sm text-slate-400 mb-1">No webhook endpoints configured yet</p>
          <p className="text-xs text-slate-500">Create one below to start receiving notifications</p>
        </div>
      )}

      {/* Inline quick-add form */}
      {showInlineForm ? (
        <div className="p-4 bg-slate-900/30 border border-purple-500/30 rounded-xl space-y-4">
          <h4 className="text-sm font-semibold text-slate-200">Quick Add Webhook</h4>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Endpoint URL <span className="text-red-400">*</span>
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://your-server.com/webhooks/salis"
              className="w-full bg-slate-900/50 border border-slate-600/50 rounded-lg px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 text-sm font-mono"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Label <span className="text-slate-500">(optional)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. CRM Integration"
              className="w-full bg-slate-900/50 border border-slate-600/50 rounded-lg px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 text-sm"
            />
          </div>

          <WebhookEventPicker
            selectedEvents={selectedEvents}
            onToggleEvent={toggleEvent}
            compact
          />

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              onClick={() => { setShowInlineForm(false); setError(null); }}
              className="text-sm text-slate-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={createMutation.isPending}
              className="btn btn-primary text-sm"
            >
              {createMutation.isPending ? 'Creating...' : 'Create Webhook'}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowInlineForm(true)}
          className="w-full flex items-center justify-center gap-2 p-3 border border-dashed border-slate-600 rounded-xl text-sm text-slate-400 hover:text-purple-400 hover:border-purple-500/50 transition-colors"
        >
          <PlusIcon className="w-4 h-4" />
          Add Webhook Endpoint
        </button>
      )}

      {/* Link to full webhooks page */}
      <div className="text-center">
        <Link
          href="/webhooks"
          className="inline-flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 transition-colors"
        >
          <ExternalLinkIcon className="w-3.5 h-3.5" />
          Manage all webhooks
        </Link>
      </div>
    </div>
  );
}
