'use client';

import { useRef, useState, useEffect } from 'react';
import { FormFlowField } from '@/lib/api';

interface InputPortProps {
  field: FormFlowField;
  sectionId: string;
  sectionName: string;
  isConnected?: boolean;
  connectedSource?: {
    sectionId: string;
    sectionName: string;
    fieldPath: string;
    sampleValue?: unknown;
  };
  onDrop: (data: {
    sourceSectionId: string;
    sourcePath: string;
    sampleValue: unknown;
  }) => void;
  onDisconnect: () => void;
  onPortPositionChange?: (fieldId: string, position: { x: number; y: number }) => void;
  positionUpdateTrigger?: number;
}

/**
 * InputPort - Droppable form field input
 *
 * Represents a form field that can receive a workflow response field
 * through drag-and-drop to create a mapping.
 */
export function InputPort({
  field,
  sectionId,
  sectionName,
  isConnected = false,
  connectedSource,
  onDrop,
  onDisconnect,
  onPortPositionChange,
  positionUpdateTrigger,
}: InputPortProps) {
  const portRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Report position function
  const reportPosition = () => {
    if (portRef.current && onPortPositionChange) {
      const rect = portRef.current.getBoundingClientRect();
      onPortPositionChange(field.id, {
        x: rect.left,
        y: rect.top + rect.height / 2,
      });
    }
  };

  // Report position on mount and when trigger changes
  useEffect(() => {
    reportPosition();
  }, [positionUpdateTrigger, field.id]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'link';
    setIsDragOver(true);
    // Report position during drag for better line tracking
    reportPosition();
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    try {
      const rawData = e.dataTransfer.getData('application/json');
      if (rawData) {
        const data = JSON.parse(rawData);
        if (data.type === 'workflow_field') {
          onDrop({
            sourceSectionId: data.sectionId,
            sourcePath: data.path,
            sampleValue: data.sampleValue,
          });
        }
      }
    } catch (err) {
      console.error('Failed to parse drop data:', err);
    }
  };

  return (
    <div
      ref={portRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onMouseEnter={reportPosition}
      className={`
        flex items-center gap-2 px-2 py-1.5 rounded-lg transition-all duration-200
        ${isDragOver
          ? 'bg-purple-500/30 border-2 border-purple-500 scale-105'
          : isConnected
            ? 'bg-purple-500/20 border border-purple-500/40'
            : 'bg-slate-800/50 border border-dashed border-slate-600 hover:border-slate-500'
        }
      `}
    >
      {/* Port indicator */}
      <div
        className={`
          w-3 h-3 rounded-full flex-shrink-0 transition-colors
          ${isDragOver
            ? 'bg-purple-400 ring-2 ring-purple-400/50 animate-pulse'
            : isConnected
              ? 'bg-purple-500 ring-2 ring-purple-500/30'
              : 'bg-slate-600'
          }
        `}
      />

      {/* Field info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-slate-200 truncate">
            {field.label}
          </span>
          <span className="text-[10px] text-slate-500">
            {field.type}
          </span>
          {field.required && (
            <span className="text-[10px] text-red-400">*</span>
          )}
        </div>

        {/* Connected source info */}
        {isConnected && connectedSource && (
          <div className="flex items-center gap-1 mt-0.5">
            <span className="text-[10px] text-purple-400 truncate">
              ← {connectedSource.fieldPath}
            </span>
          </div>
        )}

        {/* Drop hint when dragging */}
        {isDragOver && !isConnected && (
          <div className="text-[10px] text-purple-300 animate-pulse">
            Drop to connect
          </div>
        )}
      </div>

      {/* Disconnect button */}
      {isConnected && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDisconnect();
          }}
          className="p-1 text-slate-500 hover:text-red-400 hover:bg-red-400/10 rounded transition-colors"
          title="Remove mapping"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

export default InputPort;
