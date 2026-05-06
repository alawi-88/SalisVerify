'use client';

import { useState, useMemo } from 'react';
import { SchemaNode, buildSchemaTree, searchSchemaTree, findLeafNodes } from '../utils/schema-utils';
import { SchemaTreeNode } from './SchemaTreeNode';

interface ResponseSchemaTreeProps {
  data: Record<string, unknown>;
  title?: string;
  onSelectField?: (path: string, sampleValue: unknown) => void;
  selectedPath?: string;
  isDraggable?: boolean;
  onDragStart?: (node: SchemaNode) => void;
  onDragEnd?: () => void;
  showSearch?: boolean;
  emptyMessage?: string;
}

/**
 * ResponseSchemaTree - Displays workflow response as an expandable tree
 *
 * Features:
 * - Builds schema tree from raw response data
 * - Search/filter functionality
 * - Expandable/collapsible nested structure
 * - Field selection for mapping
 * - Drag-and-drop support
 */
export function ResponseSchemaTree({
  data,
  title = 'Response Fields',
  onSelectField,
  selectedPath,
  isDraggable = false,
  onDragStart,
  onDragEnd,
  showSearch = true,
  emptyMessage = 'No fields available',
}: ResponseSchemaTreeProps) {
  const [searchQuery, setSearchQuery] = useState('');

  // Build schema tree from data
  const schemaTree = useMemo(() => buildSchemaTree(data), [data]);

  // Filter tree if searching
  const displayNodes = useMemo(() => {
    if (!searchQuery.trim()) return schemaTree;
    return searchSchemaTree(schemaTree, searchQuery);
  }, [schemaTree, searchQuery]);

  // Count total selectable fields
  const leafCount = useMemo(() => findLeafNodes(schemaTree).length, [schemaTree]);

  const handleSelect = (node: SchemaNode) => {
    if (onSelectField) {
      onSelectField(node.path, node.value);
    }
  };

  if (!data || Object.keys(data).length === 0) {
    return (
      <div className="p-4 text-center text-sm text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700/50">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-300">{title}</span>
          <span className="text-xs text-slate-500 px-1.5 py-0.5 bg-slate-800 rounded">
            {leafCount} fields
          </span>
        </div>
      </div>

      {/* Search */}
      {showSearch && (
        <div className="p-2 border-b border-slate-700/50">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search fields..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-800/50 border border-slate-700 rounded text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-colors"
            />
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tree */}
      <div className="flex-1 overflow-y-auto p-2">
        {displayNodes.length > 0 ? (
          <div className="space-y-0.5">
            {displayNodes.map((node, index) => (
              <SchemaTreeNode
                key={node.path || index}
                node={node}
                depth={0}
                onSelect={handleSelect}
                selectedPath={selectedPath}
                isDraggable={isDraggable}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
              />
            ))}
          </div>
        ) : searchQuery ? (
          <div className="text-center py-4">
            <p className="text-sm text-slate-500">No fields match "{searchQuery}"</p>
            <button
              onClick={() => setSearchQuery('')}
              className="text-xs text-purple-400 hover:text-purple-300 mt-1"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="text-center py-4 text-sm text-slate-500">
            {emptyMessage}
          </div>
        )}
      </div>

      {/* Help Text */}
      {isDraggable && (
        <div className="px-3 py-2 border-t border-slate-700/50 bg-slate-800/30">
          <p className="text-xs text-slate-500">
            Drag a field to map it to a form input, or click to select.
          </p>
        </div>
      )}
    </div>
  );
}

export default ResponseSchemaTree;
