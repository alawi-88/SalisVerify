'use client';

import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { FormSection, FormFieldConfig } from '@/lib/api';
import { SectionCard } from './SectionCard';
import { SortableFieldCard } from './FieldCard';

interface FormCanvasProps {
  sections: FormSection[];
  selectedFieldId: string | null;
  onSelectField: (fieldId: string | null) => void;
  onUpdateSection: (sectionId: string, updates: Partial<FormSection>) => void;
  onDeleteSection: (sectionId: string) => void;
  onAddField: (type: FormFieldConfig['type'], sectionId?: string) => void;
  onDeleteField: (fieldId: string) => void;
  onDuplicateField: (fieldId: string) => void;
}

/**
 * FormCanvas - Central area where sections and fields are displayed
 *
 * Features:
 * - Sections with collapsible headers
 * - Sortable fields within sections
 * - Drop zones for moving fields between sections
 */
export function FormCanvas({
  sections,
  selectedFieldId,
  onSelectField,
  onUpdateSection,
  onDeleteSection,
  onAddField,
  onDeleteField,
  onDuplicateField,
}: FormCanvasProps) {
  return (
    <div className="space-y-4 pb-8">
      {sections.length === 0 ? (
        <div className="glass-card text-center py-12">
          <svg
            className="w-12 h-12 mx-auto text-slate-600 mb-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          <p className="text-slate-400 mb-4">No sections yet</p>
          <p className="text-sm text-slate-500">
            Click "Add Section" in the left panel to get started
          </p>
        </div>
      ) : (
        sections.map((section, index) => (
          <SectionCard
            key={section.id}
            section={section}
            isFirst={index === 0}
            isLast={index === sections.length - 1}
            selectedFieldId={selectedFieldId}
            onSelectField={onSelectField}
            onUpdate={(updates) => onUpdateSection(section.id, updates)}
            onDelete={() => onDeleteSection(section.id)}
            onAddField={(type) => onAddField(type, section.id)}
            onDeleteField={onDeleteField}
            onDuplicateField={onDuplicateField}
          />
        ))
      )}

      {/* Empty canvas prompt */}
      {sections.length > 0 &&
        sections.every((s) => s.fields.length === 0) && (
          <div className="text-center py-8 border-2 border-dashed border-slate-700 rounded-lg">
            <p className="text-slate-500 text-sm">
              Click a field type in the left panel to add it to your form
            </p>
          </div>
        )}
    </div>
  );
}

/**
 * SectionDropZone - Drop zone for a section (for moving fields between sections)
 */
export function SectionDropZone({
  sectionId,
  children,
}: {
  sectionId: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `section-${sectionId}`,
  });

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[100px] rounded-lg transition-colors ${
        isOver ? 'bg-purple-500/10 border-2 border-dashed border-purple-500/50' : ''
      }`}
    >
      {children}
    </div>
  );
}
