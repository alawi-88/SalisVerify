'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, WebhookEndpoint, WEBHOOK_EVENT_TYPES } from '@/lib/api';
import { WebhookEndpointCard } from '@/components/webhooks/WebhookEndpointCard';
import { CreateWebhookWizard } from '@/components/webhooks/CreateWebhookWizard';
import { WebhookEmptyState } from '@/components/webhooks/WebhookEmptyState';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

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

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  );
}

// ============================================================================
// Secret Banner (shown after creation or rotation)
// ============================================================================

function SecretBanner({ secret, onDismiss }: { secret: string; onDismiss: () => void }) {
  const [copied, setCopied] = useState(false);

  const copySecret = () => {
    navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mb-6 bg-amber-500/10 border border-amber-500/30 rounded-xl p-5">
      <div className="flex items-start gap-3">
        <ShieldIcon className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <h3 className="text-sm font-medium text-amber-300 mb-1">
            Save your signing secret
          </h3>
          <p className="text-xs text-amber-400/80 mb-3">
            This is the only time you&apos;ll see this secret. Copy it now and store it securely.
            Use it to verify webhook signatures.
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <code className="flex-1 min-w-0 bg-slate-900/60 rounded-lg px-3 py-2 text-sm font-mono text-amber-300 select-all break-all">
              {secret}
            </code>
            <button
              onClick={copySecret}
              className="px-3 py-2 text-xs font-medium bg-amber-500/20 text-amber-300 rounded-lg hover:bg-amber-500/30 transition-colors"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
        <button onClick={onDismiss} className="text-amber-400/50 hover:text-amber-400">
          <XIcon className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// Inner page component (uses useSearchParams)
// ============================================================================

function WebhooksPageInner() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [showWizard, setShowWizard] = useState(false);
  const [selectedEndpoint, setSelectedEndpoint] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<{ id: string; secret: string } | null>(null);
  const [initialEvents, setInitialEvents] = useState<string[] | undefined>(undefined);
  const [contextMessage, setContextMessage] = useState<string | undefined>(undefined);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // URL-driven setup
  useEffect(() => {
    const setup = searchParams.get('setup');
    const events = searchParams.get('events');
    const from = searchParams.get('from');
    const name = searchParams.get('name');

    if (setup === 'true') {
      setShowWizard(true);
    }
    if (events) {
      const eventList = events.split(',').filter((e) => WEBHOOK_EVENT_TYPES.includes(e as any));
      if (eventList.length > 0) {
        setInitialEvents(eventList);
      }
    }
    if (from && name) {
      setContextMessage(`Set up notifications for your ${name} ${from}`);
    }
  }, [searchParams]);

  // Fetch webhook endpoints
  const { data: endpoints, isLoading, error } = useQuery({
    queryKey: ['webhooks'],
    queryFn: api.webhooks.list,
  });

  // Delete endpoint mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.webhooks.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });

  // Toggle active mutation
  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.webhooks.update(id, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });

  // Test endpoint mutation
  const testMutation = useMutation({
    mutationFn: (id: string) => api.webhooks.test(id),
  });

  // Rotate secret mutation
  const rotateMutation = useMutation({
    mutationFn: (id: string) => api.webhooks.rotateSecret(id),
    onSuccess: (data) => {
      setNewSecret(data);
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });

  const handleOpenWizard = () => {
    setInitialEvents(undefined);
    setContextMessage(undefined);
    setShowWizard(true);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">Webhooks</h1>
          <p className="text-sm text-slate-400 mt-1">
            Receive real-time notifications when verifications complete or decisions change.
          </p>
        </div>
        {endpoints && endpoints.length > 0 && (
          <button
            onClick={handleOpenWizard}
            className="btn btn-primary"
          >
            <PlusIcon className="w-4 h-4 mr-2" />
            Add Endpoint
          </button>
        )}
      </div>

      {/* Secret display banner (after create or rotate) */}
      {newSecret && (
        <SecretBanner
          secret={newSecret.secret}
          onDismiss={() => setNewSecret(null)}
        />
      )}

      {/* Loading state */}
      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-red-400">
          Failed to load webhooks: {(error as Error).message}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && endpoints?.length === 0 && (
        <WebhookEmptyState onSetup={handleOpenWizard} />
      )}

      {/* Endpoints list */}
      {endpoints && endpoints.length > 0 && (
        <div className="space-y-4">
          {endpoints.map((endpoint: WebhookEndpoint) => (
            <WebhookEndpointCard
              key={endpoint.id}
              endpoint={endpoint}
              isExpanded={selectedEndpoint === endpoint.id}
              onToggleExpand={() =>
                setSelectedEndpoint(selectedEndpoint === endpoint.id ? null : endpoint.id)
              }
              onToggleActive={() =>
                toggleMutation.mutate({ id: endpoint.id, isActive: !endpoint.isActive })
              }
              onTest={() => testMutation.mutate(endpoint.id)}
              onRotateSecret={() => rotateMutation.mutate(endpoint.id)}
              onDelete={() => setDeleteConfirm(endpoint.id)}
              isTestLoading={testMutation.isPending && testMutation.variables === endpoint.id}
              testResult={testMutation.data && testMutation.variables === endpoint.id ? testMutation.data : undefined}
            />
          ))}
        </div>
      )}

      {/* Create Wizard */}
      {showWizard && (
        <CreateWebhookWizard
          onClose={() => {
            setShowWizard(false);
            setInitialEvents(undefined);
            setContextMessage(undefined);
          }}
          onCreated={(result) => {
            setNewSecret({ id: result.id, secret: result.secret });
            setShowWizard(false);
            setInitialEvents(undefined);
            setContextMessage(undefined);
            queryClient.invalidateQueries({ queryKey: ['webhooks'] });
          }}
          initialEvents={initialEvents}
          contextMessage={contextMessage}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!deleteConfirm}
        title="Delete Webhook Endpoint"
        message="Are you sure you want to delete this webhook endpoint? This action cannot be undone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          if (deleteConfirm) deleteMutation.mutate(deleteConfirm);
          setDeleteConfirm(null);
        }}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
}

// ============================================================================
// Page wrapper (Suspense boundary for useSearchParams)
// ============================================================================

export default function WebhooksPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 max-w-6xl mx-auto">
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
          </div>
        </div>
      }
    >
      <WebhooksPageInner />
    </Suspense>
  );
}
