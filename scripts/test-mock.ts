/**
 * Salis Platform - Mock Integration Test
 *
 * This script tests the verification flow using mocked data.
 * Run with: npx ts-node scripts/test-mock.ts
 */

// Mock data
const mockWorkflow = {
  steps: [
    { id: 'step_credit', name: 'Credit Check', providerCode: 'equifax', checkType: 'credit_report', required: true, timeout: 60 },
    { id: 'step_identity', name: 'Identity Check', providerCode: 'equifax', checkType: 'identity_check', required: true, timeout: 60 },
    { id: 'step_aml', name: 'AML Screening', providerCode: 'ofac', checkType: 'aml_screening', required: true, timeout: 30 },
  ],
  settings: { executeParallel: false, stopOnFirstFailure: false },
};

const mockRules = [
  {
    name: 'Auto-Approve High Credit',
    priority: 100,
    conditions: {
      logic: 'AND',
      conditions: [
        { field: '$.checks.step_credit.data.creditScore', operator: 'greater_than_or_equals', value: 700 },
        { field: '$.checks.step_aml.data.watchlistMatch', operator: 'equals', value: false },
      ],
    },
    action: { decision: 'approved', reason: 'High credit score and clean AML' },
  },
  {
    name: 'Deny Low Credit',
    priority: 90,
    conditions: {
      logic: 'AND',
      conditions: [{ field: '$.checks.step_credit.data.creditScore', operator: 'less_than', value: 500 }],
    },
    action: { decision: 'denied', reason: 'Credit score below minimum threshold' },
  },
  {
    name: 'Review AML Match',
    priority: 95,
    conditions: {
      logic: 'AND',
      conditions: [{ field: '$.checks.step_aml.data.watchlistMatch', operator: 'equals', value: true }],
    },
    action: { decision: 'review', reason: 'AML watchlist match requires review' },
  },
];

// Simulated provider responses
function mockProviderCheck(providerCode: string, checkType: string, input: any) {
  const firstName = (input.firstName || '').toLowerCase();
  const lastName = (input.lastName || '').toLowerCase();
  const businessName = (input.businessName || '').toLowerCase();

  if (providerCode === 'equifax') {
    if (checkType === 'credit_report') {
      let creditScore = 650;
      if (firstName === 'john') creditScore = 720;
      else if (firstName === 'jane') creditScore = 480;
      else if (firstName === 'bob') creditScore = 620;

      return {
        status: 'completed',
        data: {
          creditScore,
          scoreModel: 'FICO Score 8',
          tradelines: Math.floor(creditScore / 80),
        },
      };
    }
    if (checkType === 'identity_check') {
      const identityMatch = firstName !== 'mismatch';
      return {
        status: 'completed',
        data: {
          identityMatch,
          nameMatch: identityMatch,
          dobMatch: identityMatch,
        },
      };
    }
  }

  if (providerCode === 'ofac') {
    const watchlistMatch = lastName === 'testdeny' || businessName.includes('international trading');
    return {
      status: 'completed',
      data: {
        watchlistMatch,
        pepMatch: false,
        matchedLists: watchlistMatch ? ['OFAC-SDN'] : [],
      },
    };
  }

  return { status: 'completed', data: {} };
}

// Simulated rule evaluation
function evaluateCondition(condition: any, context: any): boolean {
  const { field, operator, value } = condition;

  // Extract value from context using simplified path
  const pathParts = field.replace('$.', '').split('.');
  let actualValue: any = context;
  for (const part of pathParts) {
    actualValue = actualValue?.[part];
  }

  switch (operator) {
    case 'equals':
      return actualValue === value;
    case 'not_equals':
      return actualValue !== value;
    case 'greater_than':
      return actualValue > value;
    case 'greater_than_or_equals':
      return actualValue >= value;
    case 'less_than':
      return actualValue < value;
    case 'less_than_or_equals':
      return actualValue <= value;
    default:
      return false;
  }
}

function evaluateRules(rules: any[], context: any): any {
  // Sort by priority (highest first)
  const sortedRules = [...rules].sort((a, b) => b.priority - a.priority);

  for (const rule of sortedRules) {
    const { conditions, action } = rule;
    let match = true;

    if (conditions.conditions.length === 0) {
      // Default rule
      match = true;
    } else if (conditions.logic === 'AND') {
      match = conditions.conditions.every((c: any) => evaluateCondition(c, context));
    } else if (conditions.logic === 'OR') {
      match = conditions.conditions.some((c: any) => evaluateCondition(c, context));
    }

    if (match) {
      console.log(`  Rule matched: "${rule.name}"`);
      return {
        decision: action.decision,
        reasons: [action.reason],
        riskScore: action.decision === 'approved' ? 20 : action.decision === 'denied' ? 80 : 50,
        riskLevel: action.decision === 'approved' ? 'low' : action.decision === 'denied' ? 'high' : 'medium',
      };
    }
  }

  // Default
  return { decision: 'review', reasons: ['No matching rules'], riskScore: 50, riskLevel: 'medium' };
}

// Main verification flow
async function runVerification(subject: any) {
  console.log('\n========================================');
  console.log(`Verification for: ${subject.firstName || subject.businessName}`);
  console.log('========================================\n');

  // Step 1: Execute workflow steps
  console.log('Step 1: Executing workflow checks...');
  const checks: any = {};

  for (const step of mockWorkflow.steps) {
    console.log(`  - ${step.name} (${step.providerCode}/${step.checkType})`);
    const result = mockProviderCheck(step.providerCode, step.checkType, subject);
    checks[step.id] = {
      providerCode: step.providerCode,
      checkType: step.checkType,
      status: result.status,
      data: result.data,
    };
    console.log(`    Result: ${JSON.stringify(result.data)}`);
  }

  // Step 2: Build decision context
  console.log('\nStep 2: Building decision context...');
  const decisionContext = {
    subject,
    checks,
    metadata: {},
  };

  // Step 3: Evaluate rules
  console.log('\nStep 3: Evaluating decision rules...');
  const decision = evaluateRules(mockRules, decisionContext);

  // Step 4: Return result
  console.log('\n----------------------------------------');
  console.log('VERIFICATION RESULT:');
  console.log('----------------------------------------');
  console.log(`Decision: ${decision.decision.toUpperCase()}`);
  console.log(`Risk Score: ${decision.riskScore}`);
  console.log(`Risk Level: ${decision.riskLevel}`);
  console.log(`Reasons: ${decision.reasons.join(', ')}`);
  console.log('----------------------------------------\n');

  return { checks, decision };
}

// Test cases
async function runTests() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║  SALIS PLATFORM - VERIFICATION TESTS   ║');
  console.log('╚════════════════════════════════════════╝');

  // Test 1: Should APPROVE - John Doe (high credit, clean AML)
  await runVerification({
    type: 'individual',
    firstName: 'John',
    lastName: 'Doe',
    ssn: '123-45-6789',
    dateOfBirth: '1985-03-15',
  });

  // Test 2: Should DENY - Jane Smith (low credit)
  await runVerification({
    type: 'individual',
    firstName: 'Jane',
    lastName: 'Smith',
    ssn: '987-65-4321',
    dateOfBirth: '1990-07-22',
  });

  // Test 3: Should REVIEW - Bob with AML match
  await runVerification({
    type: 'individual',
    firstName: 'Bob',
    lastName: 'Testdeny', // This triggers AML match
    ssn: '555-12-3456',
  });

  // Test 4: Should REVIEW - Business with suspicious name
  await runVerification({
    type: 'business',
    businessName: 'Acme International Trading LLC',
    ein: '12-3456789',
  });

  console.log('\n╔════════════════════════════════════════╗');
  console.log('║           ALL TESTS COMPLETE           ║');
  console.log('╚════════════════════════════════════════╝\n');
}

// Run tests
runTests().catch(console.error);
