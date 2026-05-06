import { Injectable, Logger } from '@nestjs/common';

export interface RiskSignal {
  source: string;
  type: string;
  weight: number;
  value: number;
  description: string;
}

export interface RiskCalculationResult {
  score: number;
  signals: RiskSignal[];
  level: 'low' | 'medium' | 'high' | 'critical';
}

@Injectable()
export class RiskCalculatorService {
  private readonly logger = new Logger(RiskCalculatorService.name);

  // Base risk signal weights
  private readonly signalWeights: Record<string, number> = {
    aml_watchlist_match: 100,
    aml_pep_match: 40,
    identity_not_verified: 50,
    document_invalid: 45,
    face_match_low: 30,
    credit_score_low: 35,
    credit_score_medium: 15,
    delinquent_accounts: 25,
    public_records: 30,
    fraud_alert: 60,
    high_risk_geography: 20,
  };

  /**
   * Calculate risk score from verification checks
   */
  calculateFromChecks(checks: Record<string, any>): RiskCalculationResult {
    const signals: RiskSignal[] = [];
    let totalWeight = 0;
    let totalScore = 0;

    // Guard against undefined/null checks
    if (!checks || typeof checks !== 'object') {
      return {
        score: 0,
        signals: [],
        level: 'low',
      };
    }

    // Analyze each check result
    for (const [stepId, check] of Object.entries(checks)) {
      if (!check || !check.data) continue;

      const checkSignals = this.extractSignalsFromCheck(stepId, check);
      signals.push(...checkSignals);

      for (const signal of checkSignals) {
        totalWeight += signal.weight;
        totalScore += signal.weight * signal.value;
      }
    }

    // Normalize score to 0-100
    const normalizedScore = totalWeight > 0
      ? Math.min(100, Math.max(0, (totalScore / totalWeight) * 100))
      : 0;

    return {
      score: Math.round(normalizedScore * 100) / 100,
      signals,
      level: this.getRiskLevel(normalizedScore),
    };
  }

  /**
   * Apply a modifier to an existing risk score
   */
  applyModifier(currentScore: number, modifier: number): number {
    const newScore = currentScore + modifier;
    return Math.min(100, Math.max(0, newScore));
  }

  /**
   * Get risk level based on score
   */
  getRiskLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
    if (score >= 70) return 'critical';
    if (score >= 50) return 'high';
    if (score >= 30) return 'medium';
    return 'low';
  }

  /**
   * Extract risk signals from a specific check result
   */
  private extractSignalsFromCheck(stepId: string, check: any): RiskSignal[] {
    const signals: RiskSignal[] = [];
    const data = check.data || {};
    const providerCode = check.providerCode || stepId;

    // AML signals
    if (data.watchlistMatch === true) {
      signals.push({
        source: providerCode,
        type: 'aml_watchlist_match',
        weight: this.signalWeights.aml_watchlist_match,
        value: 1,
        description: 'AML watchlist match detected'
      });
    }

    if (data.pepMatch === true) {
      signals.push({
        source: providerCode,
        type: 'aml_pep_match',
        weight: this.signalWeights.aml_pep_match,
        value: 1,
        description: 'Politically exposed person match'
      });
    }

    // Identity signals
    if (data.verified === false) {
      signals.push({
        source: providerCode,
        type: 'identity_not_verified',
        weight: this.signalWeights.identity_not_verified,
        value: 1,
        description: 'Identity verification failed'
      });
    }

    if (data.documentValid === false) {
      signals.push({
        source: providerCode,
        type: 'document_invalid',
        weight: this.signalWeights.document_invalid,
        value: 1,
        description: 'Document validation failed'
      });
    }

    if (typeof data.faceMatchScore === 'number' && data.faceMatchScore < 80) {
      signals.push({
        source: providerCode,
        type: 'face_match_low',
        weight: this.signalWeights.face_match_low,
        value: (80 - data.faceMatchScore) / 80,
        description: `Face match score below threshold (${data.faceMatchScore}%)`
      });
    }

    // Credit signals
    if (typeof data.creditScore === 'number') {
      if (data.creditScore < 580) {
        signals.push({
          source: providerCode,
          type: 'credit_score_low',
          weight: this.signalWeights.credit_score_low,
          value: 1,
          description: `Very low credit score (${data.creditScore})`
        });
      } else if (data.creditScore < 650) {
        signals.push({
          source: providerCode,
          type: 'credit_score_medium',
          weight: this.signalWeights.credit_score_medium,
          value: (650 - data.creditScore) / 70,
          description: `Below average credit score (${data.creditScore})`
        });
      }
    }

    if (typeof data.delinquentAccounts === 'number' && data.delinquentAccounts > 0) {
      signals.push({
        source: providerCode,
        type: 'delinquent_accounts',
        weight: this.signalWeights.delinquent_accounts,
        value: Math.min(1, data.delinquentAccounts / 5),
        description: `${data.delinquentAccounts} delinquent account(s)`
      });
    }

    if (typeof data.publicRecords === 'number' && data.publicRecords > 0) {
      signals.push({
        source: providerCode,
        type: 'public_records',
        weight: this.signalWeights.public_records,
        value: Math.min(1, data.publicRecords / 3),
        description: `${data.publicRecords} public record(s)`
      });
    }

    if (data.fraudAlert === true) {
      signals.push({
        source: providerCode,
        type: 'fraud_alert',
        weight: this.signalWeights.fraud_alert,
        value: 1,
        description: 'Active fraud alert on file'
      });
    }

    return signals;
  }
}
