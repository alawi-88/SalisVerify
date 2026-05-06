import { RiskCalculatorService, RiskCalculationResult, RiskSignal } from './risk-calculator.service';

describe('RiskCalculatorService', () => {
  let service: RiskCalculatorService;

  beforeEach(() => {
    service = new RiskCalculatorService();
  });

  // ---------------------------------------------------------------
  // calculateFromChecks
  // ---------------------------------------------------------------
  describe('calculateFromChecks', () => {
    it('should return score 0 and level low for empty object', () => {
      const result = service.calculateFromChecks({});
      expect(result.score).toBe(0);
      expect(result.signals).toEqual([]);
      expect(result.level).toBe('low');
    });

    it('should return score 0 and level low for null', () => {
      const result = service.calculateFromChecks(null as any);
      expect(result.score).toBe(0);
      expect(result.signals).toEqual([]);
      expect(result.level).toBe('low');
    });

    it('should return score 0 and level low for undefined', () => {
      const result = service.calculateFromChecks(undefined as any);
      expect(result.score).toBe(0);
      expect(result.signals).toEqual([]);
      expect(result.level).toBe('low');
    });

    it('should produce a high signal for AML watchlist match', () => {
      const result = service.calculateFromChecks({
        aml_step: { data: { watchlistMatch: true }, providerCode: 'aml_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('aml_watchlist_match');
      expect(result.signals[0].value).toBe(1);
      expect(result.signals[0].weight).toBe(100);
      // Single signal with value 1 -> normalized = (100*1)/100 * 100 = 100
      expect(result.score).toBe(100);
      expect(result.level).toBe('critical');
    });

    it('should produce a signal for PEP match', () => {
      const result = service.calculateFromChecks({
        aml_step: { data: { pepMatch: true }, providerCode: 'aml_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('aml_pep_match');
      expect(result.signals[0].weight).toBe(40);
      expect(result.score).toBe(100);
    });

    it('should produce a signal when identity is not verified', () => {
      const result = service.calculateFromChecks({
        identity_step: { data: { verified: false }, providerCode: 'id_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('identity_not_verified');
      expect(result.signals[0].source).toBe('id_provider');
      expect(result.score).toBe(100);
    });

    it('should produce a signal when document is invalid', () => {
      const result = service.calculateFromChecks({
        doc_step: { data: { documentValid: false }, providerCode: 'doc_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('document_invalid');
      expect(result.score).toBe(100);
    });

    it('should produce a proportional signal for face match score below 80', () => {
      const result = service.calculateFromChecks({
        face_step: { data: { faceMatchScore: 40 }, providerCode: 'face_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('face_match_low');
      // value = (80 - 40) / 80 = 0.5
      expect(result.signals[0].value).toBe(0.5);
      // normalized = (30 * 0.5) / 30 * 100 = 50
      expect(result.score).toBe(50);
    });

    it('should produce credit_score_low signal for credit score below 580', () => {
      const result = service.calculateFromChecks({
        credit_step: { data: { creditScore: 500 }, providerCode: 'credit_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('credit_score_low');
      expect(result.signals[0].value).toBe(1);
    });

    it('should produce credit_score_medium signal for credit score between 580 and 649', () => {
      const result = service.calculateFromChecks({
        credit_step: { data: { creditScore: 615 }, providerCode: 'credit_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('credit_score_medium');
      // value = (650 - 615) / 70 = 0.5
      expect(result.signals[0].value).toBe(0.5);
    });

    it('should produce a signal for delinquent accounts greater than 0', () => {
      const result = service.calculateFromChecks({
        credit_step: { data: { delinquentAccounts: 3 }, providerCode: 'credit_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('delinquent_accounts');
      // value = min(1, 3/5) = 0.6
      expect(result.signals[0].value).toBe(0.6);
    });

    it('should produce a signal for public records greater than 0', () => {
      const result = service.calculateFromChecks({
        credit_step: { data: { publicRecords: 2 }, providerCode: 'credit_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('public_records');
      // value = min(1, 2/3) = 0.6667
      expect(result.signals[0].value).toBeCloseTo(2 / 3, 4);
    });

    it('should produce a high signal for fraud alert', () => {
      const result = service.calculateFromChecks({
        fraud_step: { data: { fraudAlert: true }, providerCode: 'fraud_provider' },
      });
      expect(result.signals).toHaveLength(1);
      expect(result.signals[0].type).toBe('fraud_alert');
      expect(result.signals[0].weight).toBe(60);
      expect(result.score).toBe(100);
    });

    it('should aggregate multiple signals from multiple checks correctly', () => {
      const result = service.calculateFromChecks({
        aml_step: { data: { pepMatch: true }, providerCode: 'aml_provider' },
        credit_step: { data: { creditScore: 500, delinquentAccounts: 5 }, providerCode: 'credit_provider' },
      });
      // pepMatch: weight=40, value=1
      // credit_score_low: weight=35, value=1
      // delinquent_accounts: weight=25, value=min(1,5/5)=1
      // totalWeight = 40+35+25 = 100, totalScore = 40+35+25 = 100
      // normalized = (100/100)*100 = 100
      expect(result.signals).toHaveLength(3);
      expect(result.score).toBe(100);
      expect(result.level).toBe('critical');
    });

    it('should normalize score to 0-100 range', () => {
      // With a single signal of value < 1 the score should stay within range
      const result = service.calculateFromChecks({
        face_step: { data: { faceMatchScore: 70 }, providerCode: 'face_provider' },
      });
      // value = (80-70)/80 = 0.125, normalized = (30*0.125)/30 * 100 = 12.5
      expect(result.score).toBe(12.5);
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
    });

    it('should handle checks from different steps and aggregate all signals', () => {
      const result = service.calculateFromChecks({
        step_aml: { data: { watchlistMatch: true }, providerCode: 'aml' },
        step_identity: { data: { verified: false }, providerCode: 'identity' },
        step_credit: { data: { creditScore: 600 }, providerCode: 'credit' },
      });
      // watchlist: weight=100, value=1
      // identity_not_verified: weight=50, value=1
      // credit_score_medium: weight=15, value=(650-600)/70=50/70 ~0.7143
      // totalWeight = 100+50+15 = 165
      // totalScore = 100*1 + 50*1 + 15*(50/70) = 100+50+10.714 = 160.714
      // normalized = (160.714/165)*100 = 97.40...
      expect(result.signals).toHaveLength(3);
      expect(result.score).toBeGreaterThan(90);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(result.level).toBe('critical');
    });
  });

  // ---------------------------------------------------------------
  // applyModifier
  // ---------------------------------------------------------------
  describe('applyModifier', () => {
    it('should increase score with a positive modifier', () => {
      expect(service.applyModifier(50, 10)).toBe(60);
    });

    it('should decrease score with a negative modifier', () => {
      expect(service.applyModifier(50, -20)).toBe(30);
    });

    it('should cap score at 100 and not exceed', () => {
      expect(service.applyModifier(95, 20)).toBe(100);
    });

    it('should floor score at 0 and not go below', () => {
      expect(service.applyModifier(10, -30)).toBe(0);
    });
  });

  // ---------------------------------------------------------------
  // getRiskLevel
  // ---------------------------------------------------------------
  describe('getRiskLevel', () => {
    it('should return low for score below 30', () => {
      expect(service.getRiskLevel(0)).toBe('low');
      expect(service.getRiskLevel(15)).toBe('low');
      expect(service.getRiskLevel(29.99)).toBe('low');
    });

    it('should return medium for score from 30 to 49.99', () => {
      expect(service.getRiskLevel(30)).toBe('medium');
      expect(service.getRiskLevel(40)).toBe('medium');
      expect(service.getRiskLevel(49.99)).toBe('medium');
    });

    it('should return high for score from 50 to 69.99', () => {
      expect(service.getRiskLevel(50)).toBe('high');
      expect(service.getRiskLevel(60)).toBe('high');
      expect(service.getRiskLevel(69.99)).toBe('high');
    });

    it('should return critical for score 70 and above', () => {
      expect(service.getRiskLevel(70)).toBe('critical');
      expect(service.getRiskLevel(85)).toBe('critical');
      expect(service.getRiskLevel(100)).toBe('critical');
    });

    it('should handle exact boundary values correctly', () => {
      expect(service.getRiskLevel(29.99)).toBe('low');
      expect(service.getRiskLevel(30)).toBe('medium');
      expect(service.getRiskLevel(49.99)).toBe('medium');
      expect(service.getRiskLevel(50)).toBe('high');
      expect(service.getRiskLevel(69.99)).toBe('high');
      expect(service.getRiskLevel(70)).toBe('critical');
    });
  });

  // ---------------------------------------------------------------
  // extractSignalsFromCheck (private — accessed via `as any`)
  // ---------------------------------------------------------------
  describe('extractSignalsFromCheck (private)', () => {
    it('should return empty array for check with no matching signal conditions', () => {
      const signals = (service as any).extractSignalsFromCheck('step1', {
        data: { someIrrelevantField: 'hello' },
      });
      expect(signals).toEqual([]);
    });

    it('should extract AML watchlist and PEP match signals', () => {
      const signals: RiskSignal[] = (service as any).extractSignalsFromCheck('aml_step', {
        data: { watchlistMatch: true, pepMatch: true },
        providerCode: 'aml_provider',
      });
      expect(signals).toHaveLength(2);
      expect(signals[0].type).toBe('aml_watchlist_match');
      expect(signals[0].source).toBe('aml_provider');
      expect(signals[0].value).toBe(1);
      expect(signals[1].type).toBe('aml_pep_match');
      expect(signals[1].source).toBe('aml_provider');
      expect(signals[1].value).toBe(1);
    });

    it('should extract identity signals for verified false and documentValid false', () => {
      const signals: RiskSignal[] = (service as any).extractSignalsFromCheck('id_step', {
        data: { verified: false, documentValid: false },
        providerCode: 'id_provider',
      });
      expect(signals).toHaveLength(2);
      const types = signals.map((s) => s.type);
      expect(types).toContain('identity_not_verified');
      expect(types).toContain('document_invalid');
    });

    it('should compute proportional value for face match score', () => {
      const signals: RiskSignal[] = (service as any).extractSignalsFromCheck('face_step', {
        data: { faceMatchScore: 60 },
        providerCode: 'face_provider',
      });
      expect(signals).toHaveLength(1);
      expect(signals[0].type).toBe('face_match_low');
      // (80 - 60) / 80 = 0.25
      expect(signals[0].value).toBe(0.25);
      expect(signals[0].description).toContain('60');
    });

    it('should produce credit_score_low for scores below 580 and credit_score_medium for 580-649', () => {
      const lowSignals: RiskSignal[] = (service as any).extractSignalsFromCheck('credit', {
        data: { creditScore: 400 },
      });
      expect(lowSignals).toHaveLength(1);
      expect(lowSignals[0].type).toBe('credit_score_low');
      expect(lowSignals[0].value).toBe(1);

      const medSignals: RiskSignal[] = (service as any).extractSignalsFromCheck('credit', {
        data: { creditScore: 620 },
      });
      expect(medSignals).toHaveLength(1);
      expect(medSignals[0].type).toBe('credit_score_medium');
      // (650 - 620) / 70 = 30/70
      expect(medSignals[0].value).toBeCloseTo(30 / 70, 4);
    });

    it('should cap delinquent accounts value at 1 using min(1, count/5)', () => {
      const signals2: RiskSignal[] = (service as any).extractSignalsFromCheck('credit', {
        data: { delinquentAccounts: 2 },
      });
      expect(signals2[0].value).toBe(0.4); // 2/5

      const signals10: RiskSignal[] = (service as any).extractSignalsFromCheck('credit', {
        data: { delinquentAccounts: 10 },
      });
      expect(signals10[0].value).toBe(1); // min(1, 10/5) = 1
    });

    it('should cap public records value at 1 using min(1, count/3)', () => {
      const signals1: RiskSignal[] = (service as any).extractSignalsFromCheck('credit', {
        data: { publicRecords: 1 },
      });
      expect(signals1[0].value).toBeCloseTo(1 / 3, 4);

      const signals5: RiskSignal[] = (service as any).extractSignalsFromCheck('credit', {
        data: { publicRecords: 5 },
      });
      expect(signals5[0].value).toBe(1); // min(1, 5/3) = 1
    });

    it('should extract fraud alert signal', () => {
      const signals: RiskSignal[] = (service as any).extractSignalsFromCheck('fraud_step', {
        data: { fraudAlert: true },
        providerCode: 'fraud_provider',
      });
      expect(signals).toHaveLength(1);
      expect(signals[0].type).toBe('fraud_alert');
      expect(signals[0].weight).toBe(60);
      expect(signals[0].value).toBe(1);
      expect(signals[0].source).toBe('fraud_provider');
    });
  });
});
