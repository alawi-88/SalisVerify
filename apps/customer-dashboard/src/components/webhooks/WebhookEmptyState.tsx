'use client';

// ============================================================================
// Icons
// ============================================================================

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
    </svg>
  );
}

// ============================================================================
// WebhookEmptyState — Rich onboarding for first-time webhook setup
// ============================================================================

interface WebhookEmptyStateProps {
  onSetup: () => void;
}

export function WebhookEmptyState({ onSetup }: WebhookEmptyStateProps) {
  return (
    <div className="text-center py-16 max-w-2xl mx-auto">
      {/* Flow diagram */}
      <div className="flex items-center justify-center gap-2 mb-8">
        {/* Step 1: Workflow */}
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center mb-2">
            <svg className="w-7 h-7 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
          </div>
          <span className="text-xs text-slate-500">Verification runs</span>
        </div>

        <ArrowRightIcon className="w-5 h-5 text-slate-600 mb-6" />

        {/* Step 2: Salis processes */}
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center mb-2">
            <svg className="w-7 h-7 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
          </div>
          <span className="text-xs text-slate-500">Salis processes</span>
        </div>

        <ArrowRightIcon className="w-5 h-5 text-slate-600 mb-6" />

        {/* Step 3: Webhook fires */}
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-2">
            <svg className="w-7 h-7 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <span className="text-xs text-slate-500">Webhook fires</span>
        </div>

        <ArrowRightIcon className="w-5 h-5 text-slate-600 mb-6" />

        {/* Step 4: Your server */}
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-2">
            <svg className="w-7 h-7 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2m-2-4h.01M17 16h.01" />
            </svg>
          </div>
          <span className="text-xs text-slate-500">Your server receives</span>
        </div>
      </div>

      {/* Title & description */}
      <h3 className="text-xl font-semibold text-slate-200 mb-3">
        Get notified when verifications complete
      </h3>
      <p className="text-slate-400 mb-6 max-w-md mx-auto">
        Webhooks send real-time HTTP notifications to your server so you can automate your workflow — no polling needed.
      </p>

      {/* Benefits */}
      <div className="grid grid-cols-3 gap-4 mb-8 max-w-lg mx-auto">
        <div className="text-center">
          <div className="text-2xl mb-1">&#9889;</div>
          <p className="text-xs text-slate-400">Real-time<br />notifications</p>
        </div>
        <div className="text-center">
          <div className="text-2xl mb-1">&#9881;</div>
          <p className="text-xs text-slate-400">Automate your<br />workflows</p>
        </div>
        <div className="text-center">
          <div className="text-2xl mb-1">&#128274;</div>
          <p className="text-xs text-slate-400">Signed with<br />HMAC-SHA256</p>
        </div>
      </div>

      {/* CTA */}
      <button
        onClick={onSetup}
        className="btn btn-primary text-base px-6 py-3"
      >
        <PlusIcon className="w-5 h-5 mr-2" />
        Set Up Your First Webhook
      </button>
    </div>
  );
}
