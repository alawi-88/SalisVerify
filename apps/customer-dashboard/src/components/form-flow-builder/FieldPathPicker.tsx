'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';

interface FieldPathPickerProps {
  /** The current field path value */
  value: string;
  /** Callback when the field path changes */
  onChange: (path: string) => void;
  /** Sample data to extract field paths from */
  sampleData?: Record<string, unknown> | null;
  /** Enrichment output keys (prefixes for field paths) */
  enrichmentKeys?: string[];
  /** Placeholder text for the input */
  placeholder?: string;
  /** Additional CSS classes */
  className?: string;
  /** Whether the input is disabled */
  disabled?: boolean;
}

interface FieldInfo {
  path: string;
  value: unknown;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null';
  depth: number;
}

/**
 * Extract all field paths from a nested object
 */
function extractFieldPaths(
  data: unknown,
  prefix: string = '',
  depth: number = 0,
  maxDepth: number = 5
): FieldInfo[] {
  const fields: FieldInfo[] = [];

  if (depth > maxDepth) return fields;

  if (data === null) {
    if (prefix) {
      fields.push({ path: prefix, value: null, type: 'null', depth });
    }
    return fields;
  }

  if (Array.isArray(data)) {
    if (prefix) {
      fields.push({ path: prefix, value: `[${data.length} items]`, type: 'array', depth });
    }
    // Also add first element's fields for arrays
    if (data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
      const arrayItemFields = extractFieldPaths(data[0], `${prefix}[0]`, depth + 1, maxDepth);
      fields.push(...arrayItemFields);
    }
    return fields;
  }

  if (typeof data === 'object') {
    if (prefix) {
      fields.push({ path: prefix, value: '{...}', type: 'object', depth });
    }
    for (const [key, value] of Object.entries(data)) {
      const fieldPath = prefix ? `${prefix}.${key}` : key;
      const nestedFields = extractFieldPaths(value, fieldPath, depth + 1, maxDepth);
      fields.push(...nestedFields);
    }
    return fields;
  }

  // Primitive types
  if (prefix) {
    const fieldType =
      typeof data === 'string' ? 'string' :
      typeof data === 'number' ? 'number' :
      typeof data === 'boolean' ? 'boolean' : 'string';
    fields.push({ path: prefix, value: data, type: fieldType, depth });
  }

  return fields;
}

/**
 * FieldPathPicker - Visual field path selector with autocomplete
 *
 * Provides a text input with dropdown showing available field paths
 * extracted from sample data. Supports filtering/searching and
 * click-to-select functionality.
 */
export function FieldPathPicker({
  value,
  onChange,
  sampleData,
  enrichmentKeys = [],
  placeholder = 'Select or type field path...',
  className = '',
  disabled = false,
}: FieldPathPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Extract all available field paths from sample data, grouped by source
  const { allFieldPaths, groupedPaths } = useMemo(() => {
    if (!sampleData) return { allFieldPaths: [], groupedPaths: new Map<string, FieldInfo[]>() };

    const grouped = new Map<string, FieldInfo[]>();
    const all: FieldInfo[] = [];

    // If enrichmentKeys are provided, extract paths for each key separately
    if (enrichmentKeys.length > 0) {
      for (const key of enrichmentKeys) {
        const keyData = (sampleData as Record<string, unknown>)[key];
        if (keyData !== undefined) {
          const paths = extractFieldPaths(keyData, key);
          grouped.set(key, paths);
          all.push(...paths);
        }
      }
    } else {
      // Otherwise extract paths directly
      const paths = extractFieldPaths(sampleData, '');
      grouped.set('', paths);
      all.push(...paths);
    }

    return { allFieldPaths: all, groupedPaths: grouped };
  }, [sampleData, enrichmentKeys]);

  // Filter paths based on search term, maintaining grouping
  const filteredGroupedPaths = useMemo(() => {
    const filtered = new Map<string, FieldInfo[]>();

    groupedPaths.forEach((paths, key) => {
      if (!searchTerm) {
        filtered.set(key, paths);
      } else {
        const lowerSearch = searchTerm.toLowerCase();
        const matchingPaths = paths.filter((field) =>
          field.path.toLowerCase().includes(lowerSearch)
        );
        if (matchingPaths.length > 0) {
          filtered.set(key, matchingPaths);
        }
      }
    });

    return filtered;
  }, [groupedPaths, searchTerm]);

  // Get total filtered count
  const filteredCount = useMemo(() => {
    let count = 0;
    filteredGroupedPaths.forEach((paths) => {
      count += paths.length;
    });
    return count;
  }, [filteredGroupedPaths]);

  // Get source group label and icon
  const getSourceGroupLabel = (key: string): { label: string; icon: string } => {
    if (key === 'input') {
      return { label: '📝 Form Input', icon: '📝' };
    }
    // It's an enrichment output
    return { label: `🔗 ${key}`, icon: '🔗' };
  };

  // Filter paths based on search term (flat list for backwards compatibility)
  const filteredPaths = useMemo(() => {
    if (!searchTerm) return allFieldPaths;
    const lowerSearch = searchTerm.toLowerCase();
    return allFieldPaths.filter((field) =>
      field.path.toLowerCase().includes(lowerSearch)
    );
  }, [allFieldPaths, searchTerm]);

  // Check if we have multiple source groups (to decide whether to show grouping)
  const hasMultipleGroups = groupedPaths.size > 1;

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle input change
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    onChange(newValue);
    setSearchTerm(newValue);
    if (!isOpen && newValue) {
      setIsOpen(true);
    }
  }, [onChange, isOpen]);

  // Handle field selection
  const handleSelectField = useCallback((fieldPath: string) => {
    onChange(fieldPath);
    setSearchTerm('');
    setIsOpen(false);
    inputRef.current?.focus();
  }, [onChange]);

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
    } else if (e.key === 'ArrowDown' && !isOpen) {
      setIsOpen(true);
    }
  }, [isOpen]);

  // Get type color for display
  const getTypeColor = (type: FieldInfo['type']) => {
    switch (type) {
      case 'string':
        return 'text-green-400';
      case 'number':
        return 'text-amber-400';
      case 'boolean':
        return 'text-purple-400';
      case 'object':
        return 'text-blue-400';
      case 'array':
        return 'text-pink-400';
      case 'null':
        return 'text-slate-500';
      default:
        return 'text-slate-400';
    }
  };

  // Format value for display
  const formatValue = (field: FieldInfo): string => {
    if (field.type === 'object' || field.type === 'array') {
      return String(field.value);
    }
    if (field.type === 'string') {
      const str = String(field.value);
      return str.length > 30 ? `"${str.substring(0, 30)}..."` : `"${str}"`;
    }
    return String(field.value);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Input Field */}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className="w-full px-2 py-1 pr-8 text-xs bg-slate-800 border border-slate-600 rounded text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500 disabled:opacity-50"
        />

        {/* Picker Icon */}
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          disabled={disabled || !sampleData}
          className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-slate-500 hover:text-purple-400 transition-colors disabled:opacity-50"
          title={sampleData ? 'Browse available fields' : 'No sample data available'}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
          </svg>
        </button>
      </div>

      {/* Dropdown */}
      {isOpen && sampleData && (
        <div className="absolute z-50 mt-1 w-full max-h-64 overflow-auto bg-slate-800 border border-slate-600 rounded-lg shadow-xl">
          {/* Search hint */}
          {allFieldPaths.length > 0 && (
            <div className="px-2 py-1.5 text-[10px] text-slate-500 border-b border-slate-700 bg-slate-800/50 sticky top-0 z-10">
              {filteredCount} of {allFieldPaths.length} fields
              {searchTerm && ` matching "${searchTerm}"`}
            </div>
          )}

          {/* Field list - grouped by source */}
          {filteredCount > 0 ? (
            <div className="py-1">
              {hasMultipleGroups ? (
                // Grouped view with section headers
                Array.from(filteredGroupedPaths.entries()).map(([groupKey, paths]) => {
                  const { label } = getSourceGroupLabel(groupKey);
                  return (
                    <div key={groupKey}>
                      {/* Group header */}
                      <div className="px-2 py-1.5 text-[10px] font-medium text-slate-400 bg-slate-800/80 border-y border-slate-700/50 sticky top-8">
                        {label}
                      </div>
                      {/* Group items */}
                      {paths.map((field) => (
                        <button
                          key={field.path}
                          type="button"
                          onClick={() => handleSelectField(field.path)}
                          className={`w-full px-2 py-1.5 text-left hover:bg-slate-700/50 transition-colors ${
                            value === field.path ? 'bg-purple-500/20' : ''
                          }`}
                          style={{ paddingLeft: `${8 + Math.max(0, field.depth - 1) * 12}px` }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <code className="text-xs text-slate-200 truncate font-mono">
                              {field.path}
                            </code>
                            <span className={`text-[10px] ${getTypeColor(field.type)} flex-shrink-0`}>
                              {field.type}
                            </span>
                          </div>
                          {(field.type === 'string' || field.type === 'number' || field.type === 'boolean') && (
                            <div className={`text-[10px] ${getTypeColor(field.type)} truncate opacity-70 mt-0.5`}>
                              {formatValue(field)}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })
              ) : (
                // Flat view (single group or no grouping)
                filteredPaths.map((field) => (
                  <button
                    key={field.path}
                    type="button"
                    onClick={() => handleSelectField(field.path)}
                    className={`w-full px-2 py-1.5 text-left hover:bg-slate-700/50 transition-colors ${
                      value === field.path ? 'bg-purple-500/20' : ''
                    }`}
                    style={{ paddingLeft: `${8 + field.depth * 12}px` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-xs text-slate-200 truncate font-mono">
                        {field.path}
                      </code>
                      <span className={`text-[10px] ${getTypeColor(field.type)} flex-shrink-0`}>
                        {field.type}
                      </span>
                    </div>
                    {(field.type === 'string' || field.type === 'number' || field.type === 'boolean') && (
                      <div className={`text-[10px] ${getTypeColor(field.type)} truncate opacity-70 mt-0.5`}>
                        {formatValue(field)}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="px-3 py-4 text-xs text-slate-500 text-center">
              {searchTerm
                ? `No fields matching "${searchTerm}"`
                : 'No sample data available'}
            </div>
          )}

          {/* Footer: data source info */}
          {filteredCount > 0 && (
            <div className="px-2 py-1.5 text-[10px] text-slate-500 border-t border-slate-700 bg-slate-800/50 sticky bottom-0">
              Fields from sample response. Ensure sample matches real API.
            </div>
          )}
        </div>
      )}

      {/* No sample data hint */}
      {isOpen && !sampleData && (
        <div className="absolute z-50 mt-1 w-full bg-slate-800 border border-amber-600/50 rounded-lg shadow-xl p-3">
          <div className="flex items-start gap-2 text-xs text-amber-400">
            <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="font-medium">No sample data available</p>
              <p className="text-slate-500 mt-0.5">
                Field suggestions require a sample response from the provider. Ask your admin to fetch one via the Admin Dashboard (Providers &rarr; Check Types &rarr; Fetch Sample).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default FieldPathPicker;
