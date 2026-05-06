'use client';

import { useState, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Form, FormConfig, FormSection, FormFieldConfig, AvailableField, Workflow } from '@/lib/api';
import { AddElementsPanel } from './AddElementsPanel';
import { FormCanvas } from './FormCanvas';
import { FieldSettingsPanel } from './FieldSettingsPanel';
import { FieldCard } from './FieldCard';

interface FormBuilderProps {
  form: Form;
  workflows: Workflow[];
  availableFields: AvailableField[];
  onUpdate: (config: FormConfig) => void;
}

/**
 * FormBuilder - Main visual form builder component
 *
 * Layout:
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │ ADD ELEMENTS │     FORM CANVAS              │   PROPERTIES              │
 * │              │                              │                           │
 * │ ─ Fields ─   │  ┌─ Section ────────────┐    │   Field settings when     │
 * │ [+ Text    ] │  │ Draggable fields     │    │   a field is selected     │
 * │ [+ Number  ] │  └─────────────────────┘    │                           │
 * │ [+ Select  ] │  [+ Add Section]             │                           │
 * │              │                              │                           │
 * │ ─ Workflows ─│                              │                           │
 * │ Connected:   │                              │                           │
 * └──────────────┴──────────────────────────────┴───────────────────────────┘
 */
export function FormBuilder({
  form,
  workflows,
  availableFields,
  onUpdate,
}: FormBuilderProps) {
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draggedField, setDraggedField] = useState<FormFieldConfig | null>(null);

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Prevent accidental drags
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Get selected field
  const selectedField = selectedFieldId
    ? form.config.sections
        .flatMap((s) => s.fields)
        .find((f) => f.id === selectedFieldId)
    : null;

  // Get selected field's section
  const selectedFieldSection = selectedFieldId
    ? form.config.sections.find((s) =>
        s.fields.some((f) => f.id === selectedFieldId)
      )
    : null;

  // Handle drag start
  const handleDragStart = useCallback((event: DragStartEvent) => {
    const { active } = event;
    setActiveId(active.id as string);

    // Check if it's an existing field being dragged
    const field = form.config.sections
      .flatMap((s) => s.fields)
      .find((f) => f.id === active.id);

    if (field) {
      setDraggedField(field);
    }
  }, [form.config.sections]);

  // Handle drag end
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;

      setActiveId(null);
      setDraggedField(null);

      if (!over) return;

      const activeId = active.id as string;
      const overId = over.id as string;

      // Check if it's a new field being dropped from the palette
      if (activeId.startsWith('new-field-')) {
        // This is handled by the drop zone in FormCanvas
        return;
      }

      // Find which section the active field is in
      let activeSection: FormSection | undefined;
      let activeSectionIndex = -1;
      let activeFieldIndex = -1;

      form.config.sections.forEach((section, sIndex) => {
        const fIndex = section.fields.findIndex((f) => f.id === activeId);
        if (fIndex !== -1) {
          activeSection = section;
          activeSectionIndex = sIndex;
          activeFieldIndex = fIndex;
        }
      });

      if (!activeSection) return;

      // Check if dropping on a section
      if (overId.startsWith('section-')) {
        const targetSectionId = overId.replace('section-', '');
        const targetSectionIndex = form.config.sections.findIndex(
          (s) => s.id === targetSectionId
        );

        if (targetSectionIndex !== -1 && targetSectionIndex !== activeSectionIndex) {
          // Move field to another section
          const newSections = [...form.config.sections];
          const [movedField] = newSections[activeSectionIndex].fields.splice(
            activeFieldIndex,
            1
          );
          newSections[targetSectionIndex].fields.push(movedField);

          onUpdate({
            ...form.config,
            sections: newSections,
          });
        }
        return;
      }

      // Check if dropping on another field
      let overSection: FormSection | undefined;
      let overSectionIndex = -1;
      let overFieldIndex = -1;

      form.config.sections.forEach((section, sIndex) => {
        const fIndex = section.fields.findIndex((f) => f.id === overId);
        if (fIndex !== -1) {
          overSection = section;
          overSectionIndex = sIndex;
          overFieldIndex = fIndex;
        }
      });

      if (!overSection) return;

      // Same section - reorder
      if (activeSectionIndex === overSectionIndex) {
        const newSections = [...form.config.sections];
        newSections[activeSectionIndex].fields = arrayMove(
          newSections[activeSectionIndex].fields,
          activeFieldIndex,
          overFieldIndex
        );

        onUpdate({
          ...form.config,
          sections: newSections,
        });
      } else {
        // Different sections - move
        const newSections = [...form.config.sections];
        const [movedField] = newSections[activeSectionIndex].fields.splice(
          activeFieldIndex,
          1
        );
        newSections[overSectionIndex].fields.splice(overFieldIndex, 0, movedField);

        onUpdate({
          ...form.config,
          sections: newSections,
        });
      }
    },
    [form.config, onUpdate]
  );

  // Add a new field to a section
  const handleAddField = useCallback(
    (fieldType: FormFieldConfig['type'], sectionId?: string) => {
      const targetSectionId =
        sectionId || form.config.sections[0]?.id;

      if (!targetSectionId) return;

      const newField: FormFieldConfig = {
        id: crypto.randomUUID(),
        name: `field_${Date.now()}`,
        label: getDefaultLabel(fieldType),
        type: fieldType,
        required: false,
        bindings: [],
        placeholder: '',
        helpText: '',
      };

      // Add options for select type
      if (fieldType === 'select') {
        newField.options = [
          { value: 'option1', label: 'Option 1' },
          { value: 'option2', label: 'Option 2' },
        ];
      }

      const newSections = form.config.sections.map((section) => {
        if (section.id === targetSectionId) {
          return {
            ...section,
            fields: [...section.fields, newField],
          };
        }
        return section;
      });

      onUpdate({
        ...form.config,
        sections: newSections,
      });

      // Select the new field
      setSelectedFieldId(newField.id);
    },
    [form.config, onUpdate]
  );

  // Add a new section
  const handleAddSection = useCallback(() => {
    const newSection: FormSection = {
      id: crypto.randomUUID(),
      title: `Section ${form.config.sections.length + 1}`,
      description: '',
      order: form.config.sections.length,
      collapsible: false,
      fields: [],
    };

    onUpdate({
      ...form.config,
      sections: [...form.config.sections, newSection],
    });
  }, [form.config, onUpdate]);

  // Update a section
  const handleUpdateSection = useCallback(
    (sectionId: string, updates: Partial<FormSection>) => {
      const newSections = form.config.sections.map((section) => {
        if (section.id === sectionId) {
          return { ...section, ...updates };
        }
        return section;
      });

      onUpdate({
        ...form.config,
        sections: newSections,
      });
    },
    [form.config, onUpdate]
  );

  // Delete a section
  const handleDeleteSection = useCallback(
    (sectionId: string) => {
      const newSections = form.config.sections.filter((s) => s.id !== sectionId);

      // Ensure at least one section remains
      if (newSections.length === 0) {
        newSections.push({
          id: crypto.randomUUID(),
          title: 'Form Fields',
          description: '',
          order: 0,
          collapsible: false,
          fields: [],
        });
      }

      onUpdate({
        ...form.config,
        sections: newSections,
      });

      // Clear selection if selected field was in deleted section
      if (selectedFieldSection?.id === sectionId) {
        setSelectedFieldId(null);
      }
    },
    [form.config, onUpdate, selectedFieldSection]
  );

  // Update a field
  const handleUpdateField = useCallback(
    (fieldId: string, updates: Partial<FormFieldConfig>) => {
      const newSections = form.config.sections.map((section) => ({
        ...section,
        fields: section.fields.map((field) => {
          if (field.id === fieldId) {
            return { ...field, ...updates };
          }
          return field;
        }),
      }));

      onUpdate({
        ...form.config,
        sections: newSections,
      });
    },
    [form.config, onUpdate]
  );

  // Delete a field
  const handleDeleteField = useCallback(
    (fieldId: string) => {
      const newSections = form.config.sections.map((section) => ({
        ...section,
        fields: section.fields.filter((f) => f.id !== fieldId),
      }));

      onUpdate({
        ...form.config,
        sections: newSections,
      });

      if (selectedFieldId === fieldId) {
        setSelectedFieldId(null);
      }
    },
    [form.config, onUpdate, selectedFieldId]
  );

  // Duplicate a field
  const handleDuplicateField = useCallback(
    (fieldId: string) => {
      let fieldToDuplicate: FormFieldConfig | undefined;
      let sectionIndex = -1;
      let fieldIndex = -1;

      form.config.sections.forEach((section, sIdx) => {
        const fIdx = section.fields.findIndex((f) => f.id === fieldId);
        if (fIdx !== -1) {
          fieldToDuplicate = section.fields[fIdx];
          sectionIndex = sIdx;
          fieldIndex = fIdx;
        }
      });

      if (!fieldToDuplicate || sectionIndex === -1) return;

      const newField: FormFieldConfig = {
        ...fieldToDuplicate,
        id: crypto.randomUUID(),
        name: `${fieldToDuplicate.name}_copy`,
        label: `${fieldToDuplicate.label} (Copy)`,
      };

      const newSections = [...form.config.sections];
      newSections[sectionIndex].fields.splice(fieldIndex + 1, 0, newField);

      onUpdate({
        ...form.config,
        sections: newSections,
      });

      setSelectedFieldId(newField.id);
    },
    [form.config, onUpdate]
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-4 h-[calc(100vh-300px)] min-h-[500px]">
        {/* Left Panel - Add Elements */}
        <div className="w-64 flex-shrink-0">
          <AddElementsPanel
            workflows={workflows}
            connectedWorkflows={form.config.workflows}
            onAddField={handleAddField}
            onAddSection={handleAddSection}
          />
        </div>

        {/* Center - Form Canvas */}
        <div className="flex-1 overflow-auto">
          <FormCanvas
            sections={form.config.sections}
            selectedFieldId={selectedFieldId}
            onSelectField={setSelectedFieldId}
            onUpdateSection={handleUpdateSection}
            onDeleteSection={handleDeleteSection}
            onAddField={handleAddField}
            onDeleteField={handleDeleteField}
            onDuplicateField={handleDuplicateField}
          />
        </div>

        {/* Right Panel - Field Settings */}
        <div className="w-80 flex-shrink-0">
          <FieldSettingsPanel
            field={selectedField || null}
            sectionId={selectedFieldSection?.id || null}
            availableFields={availableFields}
            allFields={form.config.sections.flatMap((s) => s.fields)}
            onUpdate={handleUpdateField}
            onClose={() => setSelectedFieldId(null)}
          />
        </div>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeId && draggedField ? (
          <div className="opacity-80">
            <FieldCard
              field={draggedField}
              isSelected={false}
              onSelect={() => {}}
              onDelete={() => {}}
              onDuplicate={() => {}}
              isDragging
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

// Helper function to get default label for field type
function getDefaultLabel(type: FormFieldConfig['type']): string {
  const labels: Record<FormFieldConfig['type'], string> = {
    text: 'Text Field',
    number: 'Number Field',
    date: 'Date Field',
    select: 'Select Field',
    checkbox: 'Checkbox',
    textarea: 'Text Area',
    email: 'Email',
    phone: 'Phone Number',
  };
  return labels[type] || 'New Field';
}
