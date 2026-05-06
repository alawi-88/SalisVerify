/**
 * Saudi Screening (Sanctions/PEP/Adverse Media) Mock Data & Response Generators
 *
 * Test paths keyed by nationalId:
 *   1000000001 → Clean (no hits)
 *   1000000002 → Clean
 *   1000000003 → Clean
 *   1000000004 → Clean
 *   1000000005 → Clean
 *   1000000006 → Sanctions hit (OFAC SDN list)
 *   1000000007 → PEP hit (Deputy Minister)
 *   1000000008 → Adverse media hit (fraud allegations)
 *   1000000009 → Clean
 *   1000000010 → PEP + Adverse media (multiple hits)
 *   1000000012 → Clean
 *   1000000013 → Sanctions hit (EU Consolidated) — owner of CR 7010000013
 *   1000000014 → Clean — owner of CR 7010000014 (credit is the issue)
 *   1000000015 → Clean — authorized for CR 7010000015 (credit score is the issue)
 */

// ============================================================================
// TypeScript Interfaces
// ============================================================================

export interface SanctionsEntry {
  listName: string;
  matchScore: number;
  listedSince?: string;
}

export interface PEPPosition {
  title: string;
  organization: string;
  country: string;
  startDate?: string;
  endDate?: string;
}

export interface AdverseMediaArticle {
  title: string;
  source: string;
  date: string;
  summary: string;
  severity: 'low' | 'medium' | 'high';
}

export interface ScreeningResponse {
  screeningId: string;
  checkedAt: string;
  sanctions: {
    hit: boolean;
    lists: SanctionsEntry[];
  };
  pep: {
    hit: boolean;
    positions: PEPPosition[];
  };
  adverseMedia: {
    hit: boolean;
    articles: AdverseMediaArticle[];
  };
}

export interface ScreeningErrorResponse {
  error: string;
  message: string;
  code: string;
}

// ============================================================================
// Test Path Lookup Table
// ============================================================================

interface TestScreeningHits {
  sanctions: { hit: boolean; lists: SanctionsEntry[] };
  pep: { hit: boolean; positions: PEPPosition[] };
  adverseMedia: { hit: boolean; articles: AdverseMediaArticle[] };
}

const testScreeningData: Map<string, TestScreeningHits> = new Map([
  // Clean entries (no hits)
  ...(['1000000001', '1000000002', '1000000003', '1000000004', '1000000005', '1000000009', '1000000012'] as const).map(
    id => [id, {
      sanctions: { hit: false, lists: [] },
      pep: { hit: false, positions: [] },
      adverseMedia: { hit: false, articles: [] },
    }] as [string, TestScreeningHits]
  ),

  // Sanctions hit — OFAC SDN
  ['1000000006', {
    sanctions: {
      hit: true,
      lists: [
        {
          listName: 'OFAC SDN',
          matchScore: 95,
          listedSince: '2022-01-15',
        },
        {
          listName: 'UN Consolidated',
          matchScore: 88,
          listedSince: '2022-03-20',
        },
      ],
    },
    pep: { hit: false, positions: [] },
    adverseMedia: { hit: false, articles: [] },
  }],

  // PEP hit — Deputy Minister
  ['1000000007', {
    sanctions: { hit: false, lists: [] },
    pep: {
      hit: true,
      positions: [
        {
          title: 'Deputy Minister of Commerce',
          organization: 'Ministry of Commerce and Investment',
          country: 'Saudi Arabia',
          startDate: '2020-03-01',
        },
        {
          title: 'Board Member',
          organization: 'Saudi Industrial Development Fund',
          country: 'Saudi Arabia',
          startDate: '2021-06-15',
        },
      ],
    },
    adverseMedia: { hit: false, articles: [] },
  }],

  // Adverse media hit
  ['1000000008', {
    sanctions: { hit: false, lists: [] },
    pep: { hit: false, positions: [] },
    adverseMedia: {
      hit: true,
      articles: [
        {
          title: 'Business executive under investigation for financial irregularities',
          source: 'Saudi Gazette',
          date: '2025-08-15',
          summary: 'Authorities investigating allegations of financial misrepresentation in company filings.',
          severity: 'high',
        },
        {
          title: 'Company fined for regulatory non-compliance',
          source: 'Arab News',
          date: '2025-06-01',
          summary: 'Company associated with individual fined for repeated regulatory violations.',
          severity: 'medium',
        },
      ],
    },
  }],

  // Multiple hits — PEP + Adverse media
  ['1000000010', {
    sanctions: { hit: false, lists: [] },
    pep: {
      hit: true,
      positions: [
        {
          title: 'Municipal Council Member',
          organization: 'Abha Municipal Council',
          country: 'Saudi Arabia',
          startDate: '2023-01-01',
        },
      ],
    },
    adverseMedia: {
      hit: true,
      articles: [
        {
          title: 'Council member faces conflict of interest allegations',
          source: 'Okaz Daily',
          date: '2025-11-10',
          summary: 'Allegations of awarding municipal contracts to personally-owned businesses.',
          severity: 'high',
        },
      ],
    },
  }],

  // Owner of CR 7010000013 — sanctions hit (EU Consolidated)
  ['1000000013', {
    sanctions: {
      hit: true,
      lists: [
        {
          listName: 'EU Consolidated',
          matchScore: 92,
          listedSince: '2023-06-15',
        },
      ],
    },
    pep: { hit: false, positions: [] },
    adverseMedia: { hit: false, articles: [] },
  }],

  // Owner of CR 7010000014 — clean screening (credit is the issue)
  ['1000000014', {
    sanctions: { hit: false, lists: [] },
    pep: { hit: false, positions: [] },
    adverseMedia: { hit: false, articles: [] },
  }],

  // Authorized for CR 7010000015 — clean screening (credit score is the issue)
  ['1000000015', {
    sanctions: { hit: false, lists: [] },
    pep: { hit: false, positions: [] },
    adverseMedia: { hit: false, articles: [] },
  }],
]);

// ============================================================================
// Response Generators
// ============================================================================

function generateScreeningId(nationalId: string): string {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `SCR-${nationalId}-${today}`;
}

export function generateScreeningResponse(nationalId: string, fullName?: string): ScreeningResponse {
  const screeningId = generateScreeningId(nationalId);
  const checkedAt = new Date().toISOString();

  // Check test path lookup first
  const testData = testScreeningData.get(nationalId);
  if (testData) {
    return {
      screeningId,
      checkedAt,
      ...testData,
    };
  }

  // Fallback: clean result for unknown national IDs
  return {
    screeningId,
    checkedAt,
    sanctions: { hit: false, lists: [] },
    pep: { hit: false, positions: [] },
    adverseMedia: { hit: false, articles: [] },
  };
}
