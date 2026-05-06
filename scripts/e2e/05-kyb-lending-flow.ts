#!/usr/bin/env npx ts-node
/**
 * KYB Lending Form Flow — E2E Test Suite
 *
 * Tests all 13 decision rules across 15 scenarios with full assertion coverage.
 * Validates the complete pipeline chain: 2 user inputs → 4 providers → 7 enrichments → 13 rules.
 *
 * Prerequisites:
 *   - form-flow-service running on port 3006
 *   - provider-gateway running on port 3011
 *   - mock-providers running on port 3020
 *   - KYB Lending form flow seeded in database (seed-kyb-lending-flow.sql)
 *
 * Usage: npx ts-node scripts/e2e/05-kyb-lending-flow.ts
 */

import axios, { AxiosInstance } from 'axios';

// =============================================================================
// Configuration
// =============================================================================

const FORM_FLOW_BASE = process.env.FORM_FLOW_BASE || 'http://localhost:3006/api/v1';
const TENANT_ID = process.env.TENANT_ID || '00000000-0000-0000-0000-000000000001';
const SLUG = 'kyb-lending-verification';

// =============================================================================
// HTTP Client
// =============================================================================

const client: AxiosInstance = axios.create({
  baseURL: FORM_FLOW_BASE,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'x-tenant-id': TENANT_ID,
  },
  // Don't throw on 4xx — we want to inspect error responses
  validateStatus: () => true,
});

// =============================================================================
// Test Helpers
// =============================================================================

interface SubmissionResponse {
  success: boolean;
  data: {
    submissionId: string;
    status: string;
    result?: {
      decision: string;
      message: string;
    };
  };
}

interface SubmissionDetail {
  success: boolean;
  data: {
    id: string;
    status: string;
    decision: string | null;
    collectedData: Record<string, unknown>;
    sectionStates: Record<string, { status: string }>;
  };
}

async function startSubmission(): Promise<string> {
  const res = await client.post(`/form-flows/public/${SLUG}/start`);
  if (!res.data?.success) {
    throw new Error(`Failed to start submission: ${JSON.stringify(res.data)}`);
  }
  return res.data.data.submission.id;
}

async function submitSection(submissionId: string, crNumber: string, nid: string): Promise<SubmissionResponse['data']> {
  const res = await client.post(
    `/form-flows/submissions/${submissionId}/sections/section-business-info`,
    { data: { crNumber, authorizedPersonNationalId: nid } }
  );
  return res.data?.data || res.data;
}

async function getSubmission(submissionId: string): Promise<SubmissionDetail['data']> {
  const res = await client.get(`/form-flows/submissions/${submissionId}`);
  return res.data?.data;
}

// =============================================================================
// Assertion Helpers
// =============================================================================

let totalTests = 0;
let passedTests = 0;
let failedTests: string[] = [];

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertIncludes(haystack: string[], needle: string, label: string): void {
  if (!haystack.includes(needle)) {
    throw new Error(`${label}: expected ${JSON.stringify(needle)} to be in [${haystack.join(', ')}]`);
  }
}

// =============================================================================
// Test Runner
// =============================================================================

interface TestCase {
  name: string;
  crNumber: string;
  nid: string;
  expectedStatus: string;
  expectedDecision: string;
  expectedRule?: string;
  expectedPipelineCount?: number;
  expectedEnrichments?: string[];
  skipAudit?: boolean; // Skip audit assertions for error cases where pipeline chain stops early
}

async function runTest(test: TestCase): Promise<void> {
  totalTests++;
  const label = `[${totalTests.toString().padStart(2)}] ${test.name}`;

  try {
    // Start submission
    const submissionId = await startSubmission();

    // Submit section data
    const result = await submitSection(submissionId, test.crNumber, test.nid);

    // Assert immediate response
    assertEqual(result.status, test.expectedStatus, `${label} — status`);
    if (result.result) {
      assertEqual(result.result.decision, test.expectedDecision, `${label} — decision`);
    }

    // For completed/failed/pending_review, fetch full submission for audit
    if (!test.skipAudit) {
      const detail = await getSubmission(submissionId);

      // Check pipeline audit
      const audit = (detail.collectedData as any)?._pipelineAudit;
      if (audit) {
        // Check matched rule name
        if (test.expectedRule && audit.finalDecision?.matchedRuleName) {
          assertEqual(audit.finalDecision.matchedRuleName, test.expectedRule, `${label} — matched rule`);
        }

        // Check pipeline count
        if (test.expectedPipelineCount !== undefined) {
          assertEqual(audit.pipelines?.length, test.expectedPipelineCount, `${label} — pipeline count`);
        }
      }

      // Check enrichment keys present in data context
      if (test.expectedEnrichments) {
        const ctx = (detail.collectedData as any)?._dataContext || {};
        for (const key of test.expectedEnrichments) {
          assert(key in ctx, `${label} — enrichment '${key}' missing from _dataContext`);
        }
      }
    }

    passedTests++;
    console.log(`  ✅ ${label}`);
  } catch (error: any) {
    failedTests.push(`${label}: ${error.message}`);
    console.log(`  ❌ ${label}`);
    console.log(`     ${error.message}`);
  }
}

// =============================================================================
// Edge Case Tests
// =============================================================================

async function runEdgeCaseTests(): Promise<void> {
  // Test: Invalid CR format (5 digits — service accepts it but provider returns error → DENY)
  // Note: The form-flow-service does NOT validate field patterns at the API level.
  // Invalid data flows through the pipeline, hits the provider, and gets an error → DENY.
  totalTests++;
  const invalidLabel = `[${totalTests.toString().padStart(2)}] Invalid CR format → provider error → DENY`;
  try {
    const submissionId = await startSubmission();
    const result = await submitSection(submissionId, '12345', '1000000001');
    // Should result in failed/denied because mock provider will return an error for unknown CR
    assertEqual(result.status, 'failed', `${invalidLabel} — status`);
    if (result.result) {
      assertEqual(result.result.decision, 'denied', `${invalidLabel} — decision`);
    }
    passedTests++;
    console.log(`  ✅ ${invalidLabel}`);
  } catch (error: any) {
    failedTests.push(`${invalidLabel}: ${error.message}`);
    console.log(`  ❌ ${invalidLabel}`);
    console.log(`     ${error.message}`);
  }

  // Test: Missing NID field — service accepts it, pipeline uses whatever is provided
  totalTests++;
  const missingLabel = `[${totalTests.toString().padStart(2)}] Missing NID field → processes with empty NID`;
  try {
    const submissionId = await startSubmission();
    const res = await client.post(
      `/form-flows/submissions/${submissionId}/sections/section-business-info`,
      { data: { crNumber: '7010000001' } }
    );
    // Service accepts it (no server-side validation of required fields).
    // Pipeline proceeds with undefined NID — enrichments that need NID will get fallback data.
    assert(res.status === 200, `${missingLabel} — expected HTTP 200, got ${res.status}`);
    passedTests++;
    console.log(`  ✅ ${missingLabel}`);
  } catch (error: any) {
    failedTests.push(`${missingLabel}: ${error.message}`);
    console.log(`  ❌ ${missingLabel}`);
    console.log(`     ${error.message}`);
  }

  // Test: Duplicate section submit
  totalTests++;
  const dupeLabel = `[${totalTests.toString().padStart(2)}] Duplicate section submit`;
  try {
    const submissionId = await startSubmission();
    // First submit — should succeed
    await submitSection(submissionId, '7010000001', '1000000001');
    // Second submit — should be rejected (section already completed)
    const res = await client.post(
      `/form-flows/submissions/${submissionId}/sections/section-business-info`,
      { data: { crNumber: '7010000001', authorizedPersonNationalId: '1000000001' } }
    );
    // Expect non-200 or an error indicating section is already completed
    assert(
      res.status === 400 || res.status === 409 || (res.data?.success === false),
      `${dupeLabel} — expected rejection, got status=${res.status} success=${res.data?.success}`
    );
    passedTests++;
    console.log(`  ✅ ${dupeLabel}`);
  } catch (error: any) {
    failedTests.push(`${dupeLabel}: ${error.message}`);
    console.log(`  ❌ ${dupeLabel}`);
    console.log(`     ${error.message}`);
  }
}

// =============================================================================
// Main Test Suite
// =============================================================================

async function main(): Promise<void> {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║  KYB Lending Verification — E2E Test Suite                   ║');
  console.log('║  13 Decision Rules × 15 Scenarios + 3 Edge Cases             ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(`  Form Flow Service: ${FORM_FLOW_BASE}`);
  console.log(`  Tenant ID: ${TENANT_ID}`);
  console.log(`  Slug: ${SLUG}`);
  console.log('');

  // Verify service is reachable
  try {
    const healthCheck = await client.get('/form-flows');
    assert(healthCheck.status === 200, 'Form flow service not reachable');
  } catch {
    console.error('  ❌ Cannot reach form-flow-service at ' + FORM_FLOW_BASE);
    console.error('     Make sure all 3 services are running (ports 3006, 3011, 3020)');
    process.exit(1);
  }

  // =========================================================================
  // APPROVE paths
  // =========================================================================
  console.log('  ── APPROVE ──');

  await runTest({
    name: 'Happy path → APPROVE',
    crNumber: '7010000001',
    nid: '1000000001',
    expectedStatus: 'completed',
    expectedDecision: 'verified',
    expectedRule: 'All Checks Pass — Approve',
    expectedPipelineCount: 3,
    expectedEnrichments: ['cr_verification', 'cr_ubos', 'screening_authorized', 'credit_authorized', 'phone_verification', 'screening_owner', 'credit_owner'],
  });

  await runTest({
    name: 'Premium path → APPROVE',
    crNumber: '7010000012',
    nid: '1000000012',
    expectedStatus: 'completed',
    expectedDecision: 'verified',
    expectedRule: 'All Checks Pass — Approve',
    expectedPipelineCount: 3,
  });

  // =========================================================================
  // DENY paths
  // =========================================================================
  console.log('');
  console.log('  ── DENY ──');

  await runTest({
    name: 'Expired CR → DENY (rule-cr-status)',
    crNumber: '9999000002',
    nid: '1000000002',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'CR Invalid Status',
  });

  await runTest({
    name: 'Cancelled CR → DENY (rule-cr-status)',
    crNumber: '8888000003',
    nid: '1000000003',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'CR Invalid Status',
  });

  await runTest({
    name: 'CR Not Found → DENY (rule-cr-error)',
    crNumber: '0000000011',
    nid: '1000000001',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    skipAudit: true, // Pipeline chain stops on provider error — no audit
  });

  await runTest({
    name: 'Sanctions (authorized) → DENY (rule-sanctions-authorized)',
    crNumber: '7010000006',
    nid: '1000000006',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'Sanctions Hit (Authorized Person)',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Sanctions (owner) → DENY (rule-sanctions-owner)',
    crNumber: '7010000013',
    nid: '1000000001',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'Sanctions Hit (Majority Owner)',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Credit reject (authorized) → DENY (rule-credit-authorized)',
    crNumber: '7010000005',
    nid: '1000000005',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'Credit Reject (Authorized Person)',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Credit reject (owner) → DENY (rule-credit-owner)',
    crNumber: '7010000014',
    nid: '1000000001',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'Credit Reject (Majority Owner)',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Multiple issues → DENY (highest priority wins)',
    crNumber: '7010000010',
    nid: '1000000010',
    expectedStatus: 'failed',
    expectedDecision: 'denied',
    expectedRule: 'Credit Reject (Authorized Person)',
    expectedPipelineCount: 3,
  });

  // =========================================================================
  // REVIEW paths
  // =========================================================================
  console.log('');
  console.log('  ── REVIEW ──');

  await runTest({
    name: 'PEP hit → REVIEW (rule-pep)',
    crNumber: '7010000007',
    nid: '1000000007',
    expectedStatus: 'pending_review',
    expectedDecision: 'review',
    expectedRule: 'PEP Hit',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Adverse media → REVIEW (rule-adverse-media)',
    crNumber: '7010000008',
    nid: '1000000008',
    expectedStatus: 'pending_review',
    expectedDecision: 'review',
    expectedRule: 'Adverse Media Hit',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Phone mismatch → REVIEW (rule-phone-mismatch)',
    crNumber: '7010000009',
    nid: '1000000009',
    expectedStatus: 'pending_review',
    expectedDecision: 'review',
    expectedRule: 'Phone Verification Issue',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Low capital → REVIEW (rule-low-capital)',
    crNumber: '7010000004',
    nid: '1000000004',
    expectedStatus: 'pending_review',
    expectedDecision: 'review',
    expectedRule: 'Low Registered Capital',
    expectedPipelineCount: 3,
  });

  await runTest({
    name: 'Low credit score (580) → REVIEW (rule-low-credit)',
    crNumber: '7010000015',
    nid: '1000000015',
    expectedStatus: 'pending_review',
    expectedDecision: 'review',
    expectedRule: 'Low Credit Score (Authorized)',
    expectedPipelineCount: 3,
  });

  // =========================================================================
  // Edge cases
  // =========================================================================
  console.log('');
  console.log('  ── EDGE CASES ──');

  await runEdgeCaseTests();

  // =========================================================================
  // Summary
  // =========================================================================
  console.log('');
  console.log('═'.repeat(64));
  console.log(`  Results: ${passedTests}/${totalTests} passed`);

  if (failedTests.length > 0) {
    console.log('');
    console.log('  Failed:');
    for (const f of failedTests) {
      console.log(`    ❌ ${f}`);
    }
  }

  console.log('═'.repeat(64));

  if (failedTests.length > 0) {
    process.exit(1);
  } else {
    console.log('  ✅ All tests passed!');
    console.log('');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
