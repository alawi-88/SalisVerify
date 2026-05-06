'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FormFieldConfig } from '@/lib/api';

interface FieldCardProps {
  field: FormFieldConfig;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  isDragging?: boolean;
}

/**
 * FieldCard - Individual field card in the canvas
 *
 * Shows:
 * - Field type icon
 * - Label and name
 * - Required indicator
 * - Binding status
 * - Actions (delete, duplicate)
 */
export function FieldCard({
  field,
  isSelected,
  onSelect,
  onDelete,
  onDuplicate,
  isDragging = false,
}: FieldCardProps) {
  // Get field type icon and color
  const { icon, color } = getFieldTypeInfo(field.type);
  const hasBindings = field.bindings && field.bindings.length > 0;
  const hasVisibility = field.visibilityRules && field.visibilityRules.conditions.length > 0;

  return (
    <div
      onClick={onSelect}
      className={`group flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-lg border cursor-pointer transition-all ${
        isSelected
          ? 'bg-purple-500/10 border-purple-500/50 ring-1 ring-purple-500/30'
          : 'bg-slate-800/30 border-slate-700 hover:border-slate-600'
      } ${isDragging ? 'shadow-lg shadow-purple-500/20' : ''}`}
    >
      {/* Drag Handle */}
      <div className="flex-shrink-0 cursor-grab active:cursor-grabbing text-slate-500 hover:text-slate-400">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
        </svg>
      </div>

      {/* Field Type Icon */}
      <div className={`flex-shrink-0 w-6 h-6 sm:w-8 sm:h-8 rounded flex items-center justify-center ${color}`}>
        {icon}
      </div>

      {/* Field Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-slate-100 font-medium truncate">{field.label}</span>
          {field.required && (
            <span className="text-red-400 text-xs">*</span>
          )}
          {hasBindings && (
            <span className="px-1.5 py-0.5 text-xs rounded bg-green-500/20 text-green-400" title="Has bindings">
              <svg className="w-3 h-3 inline" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
            </span>
          )}
          {hasVisibility && (
            <span className="px-1.5 py-0.5 text-xs rounded bg-amber-500/20 text-amber-400" title="Has visibility rules">
              <svg className="w-3 h-3 inline" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 truncate">
          {getFieldTypeLabel(field.type)} • {field.name}
        </p>
      </div>

      {/* Actions */}
      <div className="flex-shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDuplicate();
          }}
          className="p-1.5 text-slate-500 hover:text-purple-400 transition-colors"
          title="Duplicate field"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="p-1.5 text-slate-500 hover:text-red-400 transition-colors"
          title="Delete field"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/**
 * SortableFieldCard - Wrapper that makes FieldCard sortable
 */
export function SortableFieldCard(props: FieldCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.field.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <FieldCard {...props} isDragging={isDragging} />
    </div>
  );
}

// Helper functions
function getFieldTypeInfo(type: FormFieldConfig['type']): {
  icon: React.ReactNode;
  color: string;
} {
  const types: Record<FormFieldConfig['type'], { icon: React.ReactNode; color: string }> = {
    text: {
      color: 'bg-blue-500/20 text-blue-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
        </svg>
      ),
    },
    number: {
      color: 'bg-green-500/20 text-green-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14" />
        </svg>
      ),
    },
    email: {
      color: 'bg-purple-500/20 text-purple-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
    phone: {
      color: 'bg-cyan-500/20 text-cyan-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
        </svg>
      ),
    },
    date: {
      color: 'bg-orange-500/20 text-orange-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    select: {
      color: 'bg-pink-500/20 text-pink-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
        </svg>
      ),
    },
    checkbox: {
      color: 'bg-emerald-500/20 text-emerald-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    textarea: {
      color: 'bg-indigo-500/20 text-indigo-400',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
      ),
    },
  };

  return types[type] || types.text;
}

function getFieldTypeLabel(type: FormFieldConfig['type']): string {
  const labels: Record<FormFieldConfig['type'], string> = {
    text: 'Text',
    number: 'Number',
    email: 'Email',
    phone: 'Phone',
    date: 'Date',
    select: 'Dropdown',
    checkbox: 'Checkbox',
    textarea: 'Text Area',
  };
  return labels[type] || type;
}
