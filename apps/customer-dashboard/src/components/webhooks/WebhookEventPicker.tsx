'use client';

import { useState } from 'react';
import { WEBHOOK_EVENT_TYPES } from '@/lib/api';

// ============================================================================
// Rich event details — human-readable descriptions, categories, sample payloads
// ============================================================================

export interface WebhookEventDetail {
  key: string;
  title: string;
  category: 'Outcome' | 'Lifecycle' | 'Admin Action';
  description: string;
  when: string;
  payloadPreview: Record<string, unknown>;
}

export const WEBHOOK_EVENT_DETAILS: Record<string, WebhookEventDetail> = {
  'verification.completed': {
    key: 'verification.completed',
    title: 'Verification Completed',
    category: 'Lifecycle',
    description: 'Fires when a verification finishes processing, regardless of the outcome.',
    when: 'After all workflow steps execute and a final decision is reached.',
    payloadPreview: {
      type: 'verification.completed',
      created: '2025-01-15T10:30:00Z',
      data: {
        object: {
          id: 'ver_abc123',
          status: 'completed',
          decision: 'approved',
          workflowId: 'wf_xyz789',
          completedAt: '2025-01-15T10:30:00Z',
        },
      },
    },
  },
  'verification.approved': {
    key: 'verification.approved',
    title: 'Verification Approved',
    category: 'Outcome',
    description: 'Fires when a verification receives an "approved" decision.',
    when: 'After decision rules evaluate and the final outcome is approval.',
    payloadPreview: {
      type: 'verification.approved',
      created: '2025-01-15T10:30:00Z',
      data: {
        object: {
          id: 'ver_abc123',
          status: 'completed',
          decision: 'approved',
          workflowId: 'wf_xyz789',
        },
      },
    },
  },
  'verification.denied': {
    key: 'verification.denied',
    title: 'Verification Denied',
    category: 'Outcome',
    description: 'Fires when a verification receives a "denied" decision.',
    when: 'After decision rules evaluate and the final outcome is denial.',
    payloadPreview: {
      type: 'verification.denied',
      created: '2025-01-15T10:30:00Z',
      data: {
        object: {
          id: 'ver_abc123',
          status: 'completed',
          decision: 'denied',
          workflowId: 'wf_xyz789',
          denialReasons: ['failed_identity_check'],
        },
      },
    },
  },
  'verification.review_required': {
    key: 'verification.review_required',
    title: 'Review Required',
    category: 'Outcome',
    description: 'Fires when a verification needs manual review before a final decision.',
    when: 'When decision rules flag the verification for human review.',
    payloadPreview: {
      type: 'verification.review_required',
      created: '2025-01-15T10:30:00Z',
      data: {
        object: {
          id: 'ver_abc123',
          status: 'review',
          decision: 'review',
          workflowId: 'wf_xyz789',
        },
      },
    },
  },
  'verification.decision_overridden': {
    key: 'verification.decision_overridden',
    title: 'Decision Overridden',
    category: 'Admin Action',
    description: 'Fires when a reviewer manually overrides an automated decision.',
    when: 'When an admin changes a verification from review/denied to approved (or vice versa).',
    payloadPreview: {
      type: 'verification.decision_overridden',
      created: '2025-01-15T10:30:00Z',
      data: {
        object: {
          id: 'ver_abc123',
          status: 'completed',
          decision: 'approved',
          originalDecision: 'denied',
          overriddenBy: 'user@company.com',
          overrideReason: 'Manual document review passed',
        },
      },
    },
  },
};

/** Get the human-readable title for an event type. */
export function getEventTitle(event: string): string {
  return WEBHOOK_EVENT_DETAILS[event]?.title || event;
}

/** Get the category badge color for an event category. */
function getCategoryColor(category: string): string {
  switch (category) {
    case 'Outcome':
      return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
    case 'Lifecycle':
      return 'bg-green-500/20 text-green-400 border-green-500/30';
    case 'Admin Action':
      return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
    default:
      return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
  }
}

// ============================================================================
// WebhookEventPicker — Reusable event type selector with rich descriptions
// ============================================================================

interface WebhookEventPickerProps {
  selectedEvents: string[];
  onToggleEvent: (event: string) => void;
  onSelectAll?: () => void;
  compact?: boolean; // compact mode for inline quick setup
}

export function WebhookEventPicker({
  selectedEvents,
  onToggleEvent,
  onSelectAll,
  compact = false,
}: WebhookEventPickerProps) {
  const [expandedPayload, setExpandedPayload] = useState<string | null>(null);

  // Group events by category
  const outcomeEvents = WEBHOOK_EVENT_TYPES.filter(
    (e) => WEBHOOK_EVENT_DETAILS[e]?.category === 'Outcome'
  );
  const lifecycleEvents = WEBHOOK_EVENT_TYPES.filter(
    (e) => WEBHOOK_EVENT_DETAILS[e]?.category === 'Lifecycle'
  );
  const adminEvents = WEBHOOK_EVENT_TYPES.filter(
    (e) => WEBHOOK_EVENT_DETAILS[e]?.category === 'Admin Action'
  );

  const renderEventCard = (event: string) => {
    const detail = WEBHOOK_EVENT_DETAILS[event];
    if (!detail) return null;

    const isSelected = selectedEvents.includes(event);
    const isPayloadExpanded = expandedPayload === event;

    return (
      <label
        key={event}
        className={`block p-3 rounded-lg border cursor-pointer transition-all ${
          isSelected
            ? 'bg-purple-500/10 border-purple-500/40 ring-1 ring-purple-500/20'
            : 'bg-slate-900/30 border-slate-700/30 hover:border-slate-600/50'
        }`}
      >
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleEvent(event)}
            className="mt-0.5 rounded border-slate-600 bg-slate-800 text-purple-500 focus:ring-purple-500/50"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-medium text-slate-200">{detail.title}</span>
              {!compact && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${getCategoryColor(
                    detail.category
                  )}`}
                >
                  {detail.category}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">{detail.description}</p>
            {!compact && (
              <p className="text-xs text-slate-500 mt-1">
                <span className="font-medium">When:</span> {detail.when}
              </p>
            )}

            {/* Expandable payload preview */}
            {!compact && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setExpandedPayload(isPayloadExpanded ? null : event);
                }}
                className="mt-2 text-xs text-purple-400 hover:text-purple-300 transition-colors"
              >
                {isPayloadExpanded ? 'Hide sample payload' : 'View sample payload'}
              </button>
            )}
            {isPayloadExpanded && (
              <pre className="mt-2 p-3 bg-slate-950/80 rounded-lg text-xs text-slate-300 font-mono overflow-x-auto max-h-48">
                {JSON.stringify(detail.payloadPreview, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </label>
    );
  };

  const renderGroup = (title: string, events: readonly string[]) => {
    if (events.length === 0) return null;
    return (
      <div>
        <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
          {title}
        </h4>
        <div className="space-y-2">{events.map(renderEventCard)}</div>
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <label className="text-sm font-medium text-slate-300">
          Events {!compact && <span className="text-red-400">*</span>}
        </label>
        {onSelectAll && (
          <button
            type="button"
            onClick={onSelectAll}
            className="text-xs text-purple-400 hover:text-purple-300"
          >
            Select all
          </button>
        )}
      </div>

      {compact ? (
        // Compact mode — flat list, no categories
        <div className="space-y-2">
          {WEBHOOK_EVENT_TYPES.map(renderEventCard)}
        </div>
      ) : (
        // Full mode — grouped by category
        <div className="space-y-4">
          {renderGroup('Verification Outcomes', outcomeEvents)}
          {renderGroup('Lifecycle', lifecycleEvents)}
          {renderGroup('Admin Actions', adminEvents)}
        </div>
      )}
    </div>
  );
}
