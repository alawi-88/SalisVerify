/**
 * KYB Lending Verification Form Flow Creator
 *
 * Creates a comprehensive KYB (Know Your Business) lending form flow that
 * demonstrates DEEP PIPELINE CHAINING — the user enters only a CR Number
 * and National ID, and the system cascades through 4 providers (7 enrichments),
 * each feeding data to the next, culminating in 13 decision rules.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ENRICHMENT CHAIN:
 *
 *   USER INPUTS: crNumber + authorizedPersonNationalId
 *        │
 *        ▼
 *   Pipeline 1: Entity Verification (sequential)
 *     E1: saudi_cr/verify     → cr_verification (status, capital, contactPhone)
 *     E2: saudi_cr/ubos       → cr_ubos (ubos[0].nationalId, ubos[0].nameEn)
 *        │
 *        ▼
 *   Pipeline 2: Person Verification (parallel)
 *     E3: saudi_screening/check  → screening_authorized (sanctions, PEP, media)
 *     E4: saudi_credit/report    → credit_authorized (score, grade, defaults)
 *     E5: saudi_phone/verify     → phone_verification (valid, matchesNationalId)
 *         ← phone FROM cr_verification.data.contactPhone (CHAINED)
 *        │
 *        ▼
 *   Pipeline 3: Owner Deep Check (sequential)
 *     E6: saudi_screening/check  → screening_owner
 *         ← nationalId FROM cr_ubos.data.ubos[0].nationalId (CHAINED)
 *         ← fullName FROM cr_ubos.data.ubos[0].nameEn (CHAINED)
 *     E7: saudi_credit/report    → credit_owner
 *         ← nationalId FROM cr_ubos.data.ubos[0].nationalId (CHAINED)
 *        │
 *        ▼
 *   13 Decision Rules → APPROVE / DENY / REVIEW
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Providers Used:
 *   - saudi_cr (Commercial Registry — verify + UBO lookup)
 *   - saudi_credit (Credit Bureau — credit reports)
 *   - saudi_phone (Phone Validation — validity + ownership match)
 *   - saudi_screening (AML/PEP/Media — sanctions + PEP + adverse media)
 *
 * To run:
 *   npx ts-node scripts/create-kyb-lending-flow.ts
 *
 * Prerequisites:
 *   1. Database seeded with all 4 providers (run seed-saudi-*.sql)
 *   2. Tenant configured with provider credentials
 *   3. Mock providers running at localhost:3020
 *
 * 12 Test Paths:
 *   CR 7010000001 + NID 1000000001 → APPROVE (happy path)
 *   CR 9999000002 + NID 1000000002 → DENY (expired)
 *   CR 8888000003 + NID 1000000003 → DENY (cancelled)
 *   CR 7010000004 + NID 1000000004 → REVIEW (low capital)
 *   CR 7010000005 + NID 1000000005 → DENY (credit: score 420, 2 defaults)
 *   CR 7010000006 + NID 1000000006 → DENY (sanctions)
 *   CR 7010000007 + NID 1000000007 → REVIEW (PEP)
 *   CR 7010000008 + NID 1000000008 → REVIEW (adverse media)
 *   CR 7010000009 + NID 1000000009 → REVIEW (phone mismatch)
 *   CR 7010000010 + NID 1000000010 → DENY (multiple issues)
 *   CR 0000000011 + NID 1000000011 → DENY (not found)
 *   CR 7010000012 + NID 1000000012 → APPROVE (premium)
 */

import { v4 as uuidv4 } from 'uuid';
import type {
  FormFlow,
  FormSection,
  EnrichmentPipeline,
  DecisionRule,
} from '../services/form-flow-service/src/dto/form-flow.dto';

// ============================================================================
// Configuration
// ============================================================================

const TENANT_ID = process.env.TENANT_ID || 'test-tenant-123';
const FORM_FLOW_ID = uuidv4();
const PIPELINE_1_ID = uuidv4(); // Entity Verification
const PIPELINE_2_ID = uuidv4(); // Person Verification
const PIPELINE_3_ID = uuidv4(); // Owner Deep Check

// ============================================================================
// Section 1: Business & Applicant Information (User Input)
// ============================================================================
// ONLY 2 fields — everything else is derived from enrichment chains

const businessInfoSection: FormSection = {
  id: 'section-business-info',
  name: 'Business & Applicant Information',
  description: 'Enter the Commercial Registration number and the authorized person\'s National ID to begin the KYB lending verification.',
  order: 1,
  sectionType: 'visible',
  trigger: {
    type: 'initial',
  },
  fields: [
    {
      id: 'field-cr-number',
      name: 'crNumber',
      label: 'Commercial Registration Number',
      type: 'text',
      required: true,
      visible: true,
      source: { type: 'user_input' },
      placeholder: '7010000001',
      helpText: '10-digit Saudi Commercial Registration number. Test paths: 7010=active, 9999=expired, 8888=cancelled, 0000=not found.',
      validation: {
        pattern: '^[0-9]{10}$',
        minLength: 10,
        maxLength: 10,
      },
    },
    {
      id: 'field-national-id',
      name: 'authorizedPersonNationalId',
      label: 'Authorized Person National ID',
      type: 'text',
      required: true,
      visible: true,
      source: { type: 'user_input' },
      placeholder: '1000000001',
      helpText: '10-digit Saudi National ID starting with 1. This is the authorized person submitting the lending application.',
      validation: {
        pattern: '^1[0-9]{9}$',
        minLength: 10,
        maxLength: 10,
      },
    },
  ],
  onComplete: {
    type: 'run_pipeline',
    pipelineId: PIPELINE_1_ID,
  },
};

// ============================================================================
// Section 2: Verification Processing (Silent — auto-populated)
// ============================================================================
// Fields sourced from enrichment outputs for audit/display

const verificationResultsSection: FormSection = {
  id: 'section-verification-results',
  name: 'Verification Results',
  description: 'Automated verification results from all provider checks',
  order: 2,
  sectionType: 'silent',
  trigger: {
    type: 'on_workflow_result',
    sourceSectionId: 'section-business-info',
    workflowResult: 'verified',
  },
  fields: [
    // CR Verification fields
    {
      id: 'field-company-name',
      name: 'companyNameEn',
      label: 'Company Name',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'cr_verification.data.companyNameEn' },
    },
    {
      id: 'field-cr-status',
      name: 'crStatus',
      label: 'CR Status',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'cr_verification.data.status' },
    },
    {
      id: 'field-capital',
      name: 'capitalSAR',
      label: 'Registered Capital (SAR)',
      type: 'number',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'cr_verification.data.capitalSAR' },
    },
    {
      id: 'field-contact-phone',
      name: 'contactPhone',
      label: 'Contact Phone',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'cr_verification.data.contactPhone' },
    },
    // Credit fields (authorized person)
    {
      id: 'field-credit-score',
      name: 'creditScore',
      label: 'Credit Score (Authorized)',
      type: 'number',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'credit_authorized.data.creditScore' },
    },
    {
      id: 'field-risk-grade',
      name: 'riskGrade',
      label: 'Risk Grade',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'credit_authorized.data.riskGrade' },
    },
    // Screening fields
    {
      id: 'field-sanctions-hit',
      name: 'sanctionsHit',
      label: 'Sanctions Hit',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'screening_authorized.data.sanctions.hit' },
    },
    {
      id: 'field-pep-hit',
      name: 'pepHit',
      label: 'PEP Hit',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'screening_authorized.data.pep.hit' },
    },
    // Phone verification
    {
      id: 'field-phone-valid',
      name: 'phoneValid',
      label: 'Phone Valid',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'phone_verification.data.valid' },
    },
    {
      id: 'field-phone-matches',
      name: 'phoneMatchesNationalId',
      label: 'Phone Matches National ID',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'phone_verification.data.matchesNationalId' },
    },
    // Owner fields
    {
      id: 'field-owner-name',
      name: 'ownerNameEn',
      label: 'Majority Owner Name',
      type: 'text',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'cr_ubos.data.ubos[0].nameEn' },
    },
    {
      id: 'field-owner-credit-score',
      name: 'ownerCreditScore',
      label: 'Owner Credit Score',
      type: 'number',
      required: false,
      visible: true,
      source: { type: 'workflow_response', fieldPath: 'credit_owner.data.creditScore' },
    },
  ],
  onComplete: {
    type: 'evaluate_rules',
  },
};

// ============================================================================
// Section 3: Decision (Silent)
// ============================================================================

const decisionSection: FormSection = {
  id: 'section-decision',
  name: 'Decision',
  description: 'Final lending decision based on all verification checks',
  order: 3,
  sectionType: 'silent',
  trigger: {
    type: 'on_rule_action',
  },
  fields: [],
};

// ============================================================================
// Pipeline 1: Entity Verification (Sequential)
// ============================================================================
// E1: CR Verify → status, capital, contactPhone
// E2: CR UBOs  → ubos[0].nationalId, ubos[0].nameEn

const entityVerificationPipeline: EnrichmentPipeline = {
  id: PIPELINE_1_ID,
  name: 'Entity Verification',
  triggerAfterSections: ['section-business-info'],
  enrichments: [
    // E1: Saudi CR Verification
    {
      id: 'enrichment-cr-verify',
      name: 'CR Verification',
      provider: 'saudi_cr',
      checkType: 'verify',
      inputMapping: {
        crNumber: 'input.crNumber',
      },
      outputKey: 'cr_verification',
      parallel: false,
      optional: false,
      timeout: 30,
    },
    // E2: Saudi CR UBO Lookup
    {
      id: 'enrichment-cr-ubos',
      name: 'UBO Lookup',
      provider: 'saudi_cr',
      checkType: 'ubos',
      inputMapping: {
        crNumber: 'input.crNumber',
      },
      outputKey: 'cr_ubos',
      parallel: false,
      optional: false,
      timeout: 30,
    },
  ],
  onComplete: {
    type: 'run_pipeline',
    pipelineId: PIPELINE_2_ID,
  },
};

// ============================================================================
// Pipeline 2: Person Verification (Parallel)
// ============================================================================
// E3: Screening (authorized person)  ← fullName FROM cr_ubos (CHAINED)
// E4: Credit (authorized person)
// E5: Phone verify                   ← phone FROM cr_verification (CHAINED)

const personVerificationPipeline: EnrichmentPipeline = {
  id: PIPELINE_2_ID,
  name: 'Person Verification',
  triggerAfterSections: ['section-business-info'],
  enrichments: [
    // E3: Screening — Authorized Person
    {
      id: 'enrichment-screening-authorized',
      name: 'Screening (Authorized Person)',
      provider: 'saudi_screening',
      checkType: 'check',
      inputMapping: {
        nationalId: 'input.authorizedPersonNationalId',
        fullName: 'cr_ubos.data.ubos[0].nameEn',        // ← CHAINED from Pipeline 1
      },
      outputKey: 'screening_authorized',
      parallel: true,
      optional: false,
      timeout: 30,
    },
    // E4: Credit — Authorized Person
    {
      id: 'enrichment-credit-authorized',
      name: 'Credit Report (Authorized Person)',
      provider: 'saudi_credit',
      checkType: 'report',
      inputMapping: {
        nationalId: 'input.authorizedPersonNationalId',
      },
      outputKey: 'credit_authorized',
      parallel: true,
      optional: false,
      timeout: 30,
    },
    // E5: Phone Verification (phone FROM CR contact info)
    {
      id: 'enrichment-phone-verify',
      name: 'Phone Verification',
      provider: 'saudi_phone',
      checkType: 'verify',
      inputMapping: {
        phone: 'cr_verification.data.contactPhone',       // ← CHAINED from Pipeline 1
        nationalId: 'input.authorizedPersonNationalId',
      },
      outputKey: 'phone_verification',
      parallel: true,
      optional: false,
      timeout: 30,
    },
  ],
  onComplete: {
    type: 'run_pipeline',
    pipelineId: PIPELINE_3_ID,
  },
};

// ============================================================================
// Pipeline 3: Owner Deep Check (Sequential)
// ============================================================================
// E6: Screening (majority owner)  ← nationalId + fullName FROM cr_ubos (CHAINED)
// E7: Credit (majority owner)     ← nationalId FROM cr_ubos (CHAINED)
//
// Runs unconditionally — if owner = authorized person, results are identical
// (deterministic mock). This simplifies logic vs complex condition comparison.

const ownerDeepCheckPipeline: EnrichmentPipeline = {
  id: PIPELINE_3_ID,
  name: 'Owner Deep Check',
  triggerAfterSections: ['section-business-info'],
  enrichments: [
    // E6: Screening — Majority Owner
    {
      id: 'enrichment-screening-owner',
      name: 'Screening (Majority Owner)',
      provider: 'saudi_screening',
      checkType: 'check',
      inputMapping: {
        nationalId: 'cr_ubos.data.ubos[0].nationalId',    // ← CHAINED from Pipeline 1
        fullName: 'cr_ubos.data.ubos[0].nameEn',          // ← CHAINED from Pipeline 1
      },
      outputKey: 'screening_owner',
      parallel: false,
      optional: true,  // Don't block if owner lookup had issues
      timeout: 30,
    },
    // E7: Credit — Majority Owner
    {
      id: 'enrichment-credit-owner',
      name: 'Credit Report (Majority Owner)',
      provider: 'saudi_credit',
      checkType: 'report',
      inputMapping: {
        nationalId: 'cr_ubos.data.ubos[0].nationalId',    // ← CHAINED from Pipeline 1
      },
      outputKey: 'credit_owner',
      parallel: false,
      optional: true,  // Don't block if owner lookup had issues
      timeout: 30,
    },
  ],
  onComplete: {
    type: 'evaluate_decision_rules',
  },
};

// ============================================================================
// Decision Rules (13 rules)
// ============================================================================
// Lower priority number = higher importance (evaluated first)
//
// Priority  | Rule            | Action
// ----------|-----------------|--------
// 1         | CR Not Found    | DENY
// 5         | CR Invalid      | DENY
// 10        | Sanctions (Auth)| DENY
// 12        | Sanctions (Own) | DENY
// 15        | Credit (Auth)   | DENY
// 17        | Credit (Own)    | DENY
// 20        | PEP Hit         | REVIEW
// 25        | Adverse Media   | REVIEW
// 30        | Phone Issue     | REVIEW
// 35        | Low Capital     | REVIEW
// 40        | Low Credit      | REVIEW
// 50        | All Pass        | APPROVE
// 99        | Default         | REVIEW

const decisionRules: DecisionRule[] = [
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // DENY RULES (Priority 1-19)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // P1: CR Not Found / Error
  {
    id: 'rule-cr-error',
    name: 'CR Not Found or Error',
    priority: 1,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'cr_verification.status', operator: 'equals', value: 'error' },
        { field: 'cr_verification', operator: 'not_exists' },
        { field: 'cr_verification', operator: 'is_error' },
      ],
    },
    action: {
      type: 'deny',
      message: 'Business registration not found',
      reason: 'The provided CR Number was not found in the Saudi Commercial Registry or the provider returned an error.',
    },
  },

  // P5: CR Invalid Status (expired or cancelled)
  {
    id: 'rule-cr-status',
    name: 'CR Invalid Status',
    priority: 5,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'cr_verification.data.status', operator: 'equals', value: 'expired' },
        { field: 'cr_verification.data.status', operator: 'equals', value: 'cancelled' },
      ],
    },
    action: {
      type: 'deny',
      message: 'Business registration is not active',
      reason: 'The Commercial Registration status is expired or cancelled. Only active registrations qualify for lending.',
    },
  },

  // P10: Sanctions Hit — Authorized Person
  {
    id: 'rule-sanctions-authorized',
    name: 'Sanctions Hit (Authorized Person)',
    priority: 10,
    conditions: {
      logic: 'AND',
      conditions: [
        { field: 'screening_authorized.data.sanctions.hit', operator: 'equals', value: true },
      ],
    },
    action: {
      type: 'deny',
      message: 'Sanctions screening failed for authorized person',
      reason: 'The authorized person appeared on one or more sanctions lists. Application cannot proceed.',
    },
  },

  // P12: Sanctions Hit — Owner
  {
    id: 'rule-sanctions-owner',
    name: 'Sanctions Hit (Majority Owner)',
    priority: 12,
    conditions: {
      logic: 'AND',
      conditions: [
        { field: 'screening_owner.data.sanctions.hit', operator: 'equals', value: true },
      ],
    },
    action: {
      type: 'deny',
      message: 'Sanctions screening failed for majority owner',
      reason: 'The majority beneficial owner appeared on one or more sanctions lists. Application cannot proceed.',
    },
  },

  // P15: Credit Reject — Authorized Person (score < 500 OR has defaults)
  {
    id: 'rule-credit-authorized',
    name: 'Credit Reject (Authorized Person)',
    priority: 15,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'credit_authorized.data.creditScore', operator: 'less_than', value: 500 },
        { field: 'credit_authorized.data.defaults', operator: 'greater_than', value: 0 },
      ],
    },
    action: {
      type: 'deny',
      message: 'Credit check failed for authorized person',
      reason: 'The authorized person has a credit score below 500 or has active defaults. Does not meet lending criteria.',
    },
  },

  // P17: Credit Reject — Owner (score < 500 OR has defaults)
  {
    id: 'rule-credit-owner',
    name: 'Credit Reject (Majority Owner)',
    priority: 17,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'credit_owner.data.creditScore', operator: 'less_than', value: 500 },
        { field: 'credit_owner.data.defaults', operator: 'greater_than', value: 0 },
      ],
    },
    action: {
      type: 'deny',
      message: 'Credit check failed for majority owner',
      reason: 'The majority beneficial owner has a credit score below 500 or has active defaults. Does not meet lending criteria.',
    },
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REVIEW RULES (Priority 20-49)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // P20: PEP Hit (authorized OR owner)
  {
    id: 'rule-pep',
    name: 'PEP Hit',
    priority: 20,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'screening_authorized.data.pep.hit', operator: 'equals', value: true },
        { field: 'screening_owner.data.pep.hit', operator: 'equals', value: true },
      ],
    },
    action: {
      type: 'review',
      message: 'Politically Exposed Person detected',
      reason: 'The authorized person or majority owner is flagged as a Politically Exposed Person (PEP). Enhanced due diligence required.',
    },
  },

  // P25: Adverse Media Hit (authorized OR owner)
  {
    id: 'rule-adverse-media',
    name: 'Adverse Media Hit',
    priority: 25,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'screening_authorized.data.adverseMedia.hit', operator: 'equals', value: true },
        { field: 'screening_owner.data.adverseMedia.hit', operator: 'equals', value: true },
      ],
    },
    action: {
      type: 'review',
      message: 'Adverse media flagged',
      reason: 'Negative media coverage found for the authorized person or majority owner. Manual review of media articles required.',
    },
  },

  // P30: Phone Issue (invalid OR doesn't match owner)
  {
    id: 'rule-phone-mismatch',
    name: 'Phone Verification Issue',
    priority: 30,
    conditions: {
      logic: 'OR',
      conditions: [
        { field: 'phone_verification.data.matchesNationalId', operator: 'equals', value: false },
        { field: 'phone_verification.data.valid', operator: 'equals', value: false },
      ],
    },
    action: {
      type: 'review',
      message: 'Phone verification issue detected',
      reason: 'The CR contact phone number is either invalid or not registered to the authorized person. Manual verification of contact details required.',
    },
  },

  // P35: Low Capital (< 10,000 SAR)
  {
    id: 'rule-low-capital',
    name: 'Low Registered Capital',
    priority: 35,
    conditions: {
      logic: 'AND',
      conditions: [
        { field: 'cr_verification.data.capitalSAR', operator: 'less_than', value: 10000 },
      ],
    },
    action: {
      type: 'review',
      message: 'Registered capital below threshold',
      reason: 'The company\'s registered capital is below SAR 10,000. Manual assessment of business viability required.',
    },
  },

  // P40: Low Credit Score (500-649 range — above DENY but below ideal)
  {
    id: 'rule-low-credit',
    name: 'Low Credit Score (Authorized)',
    priority: 40,
    conditions: {
      logic: 'AND',
      conditions: [
        { field: 'credit_authorized.data.creditScore', operator: 'less_than', value: 650 },
        { field: 'credit_authorized.data.creditScore', operator: 'greater_than_or_equals', value: 500 },
      ],
    },
    action: {
      type: 'review',
      message: 'Credit score requires review',
      reason: 'The authorized person\'s credit score is between 500-649. Meets minimum threshold but requires enhanced review.',
    },
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // APPROVE RULE (Priority 50)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // P50: All Checks Pass
  {
    id: 'rule-approve',
    name: 'All Checks Pass — Approve',
    priority: 50,
    conditions: {
      logic: 'AND',
      conditions: [
        // CR is active
        { field: 'cr_verification.data.status', operator: 'equals', value: 'active' },
        // Sufficient capital
        { field: 'cr_verification.data.capitalSAR', operator: 'greater_than_or_equals', value: 10000 },
        // Authorized person credit OK
        { field: 'credit_authorized.data.creditScore', operator: 'greater_than_or_equals', value: 650 },
        { field: 'credit_authorized.data.defaults', operator: 'equals', value: 0 },
        // No sanctions
        { field: 'screening_authorized.data.sanctions.hit', operator: 'equals', value: false },
        // No PEP
        { field: 'screening_authorized.data.pep.hit', operator: 'equals', value: false },
        // No adverse media
        { field: 'screening_authorized.data.adverseMedia.hit', operator: 'equals', value: false },
        // Phone valid and matches
        { field: 'phone_verification.data.valid', operator: 'equals', value: true },
        { field: 'phone_verification.data.matchesNationalId', operator: 'equals', value: true },
      ],
    },
    action: {
      type: 'approve',
      message: 'KYB lending verification approved',
      reason: 'All checks passed: CR is active with sufficient capital, credit scores meet threshold, no sanctions/PEP/adverse media hits, and phone ownership verified.',
    },
  },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // DEFAULT FALLBACK (Priority 99)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // P99: Default — catches anything that didn't match above
  {
    id: 'rule-default',
    name: 'Default Fallback — Review',
    priority: 99,
    conditions: {
      logic: 'AND',
      conditions: [], // Always matches if no other rule matched
    },
    action: {
      type: 'review',
      message: 'Manual review required',
      reason: 'Verification did not match any automatic decision criteria. Manual review is required by a lending analyst.',
    },
  },
];

// ============================================================================
// Complete Form Flow Definition
// ============================================================================

const kybLendingFlow: Omit<FormFlow, 'createdAt' | 'updatedAt'> = {
  id: FORM_FLOW_ID,
  tenantId: TENANT_ID,
  name: 'KYB Lending Verification',
  description: 'Comprehensive KYB lending verification with deep pipeline chaining. Only 2 inputs (CR Number + National ID) cascade through 4 providers, 7 enrichments, and 13 decision rules. Checks CR status, credit (authorized person + owner), sanctions, PEP, adverse media, and phone ownership.',
  slug: 'kyb-lending-verification',
  sections: [
    businessInfoSection,
    verificationResultsSection,
    decisionSection,
  ],
  pipelines: [
    entityVerificationPipeline,
    personVerificationPipeline,
    ownerDeepCheckPipeline,
  ],
  decisionRules: decisionRules,
  settings: {
    showProgressSteps: true,
    theme: 'light',
    successMessage: 'Your KYB lending application has been approved! All verification checks passed successfully.',
    failureMessage: 'Your KYB lending application has been denied. Please review the details below or contact support for more information.',
    pendingMessage: 'Your application requires additional review by our lending team. You will be contacted within 1-2 business days.',
  },
  isPublished: true,
};

// ============================================================================
// Exports
// ============================================================================

export {
  kybLendingFlow,
  FORM_FLOW_ID,
  PIPELINE_1_ID,
  PIPELINE_2_ID,
  PIPELINE_3_ID,
  TENANT_ID,
};

// ============================================================================
// Main Execution
// ============================================================================

async function main() {
  console.log('');
  console.log('═'.repeat(70));
  console.log('  KYB Lending Verification Form Flow');
  console.log('═'.repeat(70));
  console.log('');
  console.log('  Form Flow ID:  ', FORM_FLOW_ID);
  console.log('  Pipeline 1 ID: ', PIPELINE_1_ID, '(Entity Verification)');
  console.log('  Pipeline 2 ID: ', PIPELINE_2_ID, '(Person Verification)');
  console.log('  Pipeline 3 ID: ', PIPELINE_3_ID, '(Owner Deep Check)');
  console.log('  Tenant ID:     ', TENANT_ID);
  console.log('');
  console.log('  Providers: saudi_cr, saudi_credit, saudi_phone, saudi_screening');
  console.log('  Sections:  3 (1 visible input, 2 silent)');
  console.log('  Pipelines: 3 (sequential → parallel → sequential)');
  console.log('  Enrichments: 7 (with deep chaining)');
  console.log('  Decision Rules: 13');
  console.log('');
  console.log('  ┌─────────────────────────────────────────────────────────────┐');
  console.log('  │ Enrichment Chain:                                           │');
  console.log('  │                                                             │');
  console.log('  │ USER: crNumber + authorizedPersonNationalId                 │');
  console.log('  │   │                                                         │');
  console.log('  │   ▼ Pipeline 1 (sequential)                                │');
  console.log('  │   E1: saudi_cr/verify  → cr_verification                   │');
  console.log('  │   E2: saudi_cr/ubos    → cr_ubos                           │');
  console.log('  │   │                                                         │');
  console.log('  │   ▼ Pipeline 2 (parallel)                                  │');
  console.log('  │   E3: screening/check  → screening_authorized              │');
  console.log('  │   E4: credit/report    → credit_authorized                 │');
  console.log('  │   E5: phone/verify     → phone_verification ← CHAINED     │');
  console.log('  │   │                                                         │');
  console.log('  │   ▼ Pipeline 3 (sequential)                                │');
  console.log('  │   E6: screening/check  → screening_owner    ← CHAINED     │');
  console.log('  │   E7: credit/report    → credit_owner       ← CHAINED     │');
  console.log('  │   │                                                         │');
  console.log('  │   ▼ 13 Decision Rules → APPROVE / DENY / REVIEW           │');
  console.log('  └─────────────────────────────────────────────────────────────┘');
  console.log('');
  console.log('  Decision Rules:');
  decisionRules.forEach((rule) => {
    const action = rule.action.type.toUpperCase().padEnd(7);
    console.log(`    P${String(rule.priority).padStart(2)}  ${action}  ${rule.name}`);
  });
  console.log('');
  console.log('  12 Test Paths:');
  console.log('    CR 7010000001 + NID 1000000001 → APPROVE (happy path)');
  console.log('    CR 9999000002 + NID 1000000002 → DENY    (CR expired)');
  console.log('    CR 8888000003 + NID 1000000003 → DENY    (CR cancelled)');
  console.log('    CR 7010000004 + NID 1000000004 → REVIEW  (low capital < 10K)');
  console.log('    CR 7010000005 + NID 1000000005 → DENY    (credit: score 420, 2 defaults)');
  console.log('    CR 7010000006 + NID 1000000006 → DENY    (sanctions: OFAC SDN)');
  console.log('    CR 7010000007 + NID 1000000007 → REVIEW  (PEP: deputy minister)');
  console.log('    CR 7010000008 + NID 1000000008 → REVIEW  (adverse media: fraud)');
  console.log('    CR 7010000009 + NID 1000000009 → REVIEW  (phone: wrong owner)');
  console.log('    CR 7010000010 + NID 1000000010 → DENY    (multiple: credit + PEP + media)');
  console.log('    CR 0000000011 + NID 1000000011 → DENY    (CR not found)');
  console.log('    CR 7010000012 + NID 1000000012 → APPROVE (premium: 10M capital, 820 score)');
  console.log('');
  console.log('═'.repeat(70));
  console.log('');
  console.log('Form Flow JSON:');
  console.log('');
  console.log(JSON.stringify(kybLendingFlow, null, 2));
  console.log('');
  console.log('═'.repeat(70));
  console.log('');
  console.log('To create via API (admin dashboard):');
  console.log('');
  console.log(`curl -X POST http://localhost:3010/api/v1/form-flows \\`);
  console.log(`  -H "Content-Type: application/json" \\`);
  console.log(`  -H "x-tenant-id: ${TENANT_ID}" \\`);
  console.log(`  -d '${JSON.stringify(kybLendingFlow).replace(/'/g, "'\\''")}'`);
  console.log('');
}

// Run if executed directly
if (require.main === module) {
  main().catch(console.error);
}
