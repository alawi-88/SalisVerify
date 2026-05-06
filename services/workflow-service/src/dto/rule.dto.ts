import { IsString, IsOptional, IsBoolean, IsArray, ValidateNested, IsNumber, IsEnum, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { RuleOperator, LogicalOperator, VerificationDecision, CasePriority } from '@salis/shared';

// Single Rule Condition DTO
export class RuleConditionDto {
  @IsString()
  field: string;

  @IsEnum([
    'equals', 'not_equals', 'greater_than', 'greater_than_or_equals',
    'less_than', 'less_than_or_equals', 'contains', 'not_contains',
    'in_list', 'not_in_list', 'is_true', 'is_false', 'is_null', 'is_not_null', 'regex'
  ])
  operator: string;

  @IsOptional()
  value?: unknown;
}

// Condition Group DTO (supports nested AND/OR)
export class ConditionGroupDto {
  @IsEnum(['AND', 'OR'])
  logic: 'AND' | 'OR';

  @IsArray()
  conditions: (RuleConditionDto | ConditionGroupDto)[];
}

// Rule Action DTO
export class RuleActionDto {
  @IsEnum(['approved', 'denied', 'review', 'manual'])
  decision: string;

  @IsString()
  reason: string;

  @IsNumber()
  @IsOptional()
  riskScoreModifier?: number;

  @IsBoolean()
  @IsOptional()
  createCase?: boolean = false;

  @IsEnum(['low', 'normal', 'high', 'critical'])
  @IsOptional()
  casePriority?: string;

  @IsBoolean()
  @IsOptional()
  stopProcessing?: boolean = true;
}

// Create Decision Rule DTO
export class CreateRuleDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  workflowId?: string; // null = applies to all workflows

  @IsNumber()
  @IsOptional()
  priority?: number = 0;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean = true;

  @ValidateNested()
  @Type(() => ConditionGroupDto)
  conditions: ConditionGroupDto;

  @ValidateNested()
  @Type(() => RuleActionDto)
  action: RuleActionDto;
}

// Update Decision Rule DTO
export class UpdateRuleDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  workflowId?: string;

  @IsNumber()
  @IsOptional()
  priority?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ValidateNested()
  @Type(() => ConditionGroupDto)
  @IsOptional()
  conditions?: ConditionGroupDto;

  @ValidateNested()
  @Type(() => RuleActionDto)
  @IsOptional()
  action?: RuleActionDto;
}

// Rule Response DTO
export class RuleResponseDto {
  id: string;
  name: string;
  description?: string;
  workflowId?: string;
  priority: number;
  isActive: boolean;
  conditions: ConditionGroupDto;
  action: RuleActionDto;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

// Apply Preset Rule DTO
export class ApplyPresetDto {
  @IsString()
  presetId: string;

  @IsUUID()
  @IsOptional()
  workflowId?: string;

  @IsOptional()
  customizations?: Record<string, unknown>; // Override configurable values
}
