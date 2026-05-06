/**
 * Saudi Credit Bureau Mock Data & Response Generators
 *
 * Test paths keyed by nationalId:
 *   1000000001 → Score 780, Grade A, clean (happy path)
 *   1000000002 → Score 720, Grade B
 *   1000000003 → Score 690, Grade C
 *   1000000004 → Score 750, Grade B
 *   1000000005 → Score 420, Grade F, 2 defaults (credit reject)
 *   1000000006 → Score 800, Grade A
 *   1000000007 → Score 770, Grade A
 *   1000000008 → Score 650, Grade C
 *   1000000009 → Score 710, Grade B
 *   1000000010 → Score 450, Grade E, 1 default, delinquencies
 *   1000000012 → Score 820, Grade A (premium)
 *   1000000013 → Score 760, Grade A (owner of CR 7010000013 — clean credit, has sanctions)
 *   1000000014 → Score 380, Grade F, 3 defaults (owner of CR 7010000014 — credit reject)
 *   1000000015 → Score 580, Grade D, 0 defaults (authorized for CR 7010000015 — low credit, triggers review)
 */

// ============================================================================
// TypeScript Interfaces
// ============================================================================

export interface CreditReportResponse {
  nationalId: string;
  creditScore: number;
  riskGrade: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  totalExposureSAR: number;
  activeLoans: number;
  delinquencies30: number;
  delinquencies90: number;
  bankruptcyFlag: boolean;
  defaults: number;
  inquiries6m: number;
  utilizationPct: number;
  oldestTradeline: string;
}

export interface CreditErrorResponse {
  error: string;
  message: string;
  code: string;
}

// ============================================================================
// Test Path Lookup Table
// ============================================================================

const testCreditData: Map<string, CreditReportResponse> = new Map([
  ['1000000001', {
    nationalId: '1000000001',
    creditScore: 780,
    riskGrade: 'A',
    totalExposureSAR: 150000,
    activeLoans: 2,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 3,
    utilizationPct: 25,
    oldestTradeline: '2015-06-01',
  }],
  ['1000000002', {
    nationalId: '1000000002',
    creditScore: 720,
    riskGrade: 'B',
    totalExposureSAR: 80000,
    activeLoans: 1,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 2,
    utilizationPct: 30,
    oldestTradeline: '2018-03-15',
  }],
  ['1000000003', {
    nationalId: '1000000003',
    creditScore: 690,
    riskGrade: 'C',
    totalExposureSAR: 120000,
    activeLoans: 3,
    delinquencies30: 1,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 5,
    utilizationPct: 45,
    oldestTradeline: '2017-09-20',
  }],
  ['1000000004', {
    nationalId: '1000000004',
    creditScore: 750,
    riskGrade: 'B',
    totalExposureSAR: 30000,
    activeLoans: 1,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 1,
    utilizationPct: 15,
    oldestTradeline: '2021-01-10',
  }],
  ['1000000005', {
    nationalId: '1000000005',
    creditScore: 420,
    riskGrade: 'F',
    totalExposureSAR: 350000,
    activeLoans: 5,
    delinquencies30: 3,
    delinquencies90: 2,
    bankruptcyFlag: false,
    defaults: 2,
    inquiries6m: 8,
    utilizationPct: 92,
    oldestTradeline: '2014-04-05',
  }],
  ['1000000006', {
    nationalId: '1000000006',
    creditScore: 800,
    riskGrade: 'A',
    totalExposureSAR: 500000,
    activeLoans: 2,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 2,
    utilizationPct: 20,
    oldestTradeline: '2012-08-01',
  }],
  ['1000000007', {
    nationalId: '1000000007',
    creditScore: 770,
    riskGrade: 'A',
    totalExposureSAR: 1200000,
    activeLoans: 3,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 4,
    utilizationPct: 18,
    oldestTradeline: '2011-02-14',
  }],
  ['1000000008', {
    nationalId: '1000000008',
    creditScore: 650,
    riskGrade: 'C',
    totalExposureSAR: 90000,
    activeLoans: 2,
    delinquencies30: 1,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 6,
    utilizationPct: 55,
    oldestTradeline: '2019-07-20',
  }],
  ['1000000009', {
    nationalId: '1000000009',
    creditScore: 710,
    riskGrade: 'B',
    totalExposureSAR: 200000,
    activeLoans: 2,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 3,
    utilizationPct: 35,
    oldestTradeline: '2016-11-01',
  }],
  ['1000000010', {
    nationalId: '1000000010',
    creditScore: 450,
    riskGrade: 'E',
    totalExposureSAR: 180000,
    activeLoans: 4,
    delinquencies30: 2,
    delinquencies90: 1,
    bankruptcyFlag: false,
    defaults: 1,
    inquiries6m: 10,
    utilizationPct: 88,
    oldestTradeline: '2020-03-10',
  }],
  ['1000000012', {
    nationalId: '1000000012',
    creditScore: 820,
    riskGrade: 'A',
    totalExposureSAR: 2000000,
    activeLoans: 3,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 2,
    utilizationPct: 10,
    oldestTradeline: '2008-05-20',
  }],
  // Owner of CR 7010000013 — clean credit (sanctions is the issue, not credit)
  ['1000000013', {
    nationalId: '1000000013',
    creditScore: 760,
    riskGrade: 'A',
    totalExposureSAR: 400000,
    activeLoans: 2,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 2,
    utilizationPct: 22,
    oldestTradeline: '2016-04-10',
  }],
  // Owner of CR 7010000014 — bad credit (score 380, 3 defaults → triggers rule-credit-owner)
  ['1000000014', {
    nationalId: '1000000014',
    creditScore: 380,
    riskGrade: 'F',
    totalExposureSAR: 450000,
    activeLoans: 6,
    delinquencies30: 4,
    delinquencies90: 3,
    bankruptcyFlag: false,
    defaults: 3,
    inquiries6m: 12,
    utilizationPct: 95,
    oldestTradeline: '2013-07-20',
  }],
  // Authorized person for CR 7010000015 — low credit score 580 (triggers rule-low-credit REVIEW: 500 <= score < 650)
  ['1000000015', {
    nationalId: '1000000015',
    creditScore: 580,
    riskGrade: 'D',
    totalExposureSAR: 60000,
    activeLoans: 2,
    delinquencies30: 1,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: 4,
    utilizationPct: 50,
    oldestTradeline: '2020-11-01',
  }],
]);

// ============================================================================
// Utility Functions
// ============================================================================

function getGradeFromScore(score: number): CreditReportResponse['riskGrade'] {
  if (score >= 750) return 'A';
  if (score >= 700) return 'B';
  if (score >= 650) return 'C';
  if (score >= 600) return 'D';
  if (score >= 500) return 'E';
  return 'F';
}

// ============================================================================
// Response Generators
// ============================================================================

export function generateCreditReport(nationalId: string): CreditReportResponse {
  // Check test path lookup first
  const testData = testCreditData.get(nationalId);
  if (testData) {
    return testData;
  }

  // Fallback: deterministic generation from last 4 digits
  const lastFour = parseInt(nationalId.slice(-4), 10) || 0;
  const score = 550 + (lastFour % 300); // Range: 550-849

  return {
    nationalId,
    creditScore: score,
    riskGrade: getGradeFromScore(score),
    totalExposureSAR: (lastFour % 10) * 50000,
    activeLoans: lastFour % 5,
    delinquencies30: 0,
    delinquencies90: 0,
    bankruptcyFlag: false,
    defaults: 0,
    inquiries6m: lastFour % 8,
    utilizationPct: lastFour % 60,
    oldestTradeline: '2018-01-01',
  };
}

export function generateCreditError(nationalId: string): CreditErrorResponse {
  return {
    error: 'NATIONAL_ID_NOT_FOUND',
    message: `No credit record found for national ID ${nationalId}`,
    code: 'NOT_FOUND',
  };
}
