'use client';

import { ReactNode } from 'react';

export interface Tab {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  hasError?: boolean;
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onChange: (tabId: string) => void;
}

export function Tabs({ tabs, activeTab, onChange }: TabsProps) {
  return (
    <div className="border-b border-slate-700 mb-6 overflow-x-auto">
      <nav className="flex space-x-1 min-w-max" role="tablist">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`
                relative px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap
                border-b-2 -mb-px
                ${isActive
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-slate-400 hover:text-slate-300 hover:border-slate-600'
                }
              `}
            >
              <span className="flex items-center gap-2">
                {tab.icon && <span className="w-4 h-4">{tab.icon}</span>}
                {tab.label}
                {tab.badge !== undefined && (
                  <span className={`
                    px-1.5 py-0.5 text-xs rounded-full
                    ${isActive
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'bg-slate-700 text-slate-400'
                    }
                  `}>
                    {tab.badge}
                  </span>
                )}
                {tab.hasError && (
                  <span className="w-2 h-2 rounded-full bg-red-500" title="Has validation errors" />
                )}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
