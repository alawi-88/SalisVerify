'use client';

import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { FormSection, FormFieldConfig } from '@/lib/api';
import { SortableFieldCard } from './FieldCard';

interface SectionCardProps {
  section: FormSection;
  isFirst: boolean;
  isLast: boolean;
  selectedFieldId: string | null;
  onSelectField: (fieldId: string | null) => void;
  onUpdate: (updates: Partial<FormSection>) => void;
  onDelete: () => void;
  onAddField: (type: FormFieldConfig['type']) => void;
  onDeleteField: (fieldId: string) => void;
  onDuplicateField: (fieldId: string) => void;
}

/**
 * SectionCard - Collapsible section container for fields
 *
 * Features:
 * - Editable title
 * - Collapsible content
 * - Drop zone for receiving fields
 * - Sortable fields within
 */
export function SectionCard({
  section,
  isFirst,
  isLast,
  selectedFieldId,
  onSelectField,
  onUpdate,
  onDelete,
  onAddField,
  onDeleteField,
  onDuplicateField,
}: SectionCardProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Droppable for receiving fields
  const { setNodeRef, isOver } = useDroppable({
    id: `section-${section.id}`,
  });

  const handleTitleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsEditingTitle(false);
  };

  const handleTitleBlur = () => {
    setIsEditingTitle(false);
  };

  return (
    <div
      className={`glass-card overflow-hidden transition-all ${
        isOver ? 'ring-2 ring-purple-500/50' : ''
      }`}
    >
      {/* Section Header */}
      <div className="flex items-center justify-between px-2 sm:px-4 py-2 sm:py-3 border-b border-slate-700/50 bg-slate-800/30">
        <div className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0">
          {/* Collapse Toggle */}
          {section.collapsible && (
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="p-1 text-slate-400 hover:text-slate-300 transition-colors"
            >
              <svg
                className={`w-4 h-4 transition-transform ${isCollapsed ? '' : 'rotate-90'}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}

          {/* Title */}
          {isEditingTitle ? (
            <form onSubmit={handleTitleSubmit} className="flex-1">
              <input
                type="text"
                value={section.title}
                onChange={(e) => onUpdate({ title: e.target.value })}
                onBlur={handleTitleBlur}
                autoFocus
                className="w-full px-2 py-1 text-slate-100 bg-slate-700 border border-slate-600 rounded focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              />
            </form>
          ) : (
            <h3
              className="text-slate-100 font-medium cursor-pointer hover:text-purple-400 transition-colors truncate"
              onClick={() => setIsEditingTitle(true)}
              title="Click to edit"
            >
              {section.title}
            </h3>
          )}

          {/* Field Count */}
          <span className="text-xs text-slate-500 bg-slate-800 px-2 py-0.5 rounded">
            {section.fields.length} field{section.fields.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Collapsible Toggle */}
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={section.collapsible}
              onChange={(e) => onUpdate({ collapsible: e.target.checked })}
              className="w-3 h-3 rounded border-slate-600 text-purple-500 focus:ring-purple-500/50 bg-slate-800"
            />
            Collapsible
          </label>

          {/* Delete Button */}
          {showDeleteConfirm ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Delete?</span>
              <button
                onClick={onDelete}
                className="px-2 py-1 text-xs text-red-400 hover:text-red-300"
              >
                Yes
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-2 py-1 text-xs text-slate-400 hover:text-slate-300"
              >
                No
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="p-1 text-slate-500 hover:text-red-400 transition-colors"
              title="Delete section"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Section Description */}
      {section.description && !isCollapsed && (
        <div className="px-4 py-2 bg-slate-800/20 border-b border-slate-700/30">
          <p className="text-sm text-slate-400">{section.description}</p>
        </div>
      )}

      {/* Section Content */}
      {!isCollapsed && (
        <div ref={setNodeRef} className="p-4 min-h-[100px]">
          {section.fields.length === 0 ? (
            <div className="text-center py-8 border-2 border-dashed border-slate-700 rounded-lg">
              <p className="text-slate-500 text-sm mb-3">No fields in this section</p>
              <div className="flex justify-center gap-2">
                <button
                  onClick={() => onAddField('text')}
                  className="px-3 py-1.5 text-xs text-purple-400 border border-purple-500/50 rounded hover:bg-purple-500/10 transition-colors"
                >
                  + Add Text Field
                </button>
              </div>
            </div>
          ) : (
            <SortableContext
              items={section.fields.map((f) => f.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {section.fields.map((field) => (
                  <SortableFieldCard
                    key={field.id}
                    field={field}
                    isSelected={selectedFieldId === field.id}
                    onSelect={() => onSelectField(field.id)}
                    onDelete={() => onDeleteField(field.id)}
                    onDuplicate={() => onDuplicateField(field.id)}
                  />
                ))}
              </div>
            </SortableContext>
          )}

          {/* Add Field Button */}
          {section.fields.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-700/30">
              <button
                onClick={() => onAddField('text')}
                className="w-full py-2 text-sm text-slate-400 border border-dashed border-slate-700 rounded-lg hover:text-purple-400 hover:border-purple-500/50 transition-colors"
              >
                + Add Field
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
