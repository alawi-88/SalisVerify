import { z } from 'zod';

// ============================================================================
// CORE ENUMS
// ============================================================================

export const TenantStatus = z.enum(['active', 'suspended', 'trial']);
export const UserRole = z.enum(['tenant_owner', 'tenant_admin', 'operations_user', 'developer', 'viewer']);
export const VerificationStatus = z.enum(['pending', 'in_progress', 'completed', 'failed', 'review_required', 'cancelled']);
export const VerificationDecision = z.enum(['approved', 'denied', 'review', 'manual']);
export const CaseStatus = z.enum(['open', 'in_progress', 'resolved', 'escalated']);
export const CasePriority = z.enum(['low', 'normal', 'high', 'critical']);

export type TenantStatus = z.infer<typeof TenantStatus>;
export type UserRole = z.infer<typeof UserRole>;
export type VerificationStatus = z.infer<typeof VerificationStatus>;
export type VerificationDecision = z.infer<typeof VerificationDecision>;
export type CaseStatus = z.infer<typeof CaseStatus>;
export type CasePriority = z.infer<typeof CasePriority>;

// ============================================================================
// WORKFLOW TYPES
// ============================================================================

export const WorkflowStatus = z.enum(['draft', 'active', 'archived']);
export type WorkflowStatus = z.infer<typeof WorkflowStatus>;

export const CheckType = z.enum([
  'credit_report',
  'identity_check',
  'aml_screening',
  'document_verification',
  'business_verification',
  'bank_verification',
  'device_fingerprint'
]);
export type CheckType = z.infer<typeof CheckType>;

// A single step in a workflow (which provider check to run)
export const WorkflowStepSchema = z.object({
  id: z.string(),
  name: z.string(),
  providerCode: z.string(), // e.g., 'equifax', 'ofac', 'veriff'
  checkType: z.string(),    // e.g., 'credit_report', 'aml_screening'
  required: z.boolean().default(true), // If false, failure doesn't stop workflow
  timeout: z.number().default(60),     // Timeout in seconds
  config: z.record(z.unknown()).optional(), // Provider-specific config
});
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;

// Complete workflow definition
export const WorkflowDefinitionSchema = z.object({
  steps: z.array(WorkflowStepSchema),
  settings: z.object({
    executeParallel: z.boolean().default(false), // Run steps in parallel vs sequential
    stopOnFirstFailure: z.boolean().default(true),
    timeoutSeconds: z.number().default(300),
  }).optional(),
});
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;

// Workflow record (stored in DB)
export const WorkflowSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  status: WorkflowStatus.default('draft'),
  isDefault: z.boolean().default(false),
  definition: WorkflowDefinitionSchema,
  createdBy: z.string().uuid().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Workflow = z.infer<typeof WorkflowSchema>;

// ============================================================================
// DECISION RULE TYPES
// ============================================================================

export const RuleOperator = z.enum([
  'equals',
  'not_equals',
  'greater_than',
  'greater_than_or_equals',
  'less_than',
  'less_than_or_equals',
  'contains',
  'not_contains',
  'in_list',
  'not_in_list',
  'is_true',
  'is_false',
  'is_null',
  'is_not_null',
  'regex'
]);
export type RuleOperator = z.infer<typeof RuleOperator>;

export const LogicalOperator = z.enum(['AND', 'OR']);
export type LogicalOperator = z.infer<typeof LogicalOperator>;

// Single condition in a rule
export const RuleConditionSchema = z.object({
  field: z.string(),         // JSONPath: e.g., "checks.credit_report.data.creditScore"
  operator: RuleOperator,
  value: z.unknown(),        // The value to compare against
});
export type RuleCondition = z.infer<typeof RuleConditionSchema>;

// Group of conditions with AND/OR logic - using z.lazy for recursive types
export const ConditionGroupSchema: z.ZodType<any> = z.lazy(() =>
  z.object({
    logic: LogicalOperator,
    conditions: z.array(z.union([RuleConditionSchema, ConditionGroupSchema])),
  })
);
export type ConditionGroup = {
  logic: 'AND' | 'OR';
  conditions: (RuleCondition | ConditionGroup)[];
};

// Action to take when rule matches
export const RuleActionSchema = z.object({
  decision: VerificationDecision,
  reason: z.string(),
  riskScoreModifier: z.number().optional(), // Add/subtract from risk score
  createCase: z.boolean().default(false),
  casePriority: CasePriority.optional(),
  stopProcessing: z.boolean().default(true), // Stop evaluating more rules
});
export type RuleAction = z.infer<typeof RuleActionSchema>;

// Complete decision rule
export const DecisionRuleSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  workflowId: z.string().uuid().nullable(), // null = applies to all workflows
  priority: z.number().default(0),          // Higher = evaluated first
  isActive: z.boolean().default(true),
  conditions: ConditionGroupSchema,
  action: RuleActionSchema,
  createdBy: z.string().uuid().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type DecisionRule = z.infer<typeof DecisionRuleSchema>;

// Preset rule template
export const PresetRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  conditions: ConditionGroupSchema,
  action: RuleActionSchema,
  configurable: z.array(z.object({
    fieldPath: z.string(),
    label: z.string(),
    type: z.enum(['number', 'string', 'boolean', 'select']),
    defaultValue: z.unknown(),
    options: z.array(z.unknown()).optional(),
  })).optional(),
});
export type PresetRule = z.infer<typeof PresetRuleSchema>;

// ============================================================================
// VERIFICATION TYPES
// ============================================================================

// Subject data for verification
export const VerificationSubjectSchema = z.object({
  type: z.enum(['individual', 'business']),
  // Individual fields
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  middleName: z.string().optional(),
  dateOfBirth: z.string().optional(),
  ssn: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  // Business fields
  businessName: z.string().optional(),
  ein: z.string().optional(),
  // Address
  address: z.object({
    street: z.string(),
    city: z.string(),
    state: z.string(),
    zip: z.string(),
    country: z.string().default('US'),
  }).optional(),
});
export type VerificationSubject = z.infer<typeof VerificationSubjectSchema>;

// Single check result within a verification
export const VerificationCheckSchema = z.object({
  id: z.string().uuid(),
  stepId: z.string(),
  providerCode: z.string(),
  checkType: z.string(),
  status: z.enum(['pending', 'running', 'completed', 'failed', 'skipped']),
  resultCode: z.string().optional(),
  resultMessage: z.string().optional(),
  data: z.record(z.unknown()).default({}), // Normalized provider response
  latencyMs: z.number().optional(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});
export type VerificationCheck = z.infer<typeof VerificationCheckSchema>;

// Complete verification record
export const VerificationSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string().optional(),
  workflowId: z.string().uuid(),
  workflowName: z.string().optional(),
  status: VerificationStatus,
  decision: VerificationDecision.optional(),
  riskScore: z.number().optional(),
  decisionReasons: z.array(z.string()).default([]),
  checks: z.array(VerificationCheckSchema).default([]),
  metadata: z.record(z.unknown()).default({}),
  createdAt: z.string().datetime(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
});
export type Verification = z.infer<typeof VerificationSchema>;

// ============================================================================
// API REQUEST/RESPONSE TYPES
// ============================================================================

// POST /api/v1/verify request
export const VerifyRequestSchema = z.object({
  externalId: z.string().optional(),
  workflowId: z.string().uuid().optional(), // If not provided, use default workflow
  subject: VerificationSubjectSchema,
  metadata: z.record(z.unknown()).optional(),
});
export type VerifyRequest = z.infer<typeof VerifyRequestSchema>;

// POST /api/v1/verify response
export const VerifyResponseSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string().optional(),
  status: VerificationStatus,
  decision: VerificationDecision.optional(),
  riskScore: z.number().optional(),
  decisionReasons: z.array(z.string()).optional(),
  checks: z.array(z.object({
    id: z.string(),
    provider: z.string(),
    type: z.string(),
    status: z.string(),
    data: z.record(z.unknown()).optional(),
  })).optional(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});
export type VerifyResponse = z.infer<typeof VerifyResponseSchema>;

// ============================================================================
// API KEY TYPES
// ============================================================================

export const ApiKeyEnvironment = z.enum(['sandbox', 'production']);
export type ApiKeyEnvironment = z.infer<typeof ApiKeyEnvironment>;

export const ApiKeySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  keyPrefix: z.string(), // First 8 chars for display (sk_live_xxx...)
  environment: ApiKeyEnvironment,
  lastUsedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime().optional(),
  revokedAt: z.string().datetime().optional(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

// ============================================================================
// AVAILABLE FIELDS FOR RULE BUILDING
// ============================================================================

export const FieldDefinitionSchema = z.object({
  path: z.string(),           // e.g., "checks.credit_report.data.creditScore"
  label: z.string(),          // e.g., "Credit Score"
  type: z.enum(['string', 'number', 'boolean', 'array', 'object']),
  provider: z.string(),       // Provider code
  checkType: z.string(),      // Check type
  description: z.string().optional(),
  sampleValue: z.unknown().optional(),
});
export type FieldDefinition = z.infer<typeof FieldDefinitionSchema>;

// ============================================================================
// WORKFLOW V2 TYPES - STEP-LEVEL RULES & WORKFLOW-SPECIFIC ENDPOINTS
// ============================================================================

// Decision for step-level rules
export const StepDecision = z.enum(['continue', 'deny', 'review']);
export type StepDecision = z.infer<typeof StepDecision>;

// Step connector type (logic between steps)
export const StepConnectorType = z.enum(['AND', 'OR', 'THEN']);
export type StepConnectorType = z.infer<typeof StepConnectorType>;

// Rule embedded within a workflow step
export const StepRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  priority: z.number().default(0),          // Higher = evaluated first within step
  conditions: ConditionGroupSchema,          // Reuse existing AND/OR logic
  action: z.object({
    decision: StepDecision,
    reason: z.string(),
    riskScoreModifier: z.number().optional(),
    createCase: z.boolean().default(false),
    casePriority: CasePriority.optional(),
  }),
});
export type StepRule = z.infer<typeof StepRuleSchema>;

// Enhanced workflow step with embedded rules (V2)
export const WorkflowStepV2Schema = z.object({
  id: z.string(),
  name: z.string(),
  providerCode: z.string(),
  checkType: z.string(),
  required: z.boolean().default(true),
  timeout: z.number().default(60),
  config: z.record(z.unknown()).optional(),
  // V2: Embedded rules for this step
  rules: z.array(StepRuleSchema).default([]),
  // V2: Connector to next step
  connector: StepConnectorType.optional(),
});
export type WorkflowStepV2 = z.infer<typeof WorkflowStepV2Schema>;

// Enhanced workflow definition (V2)
export const WorkflowDefinitionV2Schema = z.object({
  version: z.literal(2),
  steps: z.array(WorkflowStepV2Schema),
  // Final rules applied if all steps pass without explicit decision
  finalRules: z.array(StepRuleSchema).optional(),
  settings: z.object({
    timeoutSeconds: z.number().default(300),
    defaultDecision: VerificationDecision.default('review'),
  }).optional(),
});
export type WorkflowDefinitionV2 = z.infer<typeof WorkflowDefinitionV2Schema>;

// Workflow with endpoint slug (V2)
export const WorkflowV2Schema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  status: WorkflowStatus.default('draft'),
  isDefault: z.boolean().default(false),
  // V2: Unique endpoint slug for workflow-specific API
  endpointSlug: z.string().optional(),
  definition: WorkflowDefinitionV2Schema,
  createdBy: z.string().uuid().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type WorkflowV2 = z.infer<typeof WorkflowV2Schema>;

// Step execution result with rule evaluation
export const StepExecutionResultSchema = z.object({
  stepId: z.string(),
  stepIndex: z.number(),
  providerCode: z.string(),
  checkType: z.string(),
  status: z.enum(['completed', 'failed', 'skipped']),
  data: z.record(z.unknown()),
  // Step-level rule evaluation result
  ruleEvaluation: z.object({
    evaluated: z.boolean(),
    matchedRule: z.object({
      id: z.string(),
      name: z.string(),
      priority: z.number(),
    }).optional(),
    decision: StepDecision,
    reason: z.string(),
    riskScoreModifier: z.number().optional(),
  }).optional(),
  latencyMs: z.number(),
  completedAt: z.string().datetime(),
});
export type StepExecutionResult = z.infer<typeof StepExecutionResultSchema>;

// ============================================================================
// API RESPONSE WRAPPER TYPES - Normalization Layer
// ============================================================================

// Standard API error format
export const ApiErrorSchema = z.object({
  code: z.string(),           // Machine-readable error code (e.g., 'VALIDATION_ERROR', 'NOT_FOUND')
  message: z.string(),        // Human-readable error message
  field: z.string().optional(), // For validation errors, which field caused it
  details: z.record(z.unknown()).optional(), // Additional error context
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// Standard API response envelope
export const ApiResponseSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.object({
    success: z.boolean(),
    data: dataSchema.optional(),
    errors: z.array(ApiErrorSchema).optional(),
    meta: z.object({
      timestamp: z.string().datetime(),
      requestId: z.string().optional(),
      path: z.string().optional(),
      version: z.string().default('v1'),
    }),
  });

// Type helper for API responses
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  errors?: ApiError[];
  meta: {
    timestamp: string;
    requestId?: string;
    path?: string;
    version: string;
  };
}

// Paginated response for list endpoints
export interface PaginatedResponse<T = unknown> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

// Standard error codes used across the platform
export const ErrorCodes = {
  // Validation errors (400)
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_INPUT: 'INVALID_INPUT',
  MISSING_FIELD: 'MISSING_FIELD',
  INVALID_FORMAT: 'INVALID_FORMAT',

  // Authentication errors (401)
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_API_KEY: 'INVALID_API_KEY',
  EXPIRED_API_KEY: 'EXPIRED_API_KEY',

  // Authorization errors (403)
  FORBIDDEN: 'FORBIDDEN',
  INSUFFICIENT_PERMISSIONS: 'INSUFFICIENT_PERMISSIONS',

  // Not found errors (404)
  NOT_FOUND: 'NOT_FOUND',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  WORKFLOW_NOT_FOUND: 'WORKFLOW_NOT_FOUND',
  VERIFICATION_NOT_FOUND: 'VERIFICATION_NOT_FOUND',

  // Conflict errors (409)
  CONFLICT: 'CONFLICT',
  DUPLICATE_RESOURCE: 'DUPLICATE_RESOURCE',

  // Provider errors (502)
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  PROVIDER_TIMEOUT: 'PROVIDER_TIMEOUT',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',

  // Internal errors (500)
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  DATABASE_ERROR: 'DATABASE_ERROR',

  // Rate limiting (429)
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
} as const;
export type ErrorCode = typeof ErrorCodes[keyof typeof ErrorCodes];

// ============================================================================
// FORM BUILDER TYPES
// ============================================================================

// Form status
export const FormStatus = z.enum(['draft', 'published', 'archived']);
export type FormStatus = z.infer<typeof FormStatus>;

// Form field types
export const FormFieldType = z.enum([
  'text',
  'number',
  'date',
  'select',
  'checkbox',
  'textarea',
  'email',
  'phone'
]);
export type FormFieldType = z.infer<typeof FormFieldType>;

// Visibility condition operators
export const VisibilityOperator = z.enum([
  'equals',
  'not_equals',
  'contains',
  'is_empty',
  'is_not_empty',
  'greater_than',
  'less_than'
]);
export type VisibilityOperator = z.infer<typeof VisibilityOperator>;

// A single visibility condition
export const VisibilityConditionSchema = z.object({
  fieldId: z.string(),              // Reference to another form field
  operator: VisibilityOperator,
  value: z.unknown(),
});
export type VisibilityCondition = z.infer<typeof VisibilityConditionSchema>;

// Visibility rules with AND/OR logic
export const FieldVisibilityRuleSchema = z.object({
  logic: LogicalOperator,           // AND or OR
  conditions: z.array(VisibilityConditionSchema),
});
export type FieldVisibilityRule = z.infer<typeof FieldVisibilityRuleSchema>;

// Field validation rules
export const FieldValidationSchema = z.object({
  pattern: z.string().optional(),
  patternMessage: z.string().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});
export type FieldValidation = z.infer<typeof FieldValidationSchema>;

// Binding from form field to workflow step field
export const FieldBindingSchema = z.object({
  workflowId: z.string(),
  stepId: z.string(),
  providerFieldName: z.string(),    // The field name the API expects
});
export type FieldBinding = z.infer<typeof FieldBindingSchema>;

// Form field configuration
export const FormFieldConfigSchema = z.object({
  id: z.string(),                   // Unique field ID (uuid)

  // PUBLIC FIELD (what user sees)
  name: z.string(),                 // Field name for form submission
  label: z.string(),                // Display label
  type: FormFieldType,
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
  required: z.boolean().default(false),

  // BINDINGS TO WORKFLOW FIELDS
  bindings: z.array(FieldBindingSchema).default([]),

  // Options for select/checkbox
  options: z.array(z.object({
    value: z.string(),
    label: z.string(),
  })).optional(),

  // Conditional visibility
  visibilityRules: FieldVisibilityRuleSchema.optional(),

  // Validation
  validation: FieldValidationSchema.optional(),
});
export type FormFieldConfig = z.infer<typeof FormFieldConfigSchema>;

// Form section for grouping fields
export const FormSectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  order: z.number(),                // Section order
  collapsible: z.boolean().default(false),
  fields: z.array(FormFieldConfigSchema),
});
export type FormSection = z.infer<typeof FormSectionSchema>;

// Workflow reference within form config
export const FormWorkflowRefSchema = z.object({
  workflowId: z.string(),
  workflowName: z.string(),         // For display
  isPrimary: z.boolean().default(false), // Primary determines execution order
});
export type FormWorkflowRef = z.infer<typeof FormWorkflowRefSchema>;

// Form settings
export const FormSettingsSchema = z.object({
  submitButtonText: z.string().default('Submit'),
  successMessage: z.string().default('Submitted successfully'),
  showProgressBar: z.boolean().default(false),
  theme: z.enum(['light', 'dark']).default('light'),
});
export type FormSettings = z.infer<typeof FormSettingsSchema>;

// Complete form configuration (stored as JSONB in forms.config)
export const FormConfigSchema = z.object({
  version: z.literal(1),

  // Linked workflows
  workflows: z.array(FormWorkflowRefSchema).default([]),

  // Sections for grouping fields
  sections: z.array(FormSectionSchema).default([]),

  // Form settings
  settings: FormSettingsSchema.optional(),
});
export type FormConfig = z.infer<typeof FormConfigSchema>;

// Form record (stored in DB)
export const FormSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(100),
  description: z.string().optional(),
  status: FormStatus.default('draft'),
  config: FormConfigSchema,
  createdBy: z.string().uuid().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().optional(),
});
export type Form = z.infer<typeof FormSchema>;

// ============================================================================
// FORM BUILDER API TYPES
// ============================================================================

// Create form request
export const CreateFormRequestSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(100).optional(), // Auto-generated if not provided
  description: z.string().optional(),
  config: FormConfigSchema.optional(),
});
export type CreateFormRequest = z.infer<typeof CreateFormRequestSchema>;

// Update form request
export const UpdateFormRequestSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  slug: z.string().min(1).max(100).optional(),
  description: z.string().optional(),
  config: FormConfigSchema.optional(),
});
export type UpdateFormRequest = z.infer<typeof UpdateFormRequestSchema>;

// Available fields from workflow steps (for binding)
export const AvailableFieldSchema = z.object({
  workflowId: z.string(),
  workflowName: z.string(),
  stepId: z.string(),
  stepName: z.string(),
  providerCode: z.string(),
  checkType: z.string(),
  field: z.object({
    name: z.string(),               // API field name (e.g., "id", "phone")
    label: z.string(),              // Display label (e.g., "CR National Number")
    type: FormFieldType,
    required: z.boolean(),
    placeholder: z.string().optional(),
    helpText: z.string().optional(),
  }),
});
export type AvailableField = z.infer<typeof AvailableFieldSchema>;

// Request to get available fields from workflows
export const GetAvailableFieldsRequestSchema = z.object({
  workflowIds: z.array(z.string()),
});
export type GetAvailableFieldsRequest = z.infer<typeof GetAvailableFieldsRequestSchema>;

// Public form render response (what the public form page receives)
export const PublicFormRenderSchema = z.object({
  formId: z.string(),
  name: z.string(),
  description: z.string().optional(),
  sections: z.array(FormSectionSchema),
  settings: FormSettingsSchema,
});
export type PublicFormRender = z.infer<typeof PublicFormRenderSchema>;

// Public form submission request
export const PublicFormSubmitRequestSchema = z.object({
  data: z.record(z.unknown()),      // Form data keyed by field name
});
export type PublicFormSubmitRequest = z.infer<typeof PublicFormSubmitRequestSchema>;

// Public form submission response
export const PublicFormSubmitResponseSchema = z.object({
  verificationId: z.string(),
  decision: VerificationDecision.optional(),
  riskScore: z.number().optional(),
  message: z.string(),
});
export type PublicFormSubmitResponse = z.infer<typeof PublicFormSubmitResponseSchema>;
