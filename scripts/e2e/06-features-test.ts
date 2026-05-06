#!/usr/bin/env npx ts-node
/**
 * Salis Platform — Feature E2E Test Suite
 *
 * Tests the recently shipped features against the production API:
 *   0. Setup — creates test verifications via orchestrator execute
 *   1. Verification List & Detail
 *   2. Override Decision (manual review)
 *   3. Notes (add + list)
 *   4. Webhook CRUD (create, list, get, update, rotate, deliveries, test, delete)
 *   5. Webhook Event Types
 *   6. Negative / validation tests
 *
 * Usage: npx ts-node scripts/e2e/06-features-test.ts
 *
 * Environment:
 *   API_BASE_URL   — defaults to https://api.salisverify.com/api/v1
 *   TEST_TENANT_ID — defaults to 00000000-0000-0000-0000-000000000001
 */

import axios, { AxiosInstance } from 'axios';

// ─── Config ─────────────────────────────────────────────────────────────────
const API_BASE_URL = process.env.API_BASE_URL || 'https://api.salisverify.com/api/v1';
const TEST_TENANT_ID = process.env.TEST_TENANT_ID || '00000000-0000-0000-0000-000000000001';

const client: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'x-tenant-id': TEST_TENANT_ID,
  },
  // Don't throw on non-2xx so we can inspect status codes
  validateStatus: () => true,
});

// ─── Helpers ────────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
let skipped = 0;

function unwrap(responseData: any): any {
  // Handle API Gateway response envelope { success, data, meta }
  if (responseData && typeof responseData === 'object' && 'success' in responseData) {
    if (responseData.success) return responseData.data;
    const msg = responseData.errors?.[0]?.message || 'API error';
    throw new Error(msg);
  }
  return responseData;
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✅ ${name}`);
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`  ❌ ${name} — ${msg}`);
  }
}

function skip(name: string, reason: string): void {
  skipped++;
  console.log(`  ⏭️  ${name} — SKIPPED: ${reason}`);
}

// ─── State shared across tests ──────────────────────────────────────────────

let firstVerificationId: string | null = null;
let reviewVerificationId: string | null = null;
let createdWebhookId: string | null = null;

// ═══════════════════════════════════════════════════════════════════════════
// SETUP: Create test verifications via orchestrator
// ═══════════════════════════════════════════════════════════════════════════

async function setup() {
  console.log('\n🔧 Setup: Creating test verifications');

  // Check if verifications already exist
  const listRes = await client.get('/orchestrator/verifications', { params: { page: 1, limit: 5 } });
  if (listRes.status === 200) {
    const data = unwrap(listRes.data);
    if (data.items && data.items.length > 0) {
      firstVerificationId = data.items[0].id;
      const reviewItem = data.items.find((v: any) =>
        v.finalDecision === 'review' || v.status === 'review_required'
      );
      if (reviewItem) reviewVerificationId = reviewItem.id;
      console.log(`  Found ${data.items.length} existing verifications (first: ${firstVerificationId})`);
      if (reviewVerificationId) {
        console.log(`  Found review_required verification: ${reviewVerificationId}`);
      }
    }
  }

  // If no verifications exist, create them via the orchestrator execute endpoint
  if (!firstVerificationId) {
    console.log('  No verifications found — creating via orchestrator execute-by-slug...');

    // Create an "approved" verification (CR 1010000001 / NID 1000000001)
    try {
      const res = await client.post('/orchestrator/execute-by-slug', {
        workflowSlug: 'kyb_saudi_verification',
        subject: { type: 'business', businessName: 'E2E Test Company' },
        metadata: { source: 'e2e-test', crNumber: '1010000001', authorizedPersonNationalId: '1000000001' },
      });
      if (res.status === 200) {
        const data = unwrap(res.data);
        firstVerificationId = data.verification?.id || null;
        console.log(`  ✅ Created approved verification: ${firstVerificationId}`);
      } else {
        console.log(`  ⚠️  execute-by-slug returned ${res.status}: ${JSON.stringify(res.data).slice(0, 200)}`);

        // Fallback: Create via form-flow submission
        console.log('  Trying form-flow submission fallback...');
        const subRes = await client.post('/form-flows/350389f7-f35c-4cd6-b967-6e8e58fa644a/submissions', {});
        if (subRes.status === 200 || subRes.status === 201) {
          const subData = unwrap(subRes.data);
          const submitRes = await client.post(
            `/form-flows/submissions/${subData.id}/sections/section-business-info`,
            { data: { crNumber: '1010000001', authorizedPersonNationalId: '1000000001' } }
          );
          if (submitRes.status === 200 || submitRes.status === 201) {
            console.log('  ✅ Form-flow submission completed');
          }
        }

        // Check again for verifications
        const retryRes = await client.get('/orchestrator/verifications', { params: { page: 1, limit: 5 } });
        if (retryRes.status === 200) {
          const retryData = unwrap(retryRes.data);
          if (retryData.items?.length > 0) {
            firstVerificationId = retryData.items[0].id;
          }
        }
      }
    } catch (err) {
      console.log(`  ⚠️  Failed to create verification: ${(err as Error).message}`);
    }
  }

  // Create a "review_required" verification if we don't have one
  if (!reviewVerificationId) {
    console.log('  Creating review_required verification...');
    try {
      const res = await client.post('/orchestrator/execute-by-slug', {
        workflowSlug: 'kyb_saudi_verification',
        subject: { type: 'business', businessName: 'E2E Review Test Corp' },
        metadata: { source: 'e2e-test', crNumber: '7010000015', authorizedPersonNationalId: '1000000015' },
      });
      if (res.status === 200) {
        const data = unwrap(res.data);
        const decision = data.decision?.decision;
        reviewVerificationId = data.verification?.id || null;
        console.log(`  ✅ Created verification with decision '${decision}': ${reviewVerificationId}`);
      } else {
        console.log(`  ⚠️  execute-by-slug returned ${res.status}`);
      }
    } catch (err) {
      console.log(`  ⚠️  Failed to create review verification: ${(err as Error).message}`);
    }
  }

  // If still no review verification, search more carefully
  if (!reviewVerificationId && firstVerificationId) {
    const searchRes = await client.get('/orchestrator/verifications', { params: { limit: 50 } });
    if (searchRes.status === 200) {
      const searchData = unwrap(searchRes.data);
      const reviewItem = searchData.items?.find((v: any) =>
        v.finalDecision === 'review' || v.status === 'review_required'
      );
      if (reviewItem) {
        reviewVerificationId = reviewItem.id;
        console.log(`  Found review_required verification: ${reviewVerificationId}`);
      }
    }
  }

  console.log(`  Setup complete: first=${firstVerificationId}, review=${reviewVerificationId}`);
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 1: VERIFICATION LIST & DETAIL
// ═══════════════════════════════════════════════════════════════════════════

async function suiteVerifications() {
  console.log('\n📋 Suite 1: Verification List & Detail');

  await test('List verifications returns paginated results', async () => {
    const res = await client.get('/orchestrator/verifications', { params: { page: 1, limit: 5 } });
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 300)}`);
    const data = unwrap(res.data);
    assert(Array.isArray(data.items), 'Expected items array');
    assert(typeof data.total === 'number', 'Expected total number');
    assert(typeof data.page === 'number', 'Expected page number');
    assert(typeof data.totalPages === 'number', 'Expected totalPages number');
    if (data.items.length > 0 && !firstVerificationId) {
      firstVerificationId = data.items[0].id;
    }
  });

  if (!firstVerificationId) {
    skip('Get verification detail', 'No verifications available');
    return;
  }

  await test('Get verification detail', async () => {
    const res = await client.get(`/orchestrator/verifications/${firstVerificationId}`);
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 300)}`);
    const data = unwrap(res.data);
    assert(data.id === firstVerificationId, 'ID mismatch');
    assert(typeof data.status === 'string', 'Expected status string');
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 2: OVERRIDE DECISION
// ═══════════════════════════════════════════════════════════════════════════

async function suiteOverride() {
  console.log('\n⚖️  Suite 2: Override Decision');

  if (!reviewVerificationId) {
    skip('Override decision to approved', 'No review_required verification found');
    skip('Verify original decision preserved', 'No review_required verification found');
    return;
  }

  await test('Override decision to approved', async () => {
    const res = await client.patch(`/orchestrator/verifications/${reviewVerificationId}/decision`, {
      decision: 'approved',
      reason: 'E2E test override — approved by test script',
    });
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(data.status === 'completed', `Expected status=completed got ${data.status}`);
    assert(data.finalDecision === 'approved', `Expected finalDecision=approved got ${data.finalDecision}`);
  });

  await test('Verify original decision preserved after override', async () => {
    const res = await client.get(`/orchestrator/verifications/${reviewVerificationId}`);
    assert(res.status === 200, `Expected 200 got ${res.status}`);
    const data = unwrap(res.data);
    assert(data.originalDecision != null, 'Expected originalDecision to be populated');
    assert(data.overrideReason != null, 'Expected overrideReason to be populated');
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 3: NOTES
// ═══════════════════════════════════════════════════════════════════════════

async function suiteNotes() {
  console.log('\n📝 Suite 3: Notes');

  const targetId = firstVerificationId;
  if (!targetId) {
    skip('Add note', 'No verification found');
    skip('List notes', 'No verification found');
    return;
  }

  await test('Add a note to verification', async () => {
    const res = await client.post(`/orchestrator/verifications/${targetId}/notes`, {
      content: 'E2E test note — created by 06-features-test.ts',
    });
    assert(res.status === 201, `Expected 201 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(typeof data.id === 'string', 'Expected note id');
    assert(data.content.includes('E2E test note'), 'Expected note content');
  });

  await test('List notes shows newly added note', async () => {
    const res = await client.get(`/orchestrator/verifications/${targetId}/notes`);
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(Array.isArray(data), 'Expected notes array');
    const found = data.find((n: any) => n.content && n.content.includes('E2E test note'));
    assert(!!found, 'Expected to find the E2E test note in list');
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 4: WEBHOOK CRUD
// ═══════════════════════════════════════════════════════════════════════════

async function suiteWebhookCrud() {
  console.log('\n🔗 Suite 4: Webhook CRUD');

  await test('Create webhook endpoint', async () => {
    const res = await client.post('/orchestrator/webhooks', {
      url: 'https://webhook.site/e2e-test-salis',
      events: ['verification.completed', 'verification.approved'],
      description: 'E2E test endpoint',
    });
    assert(res.status === 201, `Expected 201 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(typeof data.id === 'string', 'Expected endpoint id');
    assert(data.secret && data.secret.startsWith('whsec_'), `Expected secret starting with whsec_, got: ${data.secret?.slice(0, 20)}`);
    assert(data.url === 'https://webhook.site/e2e-test-salis', 'Expected URL match');
    createdWebhookId = data.id;
  });

  await test('List webhook endpoints includes new one', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    const res = await client.get('/orchestrator/webhooks');
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(Array.isArray(data), 'Expected endpoints array');
    const found = data.find((e: any) => e.id === createdWebhookId);
    assert(!!found, 'Expected to find created endpoint in list');
  });

  await test('Get single webhook endpoint', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    const res = await client.get(`/orchestrator/webhooks/${createdWebhookId}`);
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(data.id === createdWebhookId, 'ID mismatch');
    assert(data.description === 'E2E test endpoint', 'Description mismatch');
  });

  await test('Update webhook endpoint', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    const res = await client.put(`/orchestrator/webhooks/${createdWebhookId}`, {
      description: 'Updated E2E endpoint',
      isActive: false,
    });
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(data.description === 'Updated E2E endpoint', `Description not updated: ${data.description}`);
    assert(data.isActive === false, `isActive not updated: ${data.isActive}`);
  });

  await test('Rotate webhook secret', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    const res = await client.post(`/orchestrator/webhooks/${createdWebhookId}/rotate-secret`);
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(data.secret && data.secret.startsWith('whsec_'), `Expected new secret starting with whsec_, got: ${data.secret?.slice(0, 20)}`);
  });

  await test('List webhook deliveries returns correct structure', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    const res = await client.get(`/orchestrator/webhooks/${createdWebhookId}/deliveries`);
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(Array.isArray(data.items), 'Expected items array');
    assert(typeof data.total === 'number', 'Expected total number');
    assert(typeof data.totalPages === 'number', `Expected totalPages number, got ${typeof data.totalPages}`);
  });

  await test('Test webhook endpoint returns response', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    // Re-enable for testing
    await client.put(`/orchestrator/webhooks/${createdWebhookId}`, { isActive: true });
    const res = await client.post(`/orchestrator/webhooks/${createdWebhookId}/test`);
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(typeof data.success === 'boolean', 'Expected success boolean in test response');
  });

  await test('Delete webhook endpoint', async () => {
    if (!createdWebhookId) throw new Error('No webhook created');
    const res = await client.delete(`/orchestrator/webhooks/${createdWebhookId}`);
    assert(res.status === 204, `Expected 204 got ${res.status}: ${JSON.stringify(res.data).slice(0, 300)}`);
    // Verify it's gone
    const getRes = await client.get(`/orchestrator/webhooks/${createdWebhookId}`);
    assert(getRes.status === 404, `Expected 404 after delete, got ${getRes.status}`);
    createdWebhookId = null; // Clean up
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 5: WEBHOOK EVENT TYPES
// ═══════════════════════════════════════════════════════════════════════════

async function suiteEventTypes() {
  console.log('\n📡 Suite 5: Webhook Event Types');

  await test('List all event types returns 5 types', async () => {
    const res = await client.get('/orchestrator/webhooks/events/list');
    assert(res.status === 200, `Expected 200 got ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`);
    const data = unwrap(res.data);
    assert(Array.isArray(data), 'Expected array of event types');
    assert(data.length === 5, `Expected 5 event types, got ${data.length}`);
    assert(data.includes('verification.completed'), 'Missing verification.completed');
    assert(data.includes('verification.approved'), 'Missing verification.approved');
    assert(data.includes('verification.denied'), 'Missing verification.denied');
    assert(data.includes('verification.review_required'), 'Missing verification.review_required');
    assert(data.includes('verification.decision_overridden'), 'Missing verification.decision_overridden');
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 6: NEGATIVE / VALIDATION TESTS
// ═══════════════════════════════════════════════════════════════════════════

async function suiteNegative() {
  console.log('\n🚫 Suite 6: Negative / Validation Tests');

  await test('Create webhook with HTTP URL returns 400', async () => {
    const res = await client.post('/orchestrator/webhooks', {
      url: 'http://not-https.example.com',
      events: ['verification.completed'],
    });
    assert(res.status === 400, `Expected 400 got ${res.status}`);
  });

  await test('Override with missing reason returns 400', async () => {
    const targetId = firstVerificationId || '00000000-0000-0000-0000-000000000000';
    const res = await client.patch(`/orchestrator/verifications/${targetId}/decision`, {
      decision: 'approved',
      // reason intentionally omitted
    });
    assert(res.status === 400, `Expected 400 got ${res.status}`);
  });

  await test('Get webhook with invalid UUID returns proper error', async () => {
    const res = await client.get('/orchestrator/webhooks/not-a-valid-uuid');
    // Should get 500 (InternalServerError) with a descriptive message, not a crash
    assert(res.status >= 400, `Expected error status got ${res.status}`);
    // Verify we get the response envelope with error details
    assert(res.data && typeof res.data === 'object', 'Expected error response object');
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// RUNNER
// ═══════════════════════════════════════════════════════════════════════════

async function main() {
  console.log('='.repeat(60));
  console.log('  Salis Platform — Feature E2E Test Suite');
  console.log(`  API: ${API_BASE_URL}`);
  console.log(`  Tenant: ${TEST_TENANT_ID}`);
  console.log('='.repeat(60));

  // Verify API is reachable
  try {
    const healthRes = await client.get('/orchestrator/verifications', { params: { page: 1, limit: 1 } });
    if (healthRes.status !== 200) {
      console.error(`\n❌ API not reachable: GET /orchestrator/verifications returned ${healthRes.status}`);
      console.error(`   Response: ${JSON.stringify(healthRes.data).slice(0, 300)}`);
      process.exit(1);
    }
    console.log('\n🟢 API health check passed');
  } catch (err) {
    console.error(`\n❌ API not reachable: ${(err as Error).message}`);
    process.exit(1);
  }

  // Setup: ensure test data exists
  await setup();

  await suiteVerifications();
  await suiteOverride();
  await suiteNotes();
  await suiteWebhookCrud();
  await suiteEventTypes();
  await suiteNegative();

  // Clean up any leftover webhook (in case test failed mid-way)
  if (createdWebhookId) {
    try {
      await client.delete(`/orchestrator/webhooks/${createdWebhookId}`);
      console.log(`\n🧹 Cleaned up leftover webhook endpoint: ${createdWebhookId}`);
    } catch {}
  }

  console.log('\n' + '='.repeat(60));
  console.log(`  Results: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  console.log('='.repeat(60));

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
