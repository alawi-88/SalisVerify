'use client';

import { useState } from 'react';
import { StepRule, RuleField, StepDefaultAction } from '@/lib/api';
import { RuleCard as RuleCardType, cardsToRules, rulesToCards, createEmptyCard } from '@/lib/rule-card-transform';
import { OutcomeType } from '@/lib/rule-outcomes';
import RuleCard from './RuleCard';
import OutcomeDropdown from './OutcomeDropdown';

interface SimpleRulesBuilderProps {
  rules: StepRule[];
  defaultAction?: StepDefaultAction;
  onChange: (rules: StepRule[], defaultAction?: StepDefaultAction) => void;
  providerFields: RuleField[];
  sampleResponse?: Record<string, unknown> | null;
}

export default function SimpleRulesBuilder({
  rules,
  defaultAction,
  onChange,
  providerFields,
  sampleResponse,
}: SimpleRulesBuilderProps) {
  const [expandedSection, setExpandedSection] = useState<'product' | 'insights' | null>('insights');

  // Convert backend rules to UI cards
  const [cards, setCards] = useState<RuleCardType[]>(() =>
    rulesToCards(rules, providerFields)
  );

  // Add a new card for a field
  const addCard = (field: RuleField) => {
    const newCard = createEmptyCard(field);
    const newCards = [...cards, newCard];
    setCards(newCards);
    updateRules(newCards);
  };

  // Update a card
  const updateCard = (index: number, updatedCard: RuleCardType) => {
    const newCards = [...cards];
    newCards[index] = updatedCard;
    setCards(newCards);
    updateRules(newCards);
  };

  // Delete a card
  const deleteCard = (index: number) => {
    const newCards = cards.filter((_, i) => i !== index);
    setCards(newCards);
    updateRules(newCards);
  };

  // Convert cards to rules and call onChange
  const updateRules = (newCards: RuleCardType[]) => {
    const newRules = cardsToRules(newCards);
    onChange(newRules, defaultAction);
  };

  // Update default action
  const updateDefaultAction = (outcome: OutcomeType) => {
    const decisionMap: Record<OutcomeType, 'continue' | 'deny' | 'review'> = {
      verified: 'continue',
      manual_review: 'review',
      not_verified: 'deny',
      view_only: 'continue',
      stop: 'deny',
    };

    const newDefault: StepDefaultAction = {
      decision: decisionMap[outcome],
      reason: `Default action: ${outcome}`,
    };
    onChange(rules, newDefault);
  };

  // Get current default outcome
  const getDefaultOutcome = (): OutcomeType => {
    if (!defaultAction) return 'verified';
    if (defaultAction.decision === 'deny') return 'not_verified';
    if (defaultAction.decision === 'review') return 'manual_review';
    return 'verified';
  };

  // Fields not yet used in cards
  const availableFields = providerFields.filter(
    field => !cards.some(card => card.fieldPath === field.path)
  );

  return (
    <div className="space-y-3">
      {/* Default Outcome Section (was "Product Decision") */}
      <div className="border border-slate-700 rounded-lg">
        <button
          type="button"
          onClick={() => setExpandedSection(expandedSection === 'product' ? null : 'product')}
          className="w-full flex items-center justify-between px-3 py-2 bg-slate-800/50 hover:bg-slate-800 transition-colors rounded-t-lg"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-200">Default Outcome</span>
            <span className="text-[10px] text-slate-500">(fallback)</span>
          </div>
          <svg
            className={`w-4 h-4 text-slate-400 transition-transform ${expandedSection === 'product' ? 'rotate-180' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {expandedSection === 'product' && (
          <div className="p-3 bg-slate-900/30 border-t border-slate-700">
            <p className="text-[10px] text-slate-400 mb-2">
              Used when no field rules below match the response.
            </p>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">No match →</span>
              <OutcomeDropdown
                value={getDefaultOutcome()}
                onChange={updateDefaultAction}
              />
            </div>
          </div>
        )}
      </div>

      {/* Field Rules Section (was "Insights") */}
      <div className="border border-slate-700 rounded-lg">
        <button
          type="button"
          onClick={() => setExpandedSection(expandedSection === 'insights' ? null : 'insights')}
          className="w-full flex items-center justify-between px-3 py-2 bg-slate-800/50 hover:bg-slate-800 transition-colors rounded-t-lg"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-200">Field Rules</span>
            <span className="text-[10px] text-slate-500">({cards.length} rules)</span>
          </div>
          <svg
            className={`w-4 h-4 text-slate-400 transition-transform ${expandedSection === 'insights' ? 'rotate-180' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {expandedSection === 'insights' && (
          <div className="p-3 bg-slate-900/30 border-t border-slate-700 space-y-2">
            {cards.length === 0 ? (
              <div className="text-center py-4 border border-dashed border-slate-600 rounded-lg">
                <p className="text-xs text-slate-400 mb-1">No rules defined</p>
                <p className="text-[10px] text-slate-500">
                  Add rules based on API response fields
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {cards.map((card, index) => (
                  <RuleCard
                    key={card.id}
                    card={card}
                    onChange={(updated) => updateCard(index, updated)}
                    onDelete={() => deleteCard(index)}
                    sampleResponse={sampleResponse}
                  />
                ))}
              </div>
            )}

            {/* Add Rule Dropdown */}
            {availableFields.length > 0 && (
              <div className="pt-2 border-t border-slate-700/50">
                <select
                  className="select text-xs w-full bg-slate-800 border-slate-600 py-1.5"
                  value=""
                  onChange={(e) => {
                    const field = providerFields.find(f => f.path === e.target.value);
                    if (field) {
                      addCard(field);
                    }
                  }}
                >
                  <option value="">+ Add Rule for Field...</option>
                  {availableFields.map((field) => (
                    <option key={field.path} value={field.path}>
                      {field.label} ({field.type})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {availableFields.length === 0 && providerFields.length > 0 && (
              <p className="text-[10px] text-slate-500 text-center py-1">
                All available fields have rules
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
