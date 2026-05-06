'use client';

import { FormFlowSettings } from '@/lib/api';

interface ResultDisplayProps {
  decision: 'verified' | 'denied' | 'review';
  message?: string;
  settings: FormFlowSettings;
}

/**
 * ResultDisplay - Shows the final result of the form flow
 */
export function ResultDisplay({ decision, message, settings }: ResultDisplayProps) {
  // Get display config based on decision
  const getDisplayConfig = () => {
    switch (decision) {
      case 'verified':
        return {
          icon: (
            <svg className="w-16 h-16 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ),
          title: 'Verified',
          message: message || settings.successMessage || 'Your verification was successful!',
          bgClass: 'bg-green-500/10 border-green-500/30',
          textClass: 'text-green-400',
        };
      case 'denied':
        return {
          icon: (
            <svg className="w-16 h-16 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ),
          title: 'Not Verified',
          message: message || settings.failureMessage || 'Verification could not be completed.',
          bgClass: 'bg-red-500/10 border-red-500/30',
          textClass: 'text-red-400',
        };
      case 'review':
        return {
          icon: (
            <svg className="w-16 h-16 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ),
          title: 'Under Review',
          message: message || settings.pendingMessage || 'Your submission is being reviewed. We will notify you once complete.',
          bgClass: 'bg-amber-500/10 border-amber-500/30',
          textClass: 'text-amber-400',
        };
    }
  };

  const config = getDisplayConfig();

  return (
    <div className={`${config.bgClass} border rounded-lg p-8`}>
      <div className="text-center">
        {/* Icon */}
        <div className="flex justify-center mb-4">{config.icon}</div>

        {/* Title */}
        <h2 className={`text-xl font-semibold ${config.textClass} mb-3`}>
          {config.title}
        </h2>

        {/* Message */}
        <p className="text-slate-400">{config.message}</p>

        {/* Additional info for pending/review */}
        {decision === 'review' && (
          <div className="mt-6 p-4 bg-slate-800/50 rounded-lg">
            <p className="text-slate-500 text-sm">
              You will receive an email notification once your submission has been reviewed.
            </p>
          </div>
        )}

        {/* Action buttons based on result */}
        <div className="mt-8">
          {decision === 'verified' && (
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2 text-sm text-slate-400 hover:text-slate-300 transition-colors"
            >
              Start New Verification
            </button>
          )}
          {decision === 'denied' && (
            <div className="space-y-3">
              <button
                onClick={() => window.location.reload()}
                className="px-6 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg transition-colors"
              >
                Try Again
              </button>
              <p className="text-slate-500 text-xs">
                If you believe this is an error, please contact support.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
