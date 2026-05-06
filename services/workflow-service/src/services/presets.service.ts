import { Injectable, NotFoundException } from '@nestjs/common';

export interface PresetRule {
  id: string;
  name: string;
  description: string;
  category: string;
  conditions: {
    logic: 'AND' | 'OR';
    conditions: Array<{
      field: string;
      operator: string;
      value: unknown;
    }>;
  };
  action: {
    decision: string;
    reason: string;
    riskScoreModifier?: number;
    createCase?: boolean;
    casePriority?: string;
    stopProcessing?: boolean;
  };
  configurable?: Array<{
    key: string;
    label: string;
    type: 'number' | 'string' | 'boolean' | 'select';
    defaultValue: unknown;
    options?: unknown[];
  }>;
}

@Injectable()
export class PresetsService {
  private readonly presets: PresetRule[] = [
    // Credit Score Checks
    {
      id: 'credit_score_minimum',
      name: 'Minimum Credit Score',
      description: 'Deny applications with credit score below threshold',
      category: 'credit',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_credit.data.creditScore', operator: 'less_than', value: 600 }
        ]
      },
      action: {
        decision: 'denied',
        reason: 'Credit score below minimum threshold',
        riskScoreModifier: 40,
        createCase: false,
        stopProcessing: true
      },
      configurable: [
        { key: 'conditions.conditions.0.value', label: 'Minimum Score', type: 'number', defaultValue: 600 }
      ]
    },
    {
      id: 'credit_score_excellent',
      name: 'Excellent Credit Auto-Approve',
      description: 'Auto-approve applications with excellent credit score',
      category: 'credit',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_credit.data.creditScore', operator: 'greater_than_or_equals', value: 750 }
        ]
      },
      action: {
        decision: 'approved',
        reason: 'Excellent credit score - auto approved',
        riskScoreModifier: -20,
        stopProcessing: true
      },
      configurable: [
        { key: 'conditions.conditions.0.value', label: 'Minimum Score for Auto-Approve', type: 'number', defaultValue: 750 }
      ]
    },
    {
      id: 'credit_score_review',
      name: 'Credit Score Manual Review',
      description: 'Send to manual review if credit score is in review range',
      category: 'credit',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_credit.data.creditScore', operator: 'greater_than_or_equals', value: 600 },
          { field: 'checks.step_credit.data.creditScore', operator: 'less_than', value: 680 }
        ]
      },
      action: {
        decision: 'review',
        reason: 'Credit score requires manual review',
        riskScoreModifier: 20,
        createCase: true,
        casePriority: 'normal',
        stopProcessing: true
      },
      configurable: [
        { key: 'conditions.conditions.0.value', label: 'Lower Bound', type: 'number', defaultValue: 600 },
        { key: 'conditions.conditions.1.value', label: 'Upper Bound', type: 'number', defaultValue: 680 }
      ]
    },

    // AML Screening
    {
      id: 'aml_watchlist_deny',
      name: 'AML Watchlist Match Deny',
      description: 'Deny and escalate if watchlist match found',
      category: 'aml',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_aml.data.watchlistMatch', operator: 'equals', value: true }
        ]
      },
      action: {
        decision: 'denied',
        reason: 'AML watchlist match detected',
        riskScoreModifier: 100,
        createCase: true,
        casePriority: 'critical',
        stopProcessing: true
      },
      configurable: []
    },
    {
      id: 'aml_pep_review',
      name: 'PEP Match Review',
      description: 'Send to review if politically exposed person match',
      category: 'aml',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_aml.data.pepMatch', operator: 'equals', value: true }
        ]
      },
      action: {
        decision: 'review',
        reason: 'Politically exposed person - requires enhanced due diligence',
        riskScoreModifier: 30,
        createCase: true,
        casePriority: 'high',
        stopProcessing: true
      },
      configurable: []
    },
    {
      id: 'aml_clear',
      name: 'AML Clear Pass',
      description: 'Continue processing if no AML matches',
      category: 'aml',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_aml.data.watchlistMatch', operator: 'equals', value: false },
          { field: 'checks.step_aml.data.pepMatch', operator: 'equals', value: false }
        ]
      },
      action: {
        decision: 'approved',
        reason: 'No AML concerns detected',
        riskScoreModifier: -10,
        stopProcessing: false
      },
      configurable: []
    },

    // Identity Verification
    {
      id: 'identity_verified',
      name: 'Identity Verified',
      description: 'Continue if identity fully verified',
      category: 'identity',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_identity.data.verified', operator: 'equals', value: true },
          { field: 'checks.step_identity.data.documentValid', operator: 'equals', value: true }
        ]
      },
      action: {
        decision: 'approved',
        reason: 'Identity successfully verified',
        riskScoreModifier: -15,
        stopProcessing: false
      },
      configurable: []
    },
    {
      id: 'identity_failed',
      name: 'Identity Verification Failed',
      description: 'Deny if identity verification failed',
      category: 'identity',
      conditions: {
        logic: 'OR',
        conditions: [
          { field: 'checks.step_identity.data.verified', operator: 'equals', value: false },
          { field: 'checks.step_identity.data.documentValid', operator: 'equals', value: false }
        ]
      },
      action: {
        decision: 'denied',
        reason: 'Identity verification failed',
        riskScoreModifier: 50,
        createCase: true,
        casePriority: 'high',
        stopProcessing: true
      },
      configurable: []
    },
    {
      id: 'face_match_low',
      name: 'Low Face Match Score',
      description: 'Review if face match confidence is low',
      category: 'identity',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_identity.data.faceMatchScore', operator: 'less_than', value: 80 }
        ]
      },
      action: {
        decision: 'review',
        reason: 'Face match confidence below threshold',
        riskScoreModifier: 25,
        createCase: true,
        casePriority: 'normal',
        stopProcessing: true
      },
      configurable: [
        { key: 'conditions.conditions.0.value', label: 'Minimum Face Match Score', type: 'number', defaultValue: 80 }
      ]
    },

    // Combined Rules
    {
      id: 'full_approval',
      name: 'Full KYC Approval',
      description: 'Approve if all checks pass with good scores',
      category: 'combined',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_credit.data.creditScore', operator: 'greater_than_or_equals', value: 650 },
          { field: 'checks.step_aml.data.watchlistMatch', operator: 'equals', value: false }
        ]
      },
      action: {
        decision: 'approved',
        reason: 'All verification checks passed successfully',
        stopProcessing: true
      },
      configurable: [
        { key: 'conditions.conditions.0.value', label: 'Minimum Credit Score', type: 'number', defaultValue: 650 }
      ]
    },
    {
      id: 'default_review',
      name: 'Default Manual Review',
      description: 'Send to review if no other rules matched (catch-all)',
      category: 'combined',
      conditions: {
        logic: 'AND',
        conditions: [
          { field: 'checks.step_credit.data.creditScore', operator: 'greater_than', value: 0 }
        ]
      },
      action: {
        decision: 'review',
        reason: 'Application requires manual review',
        createCase: true,
        casePriority: 'normal',
        stopProcessing: true
      },
      configurable: []
    }
  ];

  getAllPresets(): PresetRule[] {
    return this.presets;
  }

  getPresetsByCategory(category: string): PresetRule[] {
    return this.presets.filter(p => p.category === category);
  }

  getPreset(id: string): PresetRule {
    const preset = this.presets.find(p => p.id === id);
    if (!preset) {
      throw new NotFoundException(`Preset rule ${id} not found`);
    }
    return preset;
  }

  getCategories(): string[] {
    return [...new Set(this.presets.map(p => p.category))];
  }
}
