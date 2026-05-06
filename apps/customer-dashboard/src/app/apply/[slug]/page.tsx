'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { DynamicFormRenderer, FormResultDisplay } from '@/components/forms/DynamicFormRenderer';
import { Spinner } from '@/components/ui';
import {
  generatePlaceholder,
  validateFormData,
  ProviderFieldGroup,
} from '@/lib/form-utils';
import { InputField } from '@/lib/api';

/**
 * Form schema returned by the API
 */
interface FormSchema {
  workflowId: string;
  workflowName: string;
  workflowDescription?: string;
  endpointSlug: string;
  steps: Array<{
    stepId: string;
    stepName: string;
    providerCode: string;
    providerName: string;
    checkType: string;
    checkTypeName: string;
    fields: InputField[];
  }>;
  allFields: InputField[];
}

/**
 * Submission result from the API
 */
interface SubmissionResult {
  success: boolean;
  submissionId: string;
  verificationId?: string;
  status: string;
  decision?: 'approved' | 'denied' | 'review';
  riskScore?: number;
  message?: string;
  errors?: string[];
}

/**
 * Salis Apply — Public form page (no login required).
 *
 * Renders a dynamic form based on a workflow's input fields and submits
 * user data for verification. The component cycles through 5 visual states:
 *
 * 1. **Loading** — spinner while the form schema is fetched.
 * 2. **Error (no schema)** — "Form Not Found" card when the slug is invalid.
 * 3. **Form** — the editable form with grouped provider fields.
 * 4. **Submitting** — form is disabled with a processing spinner.
 * 5. **Result** — verification outcome (approved / denied / review).
 */
export default function ApplyPage() {
  const params = useParams();
  const slug = params.slug as string;

  // State
  const [schema, setSchema] = useState<FormSchema | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [sampleDataFilled, setSampleDataFilled] = useState(false);

  // Fetch form schema on mount
  useEffect(() => {
    const fetchSchema = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const response = await fetch(`/api/v1/apply/${slug}/schema`);
        const json = await response.json();

        if (!response.ok || json.message) {
          throw new Error(json.message || 'Workflow not found');
        }

        // Handle wrapped response from API Gateway
        const data = json.data || json;
        setSchema(data);
      } catch (err) {
        setError((err as Error).message || 'Failed to load form');
      } finally {
        setIsLoading(false);
      }
    };

    if (slug) {
      fetchSchema();
    }
  }, [slug]);

  // Convert schema steps to ProviderFieldGroups for grouped rendering
  const fieldGroups: ProviderFieldGroup[] = useMemo(() => {
    if (!schema?.steps) return [];

    return schema.steps.map((step) => ({
      providerCode: step.providerCode,
      providerName: step.providerName,
      stepId: step.stepId,
      stepName: step.stepName,
      checkType: step.checkType,
      checkTypeName: step.checkTypeName,
      fields: step.fields.map((f) => ({
        ...f,
        stepName: step.stepName,
        stepId: step.stepId,
        providerCode: step.providerCode,
        providerName: step.providerName,
        checkType: step.checkType,
        checkTypeName: step.checkTypeName,
      })),
    }));
  }, [schema]);

  // Get all unique fields for validation
  // If allFields is empty, derive from steps
  const allFields = useMemo(() => {
    if (schema?.allFields && schema.allFields.length > 0) {
      return schema.allFields;
    }
    // Fallback: derive fields from steps
    if (schema?.steps) {
      return schema.steps.flatMap((step) => step.fields || []);
    }
    return [];
  }, [schema]);

  // Handle field change
  const handleFieldChange = (name: string, value: string) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
    // Clear validation error when user types
    if (validationErrors[name]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  // Fill sample data
  const handleFillSample = () => {
    const sampleData: Record<string, string> = {};
    for (const field of allFields) {
      // Use placeholder or generate one, with a fallback default value
      const placeholder = field.placeholder || generatePlaceholder(field.name) || 'sample_value';
      sampleData[field.name] = placeholder;
    }
    setFormValues(sampleData);
    setValidationErrors({});
    // Show feedback
    setSampleDataFilled(true);
    setTimeout(() => setSampleDataFilled(false), 2000);
  };

  // Clear form
  const handleClear = () => {
    setFormValues({});
    setValidationErrors({});
    setResult(null);
  };

  // Submit form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate
    const validation = validateFormData(allFields, formValues);
    if (!validation.valid) {
      const errors: Record<string, string> = {};
      for (const field of allFields) {
        if (field.required && !formValues[field.name]?.trim()) {
          errors[field.name] = `${field.label} is required`;
        }
      }
      setValidationErrors(errors);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch(`/api/v1/apply/${slug}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          data: formValues,
          metadata: {
            referrer: document.referrer,
            source: 'salis_apply_form',
          },
        }),
      });

      const json = await response.json();
      // Handle wrapped response format { success, data, meta }
      const resultData = json.data || json;
      setResult(resultData);
    } catch (err) {
      setError((err as Error).message || 'Submission failed');
    } finally {
      setIsSubmitting(false);
    }
  };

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

  // Error state
  if (error && !schema) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full">
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
            <div className="w-12 h-12 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-red-400 text-2xl">!</span>
            </div>
            <h2 className="text-lg font-semibold text-red-400 mb-2">Form Not Found</h2>
            <p className="text-slate-400">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  // Result state
  if (result) {
    return (
      <div className="min-h-screen bg-slate-900 py-12 px-4">
        <div className="max-w-2xl mx-auto">
          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-slate-100">{schema?.workflowName}</h1>
            <p className="text-slate-400 mt-2">Verification Complete</p>
          </div>

          {/* Result */}
          <FormResultDisplay
            decision={result.decision}
            status={result.status}
            message={result.message}
            riskScore={result.riskScore}
          />

          {/* Error details */}
          {result.errors && result.errors.length > 0 && (
            <div className="mt-6 bg-red-500/10 border border-red-500/30 rounded-lg p-4">
              <p className="text-red-400 font-medium mb-2">Errors:</p>
              <ul className="list-disc list-inside text-red-300 text-sm space-y-1">
                {result.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Try again button */}
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={handleClear}
              className="px-6 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg transition-colors"
            >
              Submit Another Application
            </button>
          </div>

          {/* Submission ID */}
          {result.submissionId && (
            <p className="text-center text-xs text-slate-500 mt-4">
              Reference: {result.submissionId}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Form state
  return (
    <div className="min-h-screen bg-slate-900 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-100">{schema?.workflowName}</h1>
          {schema?.workflowDescription && (
            <p className="text-slate-400 mt-2">{schema.workflowDescription}</p>
          )}
        </div>

        {/* Form Card */}
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-6">
          {/* Form Header */}
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold text-slate-100">Application Information</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleClear}
                className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleFillSample}
                className={`text-xs transition-colors ${
                  sampleDataFilled
                    ? 'text-green-400'
                    : 'text-purple-400 hover:text-purple-300'
                }`}
              >
                {sampleDataFilled ? 'Sample data filled!' : 'Fill Sample Data'}
              </button>
            </div>
          </div>

          {/* Error Alert */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6">
              <p className="text-red-400">{error}</p>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit}>
            <DynamicFormRenderer
              fields={allFields}
              values={formValues}
              onChange={handleFieldChange}
              groupByProvider={true}
              groups={fieldGroups}
              disabled={isSubmitting}
              errors={validationErrors}
            />

            {/* Submit Button */}
            <div className="mt-8 flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting}
                className={`
                  px-8 py-3 rounded-lg font-medium
                  bg-purple-600 hover:bg-purple-500
                  text-white
                  disabled:opacity-50 disabled:cursor-not-allowed
                  transition-colors
                  flex items-center gap-2
                `}
              >
                {isSubmitting ? (
                  <>
                    <Spinner size="sm" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <span>Submit Application</span>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-slate-500 mt-6">
          Powered by Salis Platform
        </p>
      </div>
    </div>
  );
}
