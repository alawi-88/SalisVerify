import axios from 'axios';
import { getCurrentTenantId } from './tenant-context';
import { buildApiUrl } from './api-url';
import { ConditionOperator as SharedConditionOperator } from '@salis/shared';

// All requests go through API Gateway - single entry point
// Uses buildApiUrl to handle environment variable with or without /api suffix
const apiClient = axios.create({
  baseURL: buildApiUrl('v1'),
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Request interceptor: injects the `x-tenant-id` header (resolved from
 * subdomain → cookie → localStorage), Bearer token, and user identity
 * headers when available.
 */
apiClient.interceptors.request.use((config) => {
  // Get tenant ID from TenantContext (subdomain-resolved) or fallback
  // Priority: cookie (tenant-id) > localStorage (tenantId) > default
  const tenantId = getCurrentTenantId();
  config.headers['x-tenant-id'] = tenantId;

  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }

    // Inject user identity for audit trails (notes, overrides, etc.)
    const userId = localStorage.getItem('userId');
    const userName = localStorage.getItem('userName');
    if (userId) {
      config.headers['x-user-id'] = userId;
    }
    if (userName) {
      config.headers['x-user-name'] = userName;
    }
  }

  return config;
});

/**
 * Response interceptor: unwraps the API Gateway's normalised envelope.
 *
 * Successful responses arrive as `{ success: true, data: <payload> }`.
 * The interceptor extracts the inner `data` so callers receive the payload
 * directly. Error responses (`success: false`) or HTTP errors are normalised
 * into rejected promises with a human-readable message from `errors[0].message`.
 */
apiClient.interceptors.response.use(
  (response) => {
    // If the response has the normalized wrapper format, extract the inner data
    if (response.data && typeof response.data === 'object' && 'success' in response.data) {
      if (response.data.success) {
        // Return response with unwrapped data
        return { ...response, data: response.data.data };
      } else {
        // Handle error responses
        const errorMessage = response.data.errors?.[0]?.message || 'An error occurred';
        return Promise.reject(new Error(errorMessage));
      }
    }
    // Return as-is if not in normalized format
    return response;
  },
  (error) => {
    // Handle error responses that have the normalized format
    if (error.response?.data?.errors) {
      const errorMessage = error.response.data.errors[0]?.message || 'An error occurred';
      return Promise.reject(new Error(errorMessage));
    }
    return Promise.reject(error);
  }
);

// Workflow types (V1 - legacy)
export interface WorkflowStep {
  id: string;
  name: string;
  providerCode: string;
  checkType: string;
  required: boolean;
  timeout: number;
  config?: Record<string, unknown>;
}

// V2 Workflow types with embedded rules
export type StepDecision = 'continue' | 'deny' | 'review';
export type StepConnectorType = 'AND' | 'OR' | 'THEN';

export interface StepRuleAction {
  decision: StepDecision;
  reason: string;
  stopProcessing?: boolean; // If true, don't evaluate more rules after this one matches
  riskScoreModifier?: number;
  createCase?: boolean;
  casePriority?: 'low' | 'normal' | 'high' | 'critical';
}

export interface StepRule {
  id: string;
  name: string;
  priority: number; // Lower = evaluated first
  conditions: ConditionGroup;
  action: StepRuleAction;
}

export interface StepDefaultAction {
  decision: StepDecision;
  reason: string;
}

export interface WorkflowStepV2 {
  id: string;
  name: string;
  providerCode: string;
  checkType: string;
  required: boolean;
  timeout: number;
  config?: Record<string, unknown>;
  rules: StepRule[];
  defaultAction?: StepDefaultAction; // What to do if no rules match
  connector?: StepConnectorType;
}

export interface WorkflowDefinitionV2 {
  version: 2;
  steps: WorkflowStepV2[];
  finalRules?: StepRule[];
  settings?: {
    timeoutSeconds?: number;
    defaultDecision?: 'approved' | 'denied' | 'review';
  };
}

export interface Workflow {
  id: string;
  name: string;
  description?: string;
  endpointSlug?: string;
  status: 'active' | 'draft' | 'archived';
  isDefault: boolean;
  definition: {
    version?: 2;
    steps: WorkflowStep[] | WorkflowStepV2[];
    finalRules?: StepRule[];
    settings?: {
      executeParallel?: boolean;
      stopOnFirstFailure?: boolean;
      timeoutSeconds?: number;
      defaultDecision?: 'approved' | 'denied' | 'review';
    };
  };
  createdAt: string;
  updatedAt: string;
}

// Condition types (used in step rules)
export interface RuleCondition {
  field: string;
  operator: string;
  value?: unknown; // Optional for operators like is_null, is_true, is_error etc.
}

export interface ConditionGroup {
  logic: 'AND' | 'OR';
  conditions: (RuleCondition | ConditionGroup)[];
}

// API Key types
export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  environment: 'sandbox' | 'production';
  createdAt: string;
  revokedAt?: string;
}

export interface ApiKeyWithSecret extends ApiKey {
  key: string;
}

// Provider Catalog types
export interface RuleField {
  path: string;
  label: string;
  type: 'number' | 'boolean' | 'string' | 'array' | 'date';
  description?: string;
}

export interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea' | 'email' | 'phone';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface EndpointConfig {
  path?: string;
  method?: string;
  queryTemplate?: Record<string, string>;
  bodyTemplate?: Record<string, unknown>;
}

export interface CheckType {
  id: string;
  code: string;
  name: string;
  description?: string;
  ruleFields: RuleField[];
  inputFields: InputField[];
  sampleResponse?: Record<string, unknown>;
  endpointConfig?: EndpointConfig;
  isActive: boolean;
}

export interface ProviderCatalogEntry {
  id: string;
  code: string;
  name: string;
  category: string;
  description?: string;
  logoUrl?: string;
  documentationUrl?: string;
  isActive: boolean;
  credentialSchema: Record<string, unknown>;
  checkTypes: CheckType[];
}

// Legacy Provider type (for backwards compatibility)
export interface Provider {
  code: string;
  name: string;
  category: string;
  description: string;
  isConfigured: boolean;
  checkTypes: Array<{
    code: string;
    name: string;
    description: string;
  }>;
}

// ============================================================================
// FORM BUILDER TYPES
// ============================================================================

export interface VisibilityCondition {
  fieldId: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'is_empty' | 'is_not_empty' | 'greater_than' | 'less_than';
  value: unknown;
}

export interface FieldVisibilityRule {
  logic: 'AND' | 'OR';
  conditions: VisibilityCondition[];
}

export interface FieldValidation {
  pattern?: string;
  patternMessage?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
}

export interface FieldBinding {
  workflowId: string;
  stepId: string;
  providerFieldName: string;
}

export interface FormFieldConfig {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea' | 'email' | 'phone';
  placeholder?: string;
  helpText?: string;
  required: boolean;
  bindings: FieldBinding[];
  options?: Array<{ value: string; label: string }>;
  visibilityRules?: FieldVisibilityRule;
  validation?: FieldValidation;
}

export interface FormSection {
  id: string;
  title: string;
  description?: string;
  order: number;
  collapsible?: boolean;
  fields: FormFieldConfig[];
}

export interface FormWorkflowRef {
  workflowId: string;
  workflowName: string;
  isPrimary?: boolean;
}

export interface FormSettings {
  submitButtonText?: string;
  successMessage?: string;
  showProgressBar?: boolean;
  theme?: 'light' | 'dark';
}

export interface FormConfig {
  version: 1;
  workflows: FormWorkflowRef[];
  sections: FormSection[];
  settings?: FormSettings;
}

export interface Form {
  id: string;
  name: string;
  slug: string;
  description?: string;
  status: 'draft' | 'published' | 'archived';
  config: FormConfig;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFormInput {
  name: string;
  slug?: string;
  description?: string;
  config?: FormConfig;
}

export interface AvailableField {
  workflowId: string;
  workflowName: string;
  stepId: string;
  stepName: string;
  providerCode: string;
  checkType: string;
  field: {
    name: string;
    label: string;
    type: string;
    required: boolean;
    placeholder?: string;
    helpText?: string;
  };
}

// ============================================================================
// FORM FLOW TYPES (Separate from Forms - multi-stage conditional flows)
// ============================================================================

export type FormFlowFieldType = 'text' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'file' | 'hidden';
export type FormFlowSectionType = 'visible' | 'silent';
export type FormFlowTriggerType = 'initial' | 'on_workflow_result' | 'on_rule_action' | 'manual';
export type FormFlowWorkflowResult = 'verified' | 'denied' | 'review' | 'error';
export type FormFlowBranchTargetType = 'section' | 'success' | 'failure' | 'pending' | 'case';
export type FormFlowOnCompleteType = 'trigger_workflow' | 'run_pipeline' | 'evaluate_rules' | 'goto_section' | 'create_case' | 'show_success' | 'show_failure';
export type FormFlowSubmissionStatus = 'in_progress' | 'completed' | 'failed' | 'pending_review';

export interface FormFlowFieldSource {
  type: 'user_input' | 'workflow_response' | 'static';
  sectionId?: string;
  fieldPath?: string;
  staticValue?: unknown;
}

export interface FormFlowFieldValidation {
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  message?: string; // Custom error message
}

export interface FormFlowFieldVisibilityCondition {
  fieldId: string;  // ID of another field in the same section
  operator: 'equals' | 'not_equals' | 'contains' | 'is_empty' | 'is_not_empty' | 'greater_than' | 'less_than';
  value: unknown;
}

export interface FormFlowFieldVisibility {
  logic: 'AND' | 'OR';
  conditions: FormFlowFieldVisibilityCondition[];
}

export interface FormFlowField {
  id: string;
  name: string;
  label: string;
  type: FormFlowFieldType;
  required: boolean;
  source: FormFlowFieldSource;
  visible: boolean;
  placeholder?: string;
  helpText?: string;
  validation?: FormFlowFieldValidation;
  options?: Array<{ value: string; label: string }>;
  visibilityRules?: FormFlowFieldVisibility;  // Conditional visibility based on other fields
}

export interface FormFlowSectionTrigger {
  type: FormFlowTriggerType;
  sourceSectionId?: string;
  workflowResult?: FormFlowWorkflowResult;
  ruleId?: string; // For on_rule_action trigger
}

export interface FormFlowFieldMapping {
  source: string;
  target: string;
}

export interface FormFlowOnCompleteAction {
  type: FormFlowOnCompleteType;
  workflowId?: string;
  pipelineId?: string;
  sectionId?: string;
  inputMappings?: FormFlowFieldMapping[];
}

export interface FormFlowBranchTarget {
  type: FormFlowBranchTargetType;
  sectionId?: string;
}

export interface FormFlowSectionBranches {
  onVerified?: FormFlowBranchTarget;
  onDenied?: FormFlowBranchTarget;
  onReview?: FormFlowBranchTarget;
  onError?: FormFlowBranchTarget;
}

export interface FormFlowSection {
  id: string;
  name: string;
  description?: string;
  order: number;
  sectionType: FormFlowSectionType;
  trigger: FormFlowSectionTrigger;
  fields: FormFlowField[];
  onComplete?: FormFlowOnCompleteAction;
  branches?: FormFlowSectionBranches;
}

export interface FormFlowSettings {
  showProgressSteps?: boolean;
  theme?: 'light' | 'dark';
  successMessage?: string;
  failureMessage?: string;
  pendingMessage?: string;
}

export interface FormFlow {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  slug: string;
  sections: FormFlowSection[];
  pipelines?: EnrichmentPipeline[];
  decisionRules?: DecisionRule[];
  settings: FormFlowSettings;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// ENRICHMENT PIPELINE TYPES (New Architecture)
// ============================================================================

// Re-export ConditionOperator from shared package
export type ConditionOperator = SharedConditionOperator;

// Note: RuleCondition is defined earlier in the file (line ~142)

export interface Enrichment {
  id: string;
  name: string;
  provider: string;
  checkType: string;
  workflowId?: string; // Hybrid: can reference workflow instead
  inputMapping: Record<string, string>; // provider field -> context path
  outputKey: string;
  parallel?: boolean;
  optional?: boolean;
  timeout?: number;
  condition?: RuleCondition;
}

export interface PipelineRuleAction {
  type: 'goto_section' | 'run_pipeline' | 'continue';
  sectionId?: string;
  pipelineId?: string;
  reason?: string;
}

export interface PipelineRule {
  id: string;
  name: string;
  priority: number;
  conditions: RuleCondition[];
  action: PipelineRuleAction;
}

export interface PipelineOnComplete {
  type: 'evaluate_decision_rules' | 'run_pipeline' | 'goto_section';
  pipelineId?: string;
  sectionId?: string;
}

export interface EnrichmentPipeline {
  id: string;
  name: string;
  triggerAfterSections: string[];
  enrichments: Enrichment[];
  postRules?: PipelineRule[];
  onComplete: PipelineOnComplete;
}

export interface DecisionRuleAction {
  type: 'approve' | 'deny' | 'review' | 'goto_section';
  message?: string;
  reason?: string;
  sectionId?: string;
}

export interface DecisionRuleConditions {
  logic: 'AND' | 'OR';
  conditions: RuleCondition[];
}

export interface DecisionRule {
  id: string;
  name: string;
  priority: number;
  conditions: DecisionRuleConditions;
  action: DecisionRuleAction;
}

// ============================================================================
// Data Context (Runtime)
// ============================================================================

export interface EnrichmentResult {
  status: 'success' | 'error' | 'pending' | 'skipped';
  data?: Record<string, unknown>;
  error?: string;
  latencyMs?: number;
}

export interface DataContext {
  input: Record<string, unknown>;
  [enrichmentKey: string]: EnrichmentResult | Record<string, unknown>;
}

export interface CreateFormFlowInput {
  name: string;
  slug: string;
  description?: string;
  sections?: FormFlowSection[];
  pipelines?: EnrichmentPipeline[];
  decisionRules?: DecisionRule[];
  settings?: FormFlowSettings;
}

export interface UpdateFormFlowInput {
  name?: string;
  slug?: string;
  description?: string;
  sections?: FormFlowSection[];
  pipelines?: EnrichmentPipeline[];
  decisionRules?: DecisionRule[];
  settings?: FormFlowSettings;
  isPublished?: boolean;
}

export interface FormFlowSectionState {
  status: 'pending' | 'active' | 'completed' | 'skipped';
  workflowResult?: FormFlowWorkflowResult;
  data?: Record<string, unknown>;
  verificationId?: string;
  error?: string;
}

export interface FormFlowSubmission {
  id: string;
  formFlowId: string;
  tenantId: string;
  status: FormFlowSubmissionStatus;
  currentSectionId?: string;
  sectionStates: Record<string, FormFlowSectionState>;
  collectedData: Record<string, unknown>;
  verificationIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface FormFlowSubmissionResponse {
  submissionId: string;
  status: FormFlowSubmissionStatus;
  currentSectionId?: string;
  nextSection?: {
    id: string;
    name: string;
    fields: FormFlowField[];
    isVisible: boolean;
  };
  result?: {
    decision: 'verified' | 'denied' | 'review';
    message?: string;
  };
}

// Submissions list item for dashboard
export interface FormFlowSubmissionListItem {
  id: string;
  formFlowId: string;
  formFlowName: string;
  formFlowSlug: string;
  status: FormFlowSubmissionStatus;
  decision: 'verified' | 'denied' | 'review' | null;
  currentSectionId?: string;
  sectionStates: Record<string, FormFlowSectionState>;
  collectedData: Record<string, unknown>;
  verificationIds: string[];
  createdAt: string;
  updatedAt: string;
}

// Detailed submission for single view
export interface FormFlowSubmissionDetails extends FormFlowSubmissionListItem {
  sections: FormFlowSection[];
}

// ============================================================================
// WEBHOOK TYPES
// ============================================================================

export interface WebhookEndpoint {
  id: string;
  url: string;
  description?: string;
  secret: string; // Masked in list/get responses
  events: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEndpointWithSecret extends WebhookEndpoint {
  secret: string; // Full secret only shown on create
}

export interface WebhookDelivery {
  id: string;
  webhookEndpointId: string;
  eventType: string;
  eventId?: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'success' | 'failed' | 'retrying';
  attempts: number;
  lastAttemptAt?: string;
  nextRetryAt?: string;
  responseStatus?: number;
  responseBody?: string;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export const WEBHOOK_EVENT_TYPES = [
  'verification.completed',
  'verification.approved',
  'verification.denied',
  'verification.review_required',
  'verification.decision_overridden',
] as const;

export type WebhookEventType = typeof WEBHOOK_EVENT_TYPES[number];

export const api = {
  // Workflows - proxied through API Gateway to Workflow Service
  workflows: {
    list: async (): Promise<Workflow[]> => {
      const { data } = await apiClient.get('/workflows');
      return data;
    },
    get: async (id: string): Promise<Workflow> => {
      const { data } = await apiClient.get(`/workflows/${id}`);
      return data;
    },
    create: async (workflow: Partial<Workflow>): Promise<Workflow> => {
      const { data } = await apiClient.post('/workflows', workflow);
      return data;
    },
    update: async (id: string, workflow: Partial<Workflow>): Promise<Workflow> => {
      const { data } = await apiClient.put(`/workflows/${id}`, workflow);
      return data;
    },
    delete: async (id: string): Promise<void> => {
      await apiClient.delete(`/workflows/${id}`);
    },
    activate: async (id: string): Promise<Workflow> => {
      const { data } = await apiClient.post(`/workflows/${id}/activate`);
      return data;
    },
    archive: async (id: string): Promise<Workflow> => {
      const { data } = await apiClient.post(`/workflows/${id}/archive`);
      return data;
    },
  },

  // API Keys - handled by API Gateway directly
  apiKeys: {
    list: async (): Promise<ApiKey[]> => {
      const { data } = await apiClient.get('/api-keys');
      return data;
    },
    create: async (name: string, environment: 'sandbox' | 'production'): Promise<ApiKeyWithSecret> => {
      const { data } = await apiClient.post('/api-keys', { name, environment });
      return data;
    },
    revoke: async (id: string): Promise<void> => {
      await apiClient.delete(`/api-keys/${id}`);
    },
  },

  // Provider Catalog - proxied to Provider Gateway
  providerCatalog: {
    // Get all providers with their check types
    list: async (): Promise<ProviderCatalogEntry[]> => {
      const { data } = await apiClient.get('/providers');
      return data;
    },
    // Get simple list of provider codes for dropdowns
    listCodes: async (): Promise<Array<{ code: string; name: string; category: string }>> => {
      const { data } = await apiClient.get('/providers/codes');
      return data;
    },
    // Get single provider details
    get: async (code: string): Promise<ProviderCatalogEntry> => {
      const { data } = await apiClient.get(`/providers/${code}`);
      return data;
    },
    // Get check types for a provider
    getCheckTypes: async (providerCode: string): Promise<CheckType[]> => {
      const { data } = await apiClient.get(`/providers/${providerCode}/check-types`);
      return data;
    },
    // Get rule fields for a specific check type
    getRuleFields: async (providerCode: string, checkTypeCode: string): Promise<RuleField[]> => {
      const { data } = await apiClient.get(`/providers/${providerCode}/check-types/${checkTypeCode}/fields`);
      return data;
    },
    // Get sample response for a specific check type (for rule testing)
    getSampleResponse: async (providerCode: string, checkTypeCode: string): Promise<Record<string, unknown> | null> => {
      const checkTypes = await api.providerCatalog.getCheckTypes(providerCode);
      const checkType = checkTypes.find(ct => ct.code === checkTypeCode);
      return checkType?.sampleResponse ?? null;
    },
    // Get full check type details
    getCheckType: async (providerCode: string, checkTypeCode: string): Promise<CheckType | null> => {
      const checkTypes = await api.providerCatalog.getCheckTypes(providerCode);
      return checkTypes.find(ct => ct.code === checkTypeCode) ?? null;
    },
  },

  // Tenant Provider Configuration (BYOK)
  providers: {
    // Get all available providers with configuration status
    list: async (): Promise<Array<{
      code: string;
      name: string;
      category: string;
      description?: string;
      isConfigured: boolean;
      status?: string;
      healthStatus?: string;
      credentialFields: Array<{ key: string; label: string; type: string }>;
    }>> => {
      const { data } = await apiClient.get('/tenant/providers');
      return data;
    },
    // Get only configured providers
    listConfigured: async (): Promise<Array<{
      id: string;
      providerCode: string;
      name: string;
      environment: string;
      status: string;
      healthStatus?: string;
    }>> => {
      const { data } = await apiClient.get('/tenant/providers/configured');
      return data;
    },
    // Get config for a specific provider
    getConfig: async (code: string): Promise<any> => {
      const { data } = await apiClient.get(`/tenant/providers/${code}`);
      return data;
    },
    // Configure a provider with credentials
    configure: async (code: string, credentials: Record<string, string>, options?: { name?: string; environment?: 'sandbox' | 'production' }): Promise<any> => {
      const { data } = await apiClient.post(`/tenant/providers/${code}/configure`, {
        credentials,
        ...options,
      });
      return data;
    },
    // Test connection to a configured provider (uses stored credentials)
    testConnection: async (code: string): Promise<{ success: boolean; message: string; latencyMs?: number; details?: Record<string, unknown> }> => {
      const { data } = await apiClient.post(`/tenant/providers/${code}/test`);
      return data;
    },
    // Test credentials BEFORE saving them (validates they work with provider API)
    testCredentialsBeforeSave: async (code: string, credentials: Record<string, string>): Promise<{ success: boolean; message: string; latencyMs?: number; validationErrors?: string[] }> => {
      const { data } = await apiClient.post(`/tenant/providers/${code}/test-credentials`, { credentials });
      return data;
    },
    // Validate credentials format (no API call, just format check)
    validateCredentials: async (code: string, credentials: Record<string, string>): Promise<{ valid: boolean; errors: string[] }> => {
      const { data } = await apiClient.post(`/tenant/providers/${code}/validate`, { credentials });
      return data;
    },
    // Remove provider configuration
    remove: async (code: string): Promise<void> => {
      await apiClient.delete(`/tenant/providers/${code}`);
    },
  },

  // Verifications - proxied through API Gateway to Orchestrator
  verifications: {
    list: async (params?: { page?: number; limit?: number; status?: string; workflowId?: string }): Promise<{
      items: Array<{
        id: string;
        externalId?: string;
        workflowId: string;
        status: string;
        subjectType: string;
        finalDecision?: string;
        decisionReasons?: string[];
        riskScore?: number;
        metadata?: Record<string, unknown>;
        createdAt: string;
        startedAt?: string;
        completedAt?: string;
      }>;
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }> => {
      const { data } = await apiClient.get('/orchestrator/verifications', { params });
      return data;
    },
    get: async (id: string): Promise<any> => {
      const { data } = await apiClient.get(`/orchestrator/verifications/${id}`);
      return data;
    },
    overrideDecision: async (id: string, decision: 'approved' | 'denied', reason: string): Promise<any> => {
      const { data } = await apiClient.patch(`/orchestrator/verifications/${id}/decision`, { decision, reason });
      return data;
    },
    listNotes: async (id: string): Promise<Array<{
      id: string;
      verificationId: string;
      authorId?: string;
      authorName?: string;
      content: string;
      createdAt: string;
    }>> => {
      const { data } = await apiClient.get(`/orchestrator/verifications/${id}/notes`);
      return data;
    },
    addNote: async (id: string, content: string): Promise<{
      id: string;
      verificationId: string;
      authorId?: string;
      authorName?: string;
      content: string;
      createdAt: string;
    }> => {
      const { data } = await apiClient.post(`/orchestrator/verifications/${id}/notes`, { content });
      return data;
    },
  },

  // Custom Forms - Form Builder forms
  forms: {
    list: async (): Promise<Form[]> => {
      const { data } = await apiClient.get('/forms');
      return data;
    },
    get: async (id: string): Promise<Form> => {
      const { data } = await apiClient.get(`/forms/${id}`);
      return data;
    },
    create: async (form: CreateFormInput): Promise<Form> => {
      const { data } = await apiClient.post('/forms', form);
      return data;
    },
    update: async (id: string, form: Partial<CreateFormInput>): Promise<Form> => {
      const { data } = await apiClient.put(`/forms/${id}`, form);
      return data;
    },
    delete: async (id: string): Promise<void> => {
      await apiClient.delete(`/forms/${id}`);
    },
    publish: async (id: string): Promise<Form> => {
      const { data } = await apiClient.post(`/forms/${id}/publish`);
      return data;
    },
    unpublish: async (id: string): Promise<Form> => {
      const { data } = await apiClient.post(`/forms/${id}/unpublish`);
      return data;
    },
    archive: async (id: string): Promise<Form> => {
      const { data } = await apiClient.post(`/forms/${id}/archive`);
      return data;
    },
    getAvailableFields: async (workflowIds: string[]): Promise<AvailableField[]> => {
      const { data } = await apiClient.post('/forms/available-fields', { workflowIds });
      return data;
    },
    duplicate: async (id: string): Promise<Form> => {
      const { data } = await apiClient.post(`/forms/${id}/duplicate`);
      return data;
    },
  },

  // Workflow Execution - for testing workflows with real data
  execute: {
    // Execute a workflow with real API calls (for testing before activation)
    testWorkflow: async (workflowId: string, input: Record<string, unknown>): Promise<{
      id: string;
      status: 'completed' | 'failed' | 'partial';
      decision: 'approved' | 'denied' | 'review';
      riskScore?: number;
      executionTime: number;
      steps: Array<{
        stepId: string;
        stepName: string;
        provider: string;
        checkType: string;
        status: 'success' | 'error' | 'skipped';
        duration: number;
        response?: Record<string, unknown>;
        error?: string;
        rulesEvaluated: Array<{
          ruleName: string;
          matched: boolean;
          decision?: string;
          reason?: string;
        }>;
      }>;
    }> => {
      const { data } = await apiClient.post(`/workflows/${workflowId}/test`, { input });
      return data;
    },

    // Execute a workflow by endpoint slug (production use)
    executeBySlug: async (slug: string, subject: Record<string, unknown>): Promise<any> => {
      const { data } = await apiClient.post(`/workflows/${slug}/verify`, { subject });
      return data;
    },
  },

  // Form Flows - separate from forms, for multi-stage conditional verification flows
  formFlows: {
    list: async (): Promise<FormFlow[]> => {
      const { data } = await apiClient.get('/form-flows');
      return data;
    },
    get: async (id: string): Promise<FormFlow> => {
      const { data } = await apiClient.get(`/form-flows/${id}`);
      return data;
    },
    create: async (formFlow: CreateFormFlowInput): Promise<FormFlow> => {
      const { data } = await apiClient.post('/form-flows', formFlow);
      return data;
    },
    update: async (id: string, formFlow: UpdateFormFlowInput): Promise<FormFlow> => {
      const { data } = await apiClient.put(`/form-flows/${id}`, formFlow);
      return data;
    },
    delete: async (id: string): Promise<void> => {
      await apiClient.delete(`/form-flows/${id}`);
    },
    publish: async (id: string): Promise<FormFlow> => {
      const { data } = await apiClient.post(`/form-flows/${id}/publish`);
      return data;
    },
    unpublish: async (id: string): Promise<FormFlow> => {
      const { data } = await apiClient.post(`/form-flows/${id}/unpublish`);
      return data;
    },
    duplicate: async (id: string, newSlug: string): Promise<FormFlow> => {
      const { data } = await apiClient.post(`/form-flows/${id}/duplicate`, { newSlug });
      return data;
    },
    getBySlug: async (slug: string): Promise<FormFlow> => {
      const { data } = await apiClient.get(`/form-flows/public/by-slug/${slug}`);
      return data;
    },
    // Submission management
    startSubmission: async (formFlowId: string): Promise<FormFlowSubmissionResponse> => {
      const { data } = await apiClient.post(`/form-flows/${formFlowId}/submissions`);
      return data;
    },
    getSubmission: async (submissionId: string): Promise<FormFlowSubmission> => {
      const { data } = await apiClient.get(`/form-flows/submissions/${submissionId}`);
      return data;
    },
    submitSection: async (
      submissionId: string,
      sectionId: string,
      formData: Record<string, unknown>
    ): Promise<FormFlowSubmissionResponse> => {
      const { data } = await apiClient.post(
        `/form-flows/submissions/${submissionId}/sections/${sectionId}`,
        { data: formData }
      );
      return data;
    },
    // Submissions dashboard
    listSubmissions: async (options?: {
      formFlowId?: string;
      status?: string;
      limit?: number;
      offset?: number;
    }): Promise<{ submissions: FormFlowSubmissionListItem[]; total: number }> => {
      const params = new URLSearchParams();
      if (options?.formFlowId) params.append('formFlowId', options.formFlowId);
      if (options?.status) params.append('status', options.status);
      if (options?.limit) params.append('limit', options.limit.toString());
      if (options?.offset) params.append('offset', options.offset.toString());
      const queryString = params.toString();
      const { data } = await apiClient.get(`/form-flows/submissions/all${queryString ? `?${queryString}` : ''}`);
      return data;
    },
    getSubmissionDetails: async (submissionId: string): Promise<FormFlowSubmissionDetails> => {
      const { data } = await apiClient.get(`/form-flows/submissions/${submissionId}`);
      return data;
    },
  },

  // Webhooks - proxied through API Gateway to Orchestrator
  webhooks: {
    list: async (): Promise<WebhookEndpoint[]> => {
      const { data } = await apiClient.get('/orchestrator/webhooks');
      return data;
    },
    get: async (id: string): Promise<WebhookEndpoint> => {
      const { data } = await apiClient.get(`/orchestrator/webhooks/${id}`);
      return data;
    },
    create: async (endpoint: { url: string; events: string[]; description?: string }): Promise<WebhookEndpointWithSecret> => {
      const { data } = await apiClient.post('/orchestrator/webhooks', endpoint);
      return data;
    },
    update: async (id: string, updates: { url?: string; events?: string[]; description?: string; isActive?: boolean }): Promise<WebhookEndpoint> => {
      const { data } = await apiClient.put(`/orchestrator/webhooks/${id}`, updates);
      return data;
    },
    delete: async (id: string): Promise<void> => {
      await apiClient.delete(`/orchestrator/webhooks/${id}`);
    },
    rotateSecret: async (id: string): Promise<{ id: string; secret: string }> => {
      const { data } = await apiClient.post(`/orchestrator/webhooks/${id}/rotate-secret`);
      return data;
    },
    listDeliveries: async (id: string, page?: number, limit?: number): Promise<{
      items: WebhookDelivery[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }> => {
      const { data } = await apiClient.get(`/orchestrator/webhooks/${id}/deliveries`, {
        params: { page, limit },
      });
      return data;
    },
    test: async (id: string): Promise<{ success: boolean; deliveryId: string }> => {
      const { data } = await apiClient.post(`/orchestrator/webhooks/${id}/test`);
      return data;
    },
    listEventTypes: async (): Promise<string[]> => {
      const { data } = await apiClient.get('/orchestrator/webhooks/events/list');
      return data;
    },
  },
};
