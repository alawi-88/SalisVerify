'use client';

import { useState, useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  FormFlow,
  FormFlowSection,
  FormFlowSubmissionResponse,
  api,
} from '@/lib/api';
import { SectionRenderer } from './SectionRenderer';
import { ExecutionStatus } from './ExecutionStatus';
import { ResultDisplay } from './ResultDisplay';
import { Spinner } from '@/components/ui';

interface FormFlowRendererProps {
  formFlow: FormFlow;
}

type FlowStatus = 'idle' | 'submitting' | 'executing' | 'completed' | 'failed' | 'pending';

/**
 * FormFlowRenderer - Main public form flow renderer
 *
 * Handles the complete flow:
 * 1. Start submission
 * 2. Show current visible section
 * 3. Submit section data
 * 4. Show loading during workflow execution
 * 5. Show next section or result
 */
export function FormFlowRenderer({ formFlow }: FormFlowRendererProps) {
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [currentSection, setCurrentSection] = useState<FormFlowSection | null>(null);
  const [flowStatus, setFlowStatus] = useState<FlowStatus>('idle');
  const [result, setResult] = useState<{
    decision: 'verified' | 'denied' | 'review';
    message?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  // Find the initial section
  const initialSection = formFlow.sections.find(
    (s) => s.trigger.type === 'initial' && s.sectionType === 'visible'
  );

  // Start submission mutation
  const startSubmission = useMutation({
    mutationFn: () => api.formFlows.startSubmission(formFlow.id),
    onSuccess: (response: FormFlowSubmissionResponse) => {
      // Handle both response formats: { submissionId } or { id }
      const subId = response.submissionId || (response as unknown as { id: string }).id;
      setSubmissionId(subId);
      setFlowStatus('idle');

      // Find the current section to display
      if (response.nextSection) {
        const section = formFlow.sections.find((s) => s.id === response.nextSection!.id);
        setCurrentSection(section || null);
      } else if (response.result) {
        setResult(response.result);
        setFlowStatus(
          response.result.decision === 'verified'
            ? 'completed'
            : response.result.decision === 'review'
            ? 'pending'
            : 'failed'
        );
      } else {
        // No nextSection in response - find the current section from response or use initial
        const currentSectionId = (response as unknown as { currentSectionId?: string }).currentSectionId;
        if (currentSectionId) {
          const section = formFlow.sections.find((s) => s.id === currentSectionId);
          setCurrentSection(section || initialSection || null);
        } else {
          setCurrentSection(initialSection || null);
        }
      }
    },
    onError: (err: Error) => {
      setError(err.message);
      setFlowStatus('failed');
    },
  });

  // Submit section mutation
  const submitSection = useMutation({
    mutationFn: ({ sectionId, data }: { sectionId: string; data: Record<string, unknown> }) =>
      api.formFlows.submitSection(submissionId!, sectionId, data),
    onSuccess: (response: FormFlowSubmissionResponse) => {
      setFlowStatus('idle');

      // Check if we have a result (flow completed)
      if (response.result) {
        setResult(response.result);
        setFlowStatus(
          response.result.decision === 'verified'
            ? 'completed'
            : response.result.decision === 'review'
            ? 'pending'
            : 'failed'
        );
        setCurrentSection(null);
      }
      // Check if we have a next section
      else if (response.nextSection) {
        if (response.nextSection.isVisible) {
          const section = formFlow.sections.find((s) => s.id === response.nextSection!.id);
          setCurrentSection(section || null);
          // Reset form data for new section
          setFormData({});
        } else {
          // Silent section - show executing status
          setFlowStatus('executing');
          // The server will process the silent section and return the next step
        }
      }
    },
    onError: (err: Error) => {
      setError(err.message);
      setFlowStatus('failed');
    },
  });

  // Handle flow start
  const handleStart = useCallback(() => {
    if (!initialSection) {
      setError('This form flow has no initial section configured.');
      return;
    }
    // Don't set currentSection here - let onSuccess handle it after we have a submissionId
    startSubmission.mutate();
  }, [initialSection, startSubmission]);

  // Handle section submission
  const handleSubmitSection = useCallback(
    (sectionId: string, data: Record<string, unknown>) => {
      if (!submissionId) {
        setError('Submission not started');
        return;
      }

      setFlowStatus('executing');
      setFormData((prev) => ({ ...prev, ...data }));
      submitSection.mutate({ sectionId, data });
    },
    [submissionId, submitSection]
  );

  // Handle field change
  const handleFieldChange = useCallback((fieldName: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [fieldName]: value }));
  }, []);

  // Render start screen
  if (flowStatus === 'idle' && !currentSection && !submissionId) {
    return (
      <div className="max-w-lg mx-auto p-6">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-100 mb-2">{formFlow.name}</h1>
          {formFlow.description && (
            <p className="text-slate-400">{formFlow.description}</p>
          )}
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-6 text-center">
          <p className="text-slate-400 mb-6">
            Click the button below to start the verification process.
          </p>
          <button
            onClick={handleStart}
            disabled={startSubmission.isPending}
            className="px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            {startSubmission.isPending ? (
              <span className="flex items-center gap-2">
                <Spinner size="sm" />
                Starting...
              </span>
            ) : (
              'Start Verification'
            )}
          </button>
        </div>
      </div>
    );
  }

  // Render executing status
  if (flowStatus === 'executing' || flowStatus === 'submitting') {
    return (
      <div className="max-w-lg mx-auto p-6">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-100 mb-2">{formFlow.name}</h1>
        </div>
        <ExecutionStatus message="Processing your information..." />
      </div>
    );
  }

  // Render result
  if (result && (flowStatus === 'completed' || flowStatus === 'failed' || flowStatus === 'pending')) {
    return (
      <div className="max-w-lg mx-auto p-6">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-100 mb-2">{formFlow.name}</h1>
        </div>
        <ResultDisplay
          decision={result.decision}
          message={result.message}
          settings={formFlow.settings}
        />
      </div>
    );
  }

  // Render error
  if (error && flowStatus === 'failed') {
    return (
      <div className="max-w-lg mx-auto p-6">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-100 mb-2">{formFlow.name}</h1>
        </div>
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
          <svg className="w-12 h-12 mx-auto text-red-400 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h2 className="text-lg font-semibold text-red-400 mb-2">Something went wrong</h2>
          <p className="text-slate-400 text-sm mb-4">{error}</p>
          <button
            onClick={() => {
              setError(null);
              setFlowStatus('idle');
              setSubmissionId(null);
              setCurrentSection(null);
            }}
            className="text-purple-400 hover:text-purple-300 text-sm"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  // Render current section
  if (currentSection) {
    return (
      <div className="max-w-lg mx-auto p-6">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-100 mb-2">{formFlow.name}</h1>
        </div>

        <SectionRenderer
          section={currentSection}
          formData={formData}
          onFieldChange={handleFieldChange}
          onSubmit={(data) => handleSubmitSection(currentSection.id, data)}
          isSubmitting={submitSection.isPending}
        />
      </div>
    );
  }

  // Fallback
  return (
    <div className="max-w-lg mx-auto p-6">
      <div className="text-center">
        <Spinner size="lg" />
      </div>
    </div>
  );
}
