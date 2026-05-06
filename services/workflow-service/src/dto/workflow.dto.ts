import { IsString, IsOptional, IsBoolean, IsArray, ValidateNested, IsNumber, Min, Max, IsEnum, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

// Rule Condition DTO
export class RuleConditionDto {
  @IsString()
  field: string;

  @IsString()
  operator: string;

  @IsOptional()
  value?: unknown;
}

// Condition Group DTO (recursive for nested conditions)
export class ConditionGroupDto {
  @IsIn(['AND', 'OR'])
  logic: 'AND' | 'OR';

  @IsArray()
  conditions: (RuleConditionDto | ConditionGroupDto)[];
}

// Rule Action DTO
export class RuleActionDto {
  @IsIn(['continue', 'deny', 'review'])
  decision: 'continue' | 'deny' | 'review';

  @IsString()
  @IsOptional()
  reason?: string;

  @IsNumber()
  @IsOptional()
  riskScoreModifier?: number;

  @IsBoolean()
  @IsOptional()
  createCase?: boolean;

  @IsIn(['low', 'normal', 'high', 'critical'])
  @IsOptional()
  casePriority?: 'low' | 'normal' | 'high' | 'critical';
}

// Step Rule DTO
export class StepRuleDto {
  @IsString()
  id: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsNumber()
  @IsOptional()
  priority?: number;

  @ValidateNested()
  @Type(() => ConditionGroupDto)
  conditions: ConditionGroupDto;

  @ValidateNested()
  @Type(() => RuleActionDto)
  action: RuleActionDto;
}

// Workflow Step DTO (V2 with embedded rules)
export class WorkflowStepDto {
  @IsString()
  id: string;

  @IsString()
  name: string;

  @IsString()
  providerCode: string;

  @IsString()
  checkType: string;

  @IsBoolean()
  @IsOptional()
  required?: boolean = true;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Max(300)
  timeout?: number = 60;

  @IsOptional()
  config?: Record<string, unknown>;

  // V2: Embedded rules for this step
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StepRuleDto)
  @IsOptional()
  rules?: StepRuleDto[];

  // V2: Connector to next step (AND, OR, THEN)
  @IsIn(['AND', 'OR', 'THEN'])
  @IsOptional()
  connector?: 'AND' | 'OR' | 'THEN';
}

// Workflow Settings DTO
export class WorkflowSettingsDto {
  @IsBoolean()
  @IsOptional()
  executeParallel?: boolean = false;

  @IsBoolean()
  @IsOptional()
  stopOnFirstFailure?: boolean = true;

  @IsNumber()
  @IsOptional()
  @Min(30)
  @Max(600)
  timeoutSeconds?: number = 300;

  // V2: Default decision if all steps pass without short-circuit
  @IsIn(['approved', 'denied', 'review'])
  @IsOptional()
  defaultDecision?: 'approved' | 'denied' | 'review';
}

// Workflow Definition DTO
export class WorkflowDefinitionDto {
  // V2: Schema version
  @IsNumber()
  @IsOptional()
  version?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps: WorkflowStepDto[];

  // V2: Final rules to run after all steps complete
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StepRuleDto)
  @IsOptional()
  finalRules?: StepRuleDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => WorkflowSettingsDto)
  settings?: WorkflowSettingsDto;
}

// Create Workflow DTO
export class CreateWorkflowDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  endpointSlug?: string;  // V2: Unique API endpoint slug

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean = false;

  @ValidateNested()
  @Type(() => WorkflowDefinitionDto)
  definition: WorkflowDefinitionDto;
}

// Update Workflow DTO
export class UpdateWorkflowDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  endpointSlug?: string;  // V2: Unique API endpoint slug

  @IsEnum(['draft', 'active', 'archived'])
  @IsOptional()
  status?: string;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ValidateNested()
  @Type(() => WorkflowDefinitionDto)
  @IsOptional()
  definition?: WorkflowDefinitionDto;
}

// Workflow Response DTO
export class WorkflowResponseDto {
  id: string;
  name: string;
  description?: string;
  endpointSlug?: string;  // V2: Unique API endpoint slug
  status: string;
  isDefault: boolean;
  definition: WorkflowDefinitionDto;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}
