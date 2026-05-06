/**
 * Production KYB Verification Form Flow Creator
 *
 * This script creates a complete KYB (Know Your Business) verification form flow
 * that uses REAL provider integrations with proper decision rules.
 *
 * Provider Used: mock_wathiq (Mock Saudi Commercial Registry)
 * - Connects to local mock server at localhost:3020
 * - Response structure matches REAL Wathiq API
 *
 * To run:
 *   npx ts-node scripts/create-kyb-form-flow.ts
 *
 * Prerequisites:
 * 1. Database must be seeded with mock_wathiq provider (run seed-mock-wathiq.sql)
 * 2. Tenant must exist and be configured
 * 3. Provider must be configured for the tenant
 */

import { v4 as uuidv4 } from 'uuid';
import type {
  FormFlow,
  FormSection,
  EnrichmentPipeline,
  DecisionRule,
  FormFlowField,
} from '../services/form-flow-service/src/dto/form-flow.dto';

// ============================================================================
// Configuration
// ============================================================================

const TENANT_ID = process.env.TENANT_ID || 'test-tenant-123';
const FORM_FLOW_ID = uuidv4();
const PIPELINE_ID = uuidv4();

// ============================================================================
// Form Flow Definition
// ============================================================================

/**
 * Section 1: Business Information (User Input)
 * Collects the CR National Number from the user
 */
const businessInfoSection: FormSection = {
  id: 'section-business-info',
  name: 'Business Information',
  description: 'Enter your Saudi Commercial Registration details',
  order: 1,
  sectionType: 'visible',
  trigger: {
    type: 'initial',
  },
  fields: [
    {
      id: 'field-cr-number',
      name: 'crNationalNumber',
      label: 'CR National Number',
      type: 'text',
      required: true,
      visible: true,
      source: { type: 'user_input' },
      placeholder: '7013995753',
      helpText: '10-digit Saudi Commercial Registration national number. For testing: use 0000... for not found, 9999... for expired, 8888... for cancelled.',
      validation: {
        pattern: '^[0-9]{10}$',
        minLength: 10,
        maxLength: 10,
      },
    },
    {
      id: 'field-business-name',
      name: 'expectedBusinessName',
      label: 'Expected Business Name (Optional)',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'user_input' },
      placeholder: 'Company name for verification',
      helpText: 'Optional: Enter the expected business name for additional verification',
    },
  ],
  onComplete: {
    type: 'run_pipeline',
    pipelineId: PIPELINE_ID,
  },
};

/**
 * Section 2: Verification Results (Silent - Auto-filled)
 * This section is automatically populated from the Wathiq API response
 */
const verificationResultsSection: FormSection = {
  id: 'section-verification-results',
  name: 'Verification Results',
  description: 'Business registration verification details',
  order: 2,
  sectionType: 'silent',
  trigger: {
    type: 'on_workflow_result',
    sourceSectionId: 'section-business-info',
    workflowResult: 'verified',
  },
  fields: [
    // Basic info from Wathiq response
    {
      id: 'field-verified-name',
      name: 'verifiedBusinessName',
      label: 'Verified Business Name',
      type: 'text',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.name',
      },
    },
    {
      id: 'field-cr-number-verified',
      name: 'verifiedCrNumber',
      label: 'CR Number',
      type: 'text',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.crNumber',
      },
    },
    {
      id: 'field-status-id',
      name: 'statusId',
      label: 'Status ID',
      type: 'number',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.status.id',
      },
    },
    {
      id: 'field-status-name',
      name: 'statusName',
      label: 'Status',
      type: 'text',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.status.name',
      },
    },
    {
      id: 'field-capital',
      name: 'crCapital',
      label: 'Registered Capital',
      type: 'number',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.crCapital',
      },
    },
    {
      id: 'field-city',
      name: 'headquarterCity',
      label: 'Headquarters City',
      type: 'text',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.headquarterCityName',
      },
    },
    {
      id: 'field-entity-type',
      name: 'entityType',
      label: 'Entity Type',
      type: 'text',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.entityType.formName',
      },
    },
    {
      id: 'field-issue-date',
      name: 'issueDate',
      label: 'Issue Date',
      type: 'text',
      required: false,
      visible: true,
      source: {
        type: 'workflow_response',
        fieldPath: 'wathiq_fullinfo.data.issueDateGregorian',
      },
    },
  ],
  onComplete: {
    type: 'evaluate_rules',
  },
};

/**
 * Enrichment Pipeline
 * Calls the mock_wathiq provider to get business registration details
 */
const verificationPipeline: EnrichmentPipeline = {
  id: PIPELINE_ID,
  name: 'KYB Verification Pipeline',
  triggerAfterSections: ['section-business-info'],
  enrichments: [
    {
      id: 'enrichment-wathiq-fullinfo',
      name: 'Wathiq Full Business Info',
      provider: 'mock_wathiq',
      checkType: 'fullinfo',
      inputMapping: {
        id: 'input.crNationalNumber', // Maps to the user-provided CR number
      },
      outputKey: 'wathiq_fullinfo',
      parallel: false,
      optional: false,
      timeout: 30,
    },
  ],
  onComplete: {
    type: 'evaluate_decision_rules',
  },
};

/**
 * Decision Rules
 * Based on REAL Wathiq API response structure
 *
 * Status IDs from Wathiq:
 * - 1: نشط (Active) - APPROVE
 * - 2: منتهي (Expired) - DENY
 * - 3: ملغي (Cancelled) - DENY
 * - 4: قيد المراجعة (Under Review) - REVIEW
 */
const decisionRules: DecisionRule[] = [
  // Rule 1: Deny if provider returned error (CR not found)
  {
    id: 'rule-provider-error',
    name: 'Provider Error - CR Not Found',
    priority: 100, // Highest priority
    conditions: {
      logic: 'OR',
      conditions: [
        {
          field: 'wathiq_fullinfo.status',
          operator: 'equals',
          value: 'error',
        },
        {
          field: 'wathiq_fullinfo',
          operator: 'not_exists',
        },
      ],
    },
    action: {
      type: 'deny',
      message: 'Business registration not found',
      reason: 'The provided CR National Number was not found in the Saudi Commercial Registry',
    },
  },
  // Rule 2: Deny if CR status is Cancelled (id: 3)
  {
    id: 'rule-cr-cancelled',
    name: 'CR Cancelled',
    priority: 95,
    conditions: {
      logic: 'AND',
      conditions: [
        {
          field: 'wathiq_fullinfo.data.status.id',
          operator: 'equals',
          value: 3,
        },
      ],
    },
    action: {
      type: 'deny',
      message: 'Business registration has been cancelled',
      reason: 'The Commercial Registration has been cancelled and is no longer valid',
    },
  },
  // Rule 3: Deny if CR status is Expired (id: 2)
  {
    id: 'rule-cr-expired',
    name: 'CR Expired',
    priority: 90,
    conditions: {
      logic: 'AND',
      conditions: [
        {
          field: 'wathiq_fullinfo.data.status.id',
          operator: 'equals',
          value: 2,
        },
      ],
    },
    action: {
      type: 'deny',
      message: 'Business registration has expired',
      reason: 'The Commercial Registration has expired. Please renew before proceeding.',
    },
  },
  // Rule 4: Review if CR status is Under Review (id: 4)
  {
    id: 'rule-cr-under-review',
    name: 'CR Under Review',
    priority: 85,
    conditions: {
      logic: 'AND',
      conditions: [
        {
          field: 'wathiq_fullinfo.data.status.id',
          operator: 'equals',
          value: 4,
        },
      ],
    },
    action: {
      type: 'review',
      message: 'Business registration is under review',
      reason: 'The Commercial Registration is currently under review by the authorities. Manual verification required.',
    },
  },
  // Rule 5: Review if capital is below minimum threshold
  {
    id: 'rule-low-capital',
    name: 'Low Capital Review',
    priority: 80,
    conditions: {
      logic: 'AND',
      conditions: [
        {
          field: 'wathiq_fullinfo.data.status.id',
          operator: 'equals',
          value: 1, // Active
        },
        {
          field: 'wathiq_fullinfo.data.crCapital',
          operator: 'less_than',
          value: 10000, // Minimum capital threshold
        },
      ],
    },
    action: {
      type: 'review',
      message: 'Business capital below minimum threshold',
      reason: 'The registered capital is below the minimum requirement. Manual review needed.',
    },
  },
  // Rule 6: Review if company is in liquidation
  {
    id: 'rule-in-liquidation',
    name: 'Company In Liquidation',
    priority: 75,
    conditions: {
      logic: 'AND',
      conditions: [
        {
          field: 'wathiq_fullinfo.data.inLiquidationProcess',
          operator: 'equals',
          value: true,
        },
      ],
    },
    action: {
      type: 'review',
      message: 'Company is in liquidation process',
      reason: 'The company is currently undergoing liquidation. Manual review required.',
    },
  },
  // Rule 7: Approve if CR is Active (id: 1) with sufficient capital
  {
    id: 'rule-approve-active',
    name: 'Approve Active CR',
    priority: 50,
    conditions: {
      logic: 'AND',
      conditions: [
        {
          field: 'wathiq_fullinfo.data.status.id',
          operator: 'equals',
          value: 1, // Active
        },
        {
          field: 'wathiq_fullinfo.data.crCapital',
          operator: 'greater_than_or_equals',
          value: 10000, // Minimum capital
        },
        {
          field: 'wathiq_fullinfo.data.inLiquidationProcess',
          operator: 'equals',
          value: false,
        },
      ],
    },
    action: {
      type: 'approve',
      message: 'Business registration verified successfully',
      reason: 'Commercial Registration is active with valid status and sufficient capital',
    },
  },
  // Rule 8: Default fallback - Review
  {
    id: 'rule-default-review',
    name: 'Default Review',
    priority: 1, // Lowest priority - fallback
    conditions: {
      logic: 'AND',
      conditions: [], // Always matches if no other rule matched
    },
    action: {
      type: 'review',
      message: 'Manual review required',
      reason: 'Verification did not match any automatic decision criteria. Manual review is required.',
    },
  },
];

/**
 * Complete Form Flow Definition
 */
const kybFormFlow: Omit<FormFlow, 'createdAt' | 'updatedAt'> = {
  id: FORM_FLOW_ID,
  tenantId: TENANT_ID,
  name: 'KYB Business Verification',
  description: 'Complete Know Your Business (KYB) verification flow using Saudi Commercial Registry (Wathiq) integration. Validates business registration status, capital, and ownership details.',
  slug: 'kyb-verification',
  sections: [businessInfoSection, verificationResultsSection],
  pipelines: [verificationPipeline],
  decisionRules: decisionRules,
  settings: {
    showProgressSteps: true,
    theme: 'light',
    successMessage: 'Your business has been successfully verified! You may proceed with the application.',
    failureMessage: 'Unfortunately, we could not verify your business registration. Please contact support for assistance.',
    pendingMessage: 'Your verification requires additional review. Our team will contact you within 1-2 business days.',
  },
  isPublished: true,
};

// ============================================================================
// Export for use in scripts
// ============================================================================

export { kybFormFlow, FORM_FLOW_ID, PIPELINE_ID, TENANT_ID };

// ============================================================================
// Main Execution
// ============================================================================

async function main() {
  console.log('='.repeat(70));
  console.log('KYB Business Verification Form Flow');
  console.log('='.repeat(70));
  console.log('');
  console.log('Form Flow ID:', FORM_FLOW_ID);
  console.log('Pipeline ID:', PIPELINE_ID);
  console.log('Tenant ID:', TENANT_ID);
  console.log('');
  console.log('Provider: mock_wathiq');
  console.log('Check Type: fullinfo');
  console.log('');
  console.log('Decision Rules:');
  decisionRules.forEach((rule, i) => {
    console.log(`  ${i + 1}. [Priority ${rule.priority}] ${rule.name} -> ${rule.action.type.toUpperCase()}`);
  });
  console.log('');
  console.log('='.repeat(70));
  console.log('Form Flow JSON:');
  console.log('='.repeat(70));
  console.log(JSON.stringify(kybFormFlow, null, 2));
  console.log('');
  console.log('='.repeat(70));
  console.log('');
  console.log('To create this form flow via API:');
  console.log('');
  console.log('curl -X POST http://localhost:3010/api/v1/form-flows \\');
  console.log('  -H "Content-Type: application/json" \\');
  console.log('  -H "x-tenant-id: ' + TENANT_ID + '" \\');
  console.log("  -d '" + JSON.stringify(kybFormFlow).replace(/'/g, "'\\''") + "'");
  console.log('');
}

// Run if executed directly
if (require.main === module) {
  main().catch(console.error);
}
