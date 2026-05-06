import { IsString, IsBoolean, IsOptional, IsArray, ValidateNested, IsEnum, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

// ============================================================================
// Form Flow Field Types
// ============================================================================

export type FormFieldType = 'text' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'file' | 'hidden';
export type SectionType = 'visible' | 'silent';
export type TriggerType = 'initial' | 'on_workflow_result' | 'on_rule_action' | 'manual';
export type WorkflowResult = 'verified' | 'denied' | 'review' | 'error';
export type BranchTargetType = 'section' | 'success' | 'failure' | 'pending' | 'case';
export type OnCompleteType = 'trigger_workflow' | 'run_pipeline' | 'evaluate_rules' | 'goto_section' | 'create_case' | 'show_success' | 'show_failure';

// ============================================================================
// Field Source
// ============================================================================

export interface FieldSource {
  type: 'user_input' | 'workflow_response' | 'static';
  sectionId?: string;
  fieldPath?: string;
  staticValue?: unknown;
}

// ============================================================================
// Form Flow Field
// ============================================================================

export interface FormFlowField {
  id: string;
  name: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  source: FieldSource;
  visible: boolean;
  placeholder?: string;
  helpText?: string;
  validation?: {
    pattern?: string;
    minLength?: number;
    maxLength?: number;
    min?: number;
    max?: number;
  };
  options?: Array<{ value: string; label: string }>;
}

// ============================================================================
// Section Trigger
// ============================================================================

export interface SectionTrigger {
  type: TriggerType;
  sourceSectionId?: string;
  workflowResult?: WorkflowResult;
  ruleId?: string; // For on_rule_action trigger
}

// ============================================================================
// Field Mapping
// ============================================================================

export interface FieldMapping {
  source: string;
  target: string;
}

// ============================================================================
// On Complete Action
// ============================================================================

export interface OnCompleteAction {
  type: OnCompleteType;
  workflowId?: string;
  pipelineId?: string;
  sectionId?: string;
  inputMappings?: FieldMapping[];
}

// ============================================================================
// Branch Target
// ============================================================================

export interface BranchTarget {
  type: BranchTargetType;
  sectionId?: string;
}

// ============================================================================
// Section Branches
// ============================================================================

export interface SectionBranches {
  onVerified?: BranchTarget;
  onDenied?: BranchTarget;
  onReview?: BranchTarget;
  onError?: BranchTarget;
}

// ============================================================================
// Form Section
// ============================================================================

export interface FormSection {
  id: string;
  name: string;
  description?: string;
  order: number;
  sectionType: SectionType;
  trigger: SectionTrigger;
  fields: FormFlowField[];
  onComplete?: OnCompleteAction;
  branches?: SectionBranches;
}

// ============================================================================
// Form Flow Settings
// ============================================================================

export interface FormFlowSettings {
  showProgressSteps?: boolean;
  theme?: 'light' | 'dark';
  successMessage?: string;
  failureMessage?: string;
  pendingMessage?: string;
  /** Default decision when no decision rules match. Defaults to 'review' (fail-closed). */
  defaultDecision?: 'approve' | 'deny' | 'review';
}

// ============================================================================
// Form Flow (Full Model)
// ============================================================================

export interface FormFlow {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  slug: string;
  sections: FormSection[];
  pipelines?: EnrichmentPipeline[];
  decisionRules?: DecisionRule[];
  settings: FormFlowSettings;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// Enrichment Pipeline Types (New Architecture)
// ============================================================================

export type ConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'greater_than_or_equals'
  | 'less_than'
  | 'less_than_or_equals'
  | 'contains'
  | 'not_contains'
  | 'exists'
  | 'not_exists'
  | 'is_error'
  | 'is_success'
  | 'in'
  | 'not_in';

export interface RuleCondition {
  field: string;
  operator: ConditionOperator;
  value?: unknown;
}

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
  conditions: DecisionRuleConditions | RuleCondition[]; // Support both formats for backwards compatibility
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

// ============================================================================
// DTOs for API
// ============================================================================

export class CreateFormFlowDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsString()
  slug!: string;

  @IsOptional()
  @IsArray()
  sections?: FormSection[];

  @IsOptional()
  @IsObject()
  settings?: FormFlowSettings;
}

export class UpdateFormFlowDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsArray()
  sections?: FormSection[];

  @IsOptional()
  @IsArray()
  pipelines?: EnrichmentPipeline[];

  @IsOptional()
  @IsArray()
  decisionRules?: DecisionRule[];

  @IsOptional()
  @IsObject()
  settings?: FormFlowSettings;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

// ============================================================================
// Form Flow Submission Types
// ============================================================================

export type SubmissionStatus = 'in_progress' | 'completed' | 'failed' | 'pending_review';

export interface SectionState {
  status: 'pending' | 'active' | 'completed' | 'skipped';
  workflowResult?: WorkflowResult;
  data?: Record<string, unknown>;
  verificationId?: string;
  error?: string;
  // Workflow execution details for visibility/audit
  workflowDetails?: {
    riskScore?: number;
    reasons?: string[];
    riskLevel?: string;
    executedAt?: string;
  };
}

export interface FormFlowSubmission {
  id: string;
  formFlowId: string;
  tenantId: string;
  status: SubmissionStatus;
  currentSectionId?: string;
  sectionStates: Record<string, SectionState>;
  collectedData: Record<string, unknown>;
  verificationIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// Execution DTOs
// ============================================================================

export class StartSubmissionDto {
  @IsString()
  formFlowId!: string;
}

export class SubmitSectionDto {
  @IsString()
  submissionId!: string;

  @IsString()
  sectionId!: string;

  @IsObject()
  data!: Record<string, unknown>;
}

export class SubmissionResponseDto {
  submissionId!: string;
  status!: SubmissionStatus;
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
