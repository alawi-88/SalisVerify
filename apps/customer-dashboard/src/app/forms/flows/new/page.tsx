'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { api, CreateFormFlowInput, FormFlowSection } from '@/lib/api';
import { Spinner, useToast } from '@/components/ui';

/**
 * Create New Form Flow Page
 *
 * Simple form to create a new form flow with name and slug.
 * After creation, redirects to the flow editor.
 */
export default function NewFormFlowPage() {
  const router = useRouter();
  const { addToast } = useToast();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');

  // Create form flow mutation
  const createFormFlow = useMutation({
    mutationFn: (data: CreateFormFlowInput) => api.formFlows.create(data),
    onSuccess: (formFlow) => {
      addToast({
        type: 'success',
        message: `Form flow "${formFlow.name}" created successfully`,
      });
      router.push(`/forms/flows/${formFlow.id}`);
    },
    onError: (error: Error) => {
      addToast({
        type: 'error',
        message: `Failed to create form flow: ${error.message}`,
      });
    },
  });

  // Generate slug from name
  const handleNameChange = (newName: string) => {
    setName(newName);
    // Auto-generate slug from name if slug hasn't been manually edited
    const generatedSlug = newName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    setSlug(generatedSlug);
  };

  // Handle form submission
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim() || !slug.trim()) {
      addToast({
        type: 'error',
        message: 'Name and slug are required',
      });
      return;
    }

    // Create initial section
    const initialSection: FormFlowSection = {
      id: `section-${Date.now()}`,
      name: 'Initial Input',
      description: 'Enter your information to begin the verification process.',
      order: 0,
      sectionType: 'visible',
      trigger: { type: 'initial' },
      fields: [],
      branches: {
        onVerified: { type: 'success' },
        onDenied: { type: 'failure' },
        onReview: { type: 'pending' },
        onError: { type: 'failure' },
      },
    };

    createFormFlow.mutate({
      name: name.trim(),
      slug: slug.trim(),
      description: description.trim() || undefined,
      sections: [initialSection],
      settings: {
        showProgressSteps: false,
        successMessage: 'Verification completed successfully!',
        failureMessage: 'Verification could not be completed. Please try again or contact support.',
        pendingMessage: 'Your submission is under review. We will notify you once it has been processed.',
      },
    });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          href="/forms"
          className="text-slate-400 hover:text-slate-300 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Create Form Flow</h1>
          <p className="text-slate-400 mt-1">
            Set up a new multi-stage verification flow with conditional branching.
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="glass-card space-y-6">
        {/* Name */}
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-slate-300 mb-2">
            Flow Name <span className="text-red-400">*</span>
          </label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="e.g., Business Verification"
            className="w-full px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            required
          />
          <p className="text-slate-500 text-xs mt-1">
            A descriptive name for this verification flow.
          </p>
        </div>

        {/* Slug */}
        <div>
          <label htmlFor="slug" className="block text-sm font-medium text-slate-300 mb-2">
            URL Slug <span className="text-red-400">*</span>
          </label>
          <div className="flex items-center gap-2">
            <span className="text-slate-500 text-sm">/ff/</span>
            <input
              id="slug"
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder="business-verification"
              className="flex-1 px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              required
            />
          </div>
          <p className="text-slate-500 text-xs mt-1">
            The public URL where users will access this flow. Only lowercase letters, numbers, and hyphens.
          </p>
        </div>

        {/* Description */}
        <div>
          <label htmlFor="description" className="block text-sm font-medium text-slate-300 mb-2">
            Description
          </label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what this verification flow does..."
            rows={3}
            className="w-full px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
          />
        </div>

        {/* Info Box */}
        <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-4">
          <h4 className="text-purple-300 font-medium text-sm mb-2">What happens next?</h4>
          <ul className="text-slate-400 text-sm space-y-1">
            <li className="flex items-start gap-2">
              <span className="text-purple-400 mt-0.5">1.</span>
              You'll be taken to the Flow Builder to design your sections
            </li>
            <li className="flex items-start gap-2">
              <span className="text-purple-400 mt-0.5">2.</span>
              Add fields, connect workflows, and configure branching logic
            </li>
            <li className="flex items-start gap-2">
              <span className="text-purple-400 mt-0.5">3.</span>
              Publish when ready to make the form flow publicly accessible
            </li>
          </ul>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-700/50">
          <Link
            href="/forms"
            className="px-4 py-2 text-slate-400 hover:text-slate-300 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={createFormFlow.isPending || !name.trim() || !slug.trim()}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {createFormFlow.isPending ? (
              <span className="flex items-center gap-2">
                <Spinner size="sm" />
                Creating...
              </span>
            ) : (
              'Create Form Flow'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
