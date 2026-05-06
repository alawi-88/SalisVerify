'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, WEBHOOK_EVENT_TYPES } from '@/lib/api';
import { WebhookEventPicker } from './WebhookEventPicker';

// ============================================================================
// Icons
// ============================================================================

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
    </svg>
  );
}

function ArrowLeftIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 17l-5-5m0 0l5-5m-5 5h12" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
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

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  );
}

// ============================================================================
// Step Indicator
// ============================================================================

function WizardSteps({ currentStep }: { currentStep: number }) {
  const steps = [
    { num: 1, label: 'Endpoint' },
    { num: 2, label: 'Events' },
    { num: 3, label: 'Secret' },
  ];

  return (
    <div className="flex items-center justify-center gap-2 mb-6">
      {steps.map((step, index) => (
        <div key={step.num} className="flex items-center">
          <div className="flex flex-col items-center">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-all ${
                step.num < currentStep
                  ? 'bg-purple-500 text-white'
                  : step.num === currentStep
                  ? 'bg-purple-500/20 text-purple-400 ring-2 ring-purple-500/50'
                  : 'bg-slate-700/50 text-slate-500'
              }`}
            >
              {step.num < currentStep ? (
                <CheckIcon className="w-4 h-4" />
              ) : (
                step.num
              )}
            </div>
            <span className={`mt-1.5 text-xs whitespace-nowrap ${
              step.num === currentStep ? 'text-purple-400' : 'text-slate-500'
            }`}>
              {step.label}
            </span>
          </div>
          {index < steps.length - 1 && (
            <div
              className={`w-12 h-0.5 mx-2 mb-5 ${
                step.num < currentStep ? 'bg-purple-500' : 'bg-slate-700/50'
              }`}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// CreateWebhookWizard — 3-step guided webhook setup
// ============================================================================

interface CreateWebhookWizardProps {
  onClose: () => void;
  onCreated: (result: { id: string; secret: string }) => void;
  initialEvents?: string[];
  contextMessage?: string; // e.g., "Set up notifications for your Premium Loan workflow"
}

export function CreateWebhookWizard({
  onClose,
  onCreated,
  initialEvents,
  contextMessage,
}: CreateWebhookWizardProps) {
  const [step, setStep] = useState(1);
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>(initialEvents || []);
  const [error, setError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const createMutation = useMutation({
    mutationFn: () =>
      api.webhooks.create({
        url,
        events: selectedEvents,
        description: description || undefined,
      }),
    onSuccess: (data) => {
      setCreatedSecret(data.secret);
      setStep(3);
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

  const selectAll = () => {
    setSelectedEvents([...WEBHOOK_EVENT_TYPES]);
  };

  const handleStep1Next = () => {
    setError(null);
    if (!url) {
      setError('Please enter an endpoint URL');
      return;
    }
    if (!url.startsWith('https://')) {
      setError('URL must start with https://');
      return;
    }
    setStep(2);
  };

  const handleStep2Create = () => {
    setError(null);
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

  const verificationCodeSnippet = `const crypto = require('crypto');

function verifyWebhook(payload, signature, secret) {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(payload))
    .digest('hex');
  return signature === \`sha256=\${expected}\`;
}

// In your webhook handler:
// const sig = req.headers['x-salis-signature'];
// const isValid = verifyWebhook(req.body, sig, YOUR_SECRET);`;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(verificationCodeSnippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleFinish = () => {
    if (createdSecret) {
      onCreated({ id: '', secret: createdSecret });
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-700/50">
          <h2 className="text-lg font-semibold text-white">
            {step === 3 ? 'Webhook Created!' : 'Set Up Webhook'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Steps indicator */}
        <div className="px-6 pt-4">
          <WizardSteps currentStep={step} />
          {contextMessage && step === 1 && (
            <div className="mb-4 px-3 py-2 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs text-blue-400">
              {contextMessage}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="px-6 pb-6 flex-1 overflow-y-auto">
          {/* ===== STEP 1: Endpoint URL ===== */}
          {step === 1 && (
            <div className="space-y-5">
              {/* Visual diagram */}
              <div className="flex items-center justify-center gap-3 py-4">
                <div className="flex items-center gap-2 px-3 py-2 bg-purple-500/10 border border-purple-500/30 rounded-lg">
                  <div className="w-6 h-6 rounded bg-purple-500/20 flex items-center justify-center">
                    <span className="text-xs font-bold text-purple-400">S</span>
                  </div>
                  <span className="text-sm text-purple-400 font-medium">Salis</span>
                </div>
                <div className="flex items-center gap-1 text-slate-600">
                  <span className="w-8 h-0.5 bg-slate-600" />
                  <ArrowRightIcon className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-2 px-3 py-2 bg-blue-500/10 border border-blue-500/30 rounded-lg">
                  <div className="w-6 h-6 rounded bg-blue-500/20 flex items-center justify-center">
                    <span className="text-xs font-bold text-blue-400">{'{}'}</span>
                  </div>
                  <span className="text-sm text-blue-400 font-medium">Your Server</span>
                </div>
              </div>

              <p className="text-sm text-slate-400 text-center">
                We&apos;ll send HTTP POST requests to your endpoint when events occur.
              </p>

              {/* URL input */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5">
                  Endpoint URL <span className="text-red-400">*</span>
                </label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://your-server.com/webhooks/salis"
                  className="w-full bg-slate-900/50 border border-slate-600/50 rounded-lg px-4 py-2.5 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 text-sm font-mono"
                  autoFocus
                />
                <p className="mt-1 text-xs text-slate-500">Must be HTTPS. We&apos;ll send POST requests with JSON payloads.</p>
              </div>

              {/* Description input */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5">
                  Label <span className="text-slate-500">(optional)</span>
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. CRM Integration, Slack Notifications"
                  className="w-full bg-slate-900/50 border border-slate-600/50 rounded-lg px-4 py-2.5 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 text-sm"
                />
              </div>

              {/* Error */}
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
                  {error}
                </div>
              )}

              {/* Navigation */}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleStep1Next}
                  className="btn btn-primary flex items-center gap-2"
                >
                  Choose Events
                  <ArrowRightIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ===== STEP 2: Choose Events ===== */}
          {step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-400">
                Choose which events should trigger a webhook to{' '}
                <code className="text-xs bg-slate-900/50 px-1.5 py-0.5 rounded text-purple-400 font-mono">
                  {url.length > 40 ? url.slice(0, 40) + '...' : url}
                </code>
              </p>

              <WebhookEventPicker
                selectedEvents={selectedEvents}
                onToggleEvent={toggleEvent}
                onSelectAll={selectAll}
              />

              {/* Error */}
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
                  {error}
                </div>
              )}

              {/* Navigation */}
              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => { setStep(1); setError(null); }}
                  className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
                >
                  <ArrowLeftIcon className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleStep2Create}
                  disabled={createMutation.isPending}
                  className="btn btn-primary"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create Webhook'}
                </button>
              </div>
            </div>
          )}

          {/* ===== STEP 3: Secret ===== */}
          {step === 3 && createdSecret && (
            <div className="space-y-5">
              <div className="flex items-center gap-3 p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl">
                <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0">
                  <CheckIcon className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-medium text-emerald-300">Webhook created successfully!</h3>
                  <p className="text-xs text-emerald-400/80">Your endpoint is ready to receive events.</p>
                </div>
              </div>

              {/* Secret */}
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <ShieldIcon className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-medium text-amber-300">Save your signing secret</h3>
                </div>
                <p className="text-xs text-amber-400/80 mb-3">
                  This is the only time you&apos;ll see this secret. Copy it now and store it securely.
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-slate-900/60 rounded-lg px-3 py-2 text-sm font-mono text-amber-300 select-all overflow-x-auto">
                    {createdSecret}
                  </code>
                  <button
                    onClick={handleCopySecret}
                    className="px-3 py-2 text-xs font-medium bg-amber-500/20 text-amber-300 rounded-lg hover:bg-amber-500/30 transition-colors flex items-center gap-1.5"
                  >
                    <CopyIcon className="w-3.5 h-3.5" />
                    {copiedSecret ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* Verification code snippet */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-medium text-slate-300">Verify signatures in your handler</h4>
                  <button
                    onClick={handleCopyCode}
                    className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1"
                  >
                    <CopyIcon className="w-3 h-3" />
                    {copiedCode ? 'Copied!' : 'Copy code'}
                  </button>
                </div>
                <pre className="p-3 bg-slate-950/80 rounded-lg text-xs text-slate-300 font-mono overflow-x-auto">
                  {verificationCodeSnippet}
                </pre>
              </div>

              {/* Finish */}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleFinish}
                  className="btn btn-primary"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
