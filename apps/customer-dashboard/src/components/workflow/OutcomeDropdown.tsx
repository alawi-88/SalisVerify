'use client';

import { useState, useRef, useEffect } from 'react';
import { OutcomeType, OUTCOMES, getOutcome } from '@/lib/rule-outcomes';

interface OutcomeDropdownProps {
  value: OutcomeType;
  onChange: (value: OutcomeType) => void;
  label?: string;
}

export default function OutcomeDropdown({ value, onChange, label }: OutcomeDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const current = getOutcome(value);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      {label && (
        <span className="text-xs text-slate-500 mr-2">{label}</span>
      )}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`
          inline-flex items-center gap-1.5 px-2 py-1 rounded-md
          border transition-all cursor-pointer
          ${current.bgClass} ${current.textClass} ${current.borderClass}
          hover:opacity-90
        `}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${current.dotClass}`} />
        <span className="text-[11px] font-medium">{current.label}</span>
        <svg
          className={`w-2.5 h-2.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-1 w-48 bg-slate-800 border border-slate-600 rounded-lg shadow-xl overflow-hidden">
          {OUTCOMES.map((outcome) => (
            <button
              key={outcome.value}
              type="button"
              onClick={() => {
                onChange(outcome.value);
                setIsOpen(false);
              }}
              className={`
                w-full flex items-center gap-2 px-3 py-2 text-left
                hover:bg-slate-700/50 transition-colors
                ${outcome.value === value ? 'bg-slate-700/30' : ''}
              `}
            >
              <span className={`w-2 h-2 rounded-full ${outcome.dotClass}`} />
              <div className="flex-1 min-w-0">
                <span className={`text-xs font-medium ${outcome.textClass}`}>
                  {outcome.label}
                </span>
                <p className="text-[10px] text-slate-500 truncate">
                  {outcome.description}
                </p>
              </div>
              {outcome.value === value && (
                <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
