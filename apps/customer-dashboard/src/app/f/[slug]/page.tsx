'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, FormFlow } from '@/lib/api';
import { FormFlowRenderer } from '@/components/form-flow-renderer';
import { Spinner } from '@/components/ui';

/**
 * Public Form Flow Page
 *
 * Renders a Form Flow built with the Form Flow Builder.
 * Accessible without authentication at /f/{slug}
 *
 * Form Flows are multi-stage conditional verification forms where:
 * - End-users input minimal data
 * - Workflows execute silently in chains
 * - Sections only appear when manual input is needed
 */
export default function PublicFormFlowPage() {
  const params = useParams();
  const slug = params.slug as string;

  // Fetch form flow by slug
  const {
    data: formFlow,
    isLoading,
    error,
  } = useQuery<FormFlow>({
    queryKey: ['form-flow-public', slug],
    queryFn: () => api.formFlows.getBySlug(slug),
    enabled: !!slug,
    retry: false,
  });

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <Spinner size="lg" />
          <p className="text-slate-400 mt-4">Loading form...</p>
        </div>
      </div>
    );
  }

  // Error state (form not found)
  if (error || !formFlow) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full">
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-8 text-center">
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-8 h-8 text-red-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-red-400 mb-2">
              Form Not Found
            </h2>
            <p className="text-slate-400">
              {error instanceof Error
                ? error.message
                : 'The form you are looking for does not exist or has been unpublished.'}
            </p>
          </div>

          {/* Footer */}
          <p className="text-center text-xs text-slate-500 mt-6">
            Powered by Salis Platform
          </p>
        </div>
      </div>
    );
  }

  // Check if form is published
  if (!formFlow.isPublished) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-8 text-center">
            <div className="w-16 h-16 bg-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-8 h-8 text-amber-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-amber-400 mb-2">
              Form Not Available
            </h2>
            <p className="text-slate-400">
              This form is currently not accepting submissions. Please check back
              later.
            </p>
          </div>

          {/* Footer */}
          <p className="text-center text-xs text-slate-500 mt-6">
            Powered by Salis Platform
          </p>
        </div>
      </div>
    );
  }

  // Render form flow
  return (
    <div className="min-h-screen bg-slate-900 py-12 px-4">
      <FormFlowRenderer formFlow={formFlow} />

      {/* Footer */}
      <p className="text-center text-xs text-slate-500 mt-8">
        Powered by Salis Platform
      </p>
    </div>
  );
}
