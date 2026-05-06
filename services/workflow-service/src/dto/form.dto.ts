import {
  IsString,
  IsOptional,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsNumber,
  IsIn,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

// ============================================================================
// FIELD VISIBILITY DTOs
// ============================================================================

export class VisibilityConditionDto {
  @IsString()
  fieldId: string;

  @IsIn(['equals', 'not_equals', 'contains', 'is_empty', 'is_not_empty', 'greater_than', 'less_than'])
  operator: string;

  @IsOptional()
  value?: unknown;
}

export class FieldVisibilityRuleDto {
  @IsIn(['AND', 'OR'])
  logic: 'AND' | 'OR';

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VisibilityConditionDto)
  conditions: VisibilityConditionDto[];
}

// ============================================================================
// FIELD VALIDATION DTOs
// ============================================================================

export class FieldValidationDto {
  @IsString()
  @IsOptional()
  pattern?: string;

  @IsString()
  @IsOptional()
  patternMessage?: string;

  @IsNumber()
  @IsOptional()
  minLength?: number;

  @IsNumber()
  @IsOptional()
  maxLength?: number;

  @IsNumber()
  @IsOptional()
  min?: number;

  @IsNumber()
  @IsOptional()
  max?: number;
}

// ============================================================================
// FIELD BINDING DTOs
// ============================================================================

export class FieldBindingDto {
  @IsString()
  workflowId: string;

  @IsString()
  stepId: string;

  @IsString()
  providerFieldName: string;
}

// ============================================================================
// FORM FIELD DTOs
// ============================================================================

export class FieldOptionDto {
  @IsString()
  value: string;

  @IsString()
  label: string;
}

export class FormFieldConfigDto {
  @IsString()
  id: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  label: string;

  @IsIn(['text', 'number', 'date', 'select', 'checkbox', 'textarea', 'email', 'phone'])
  type: string;

  @IsString()
  @IsOptional()
  placeholder?: string;

  @IsString()
  @IsOptional()
  helpText?: string;

  @IsBoolean()
  @IsOptional()
  required?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FieldBindingDto)
  @IsOptional()
  bindings?: FieldBindingDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FieldOptionDto)
  @IsOptional()
  options?: FieldOptionDto[];

  @ValidateNested()
  @Type(() => FieldVisibilityRuleDto)
  @IsOptional()
  visibilityRules?: FieldVisibilityRuleDto;

  @ValidateNested()
  @Type(() => FieldValidationDto)
  @IsOptional()
  validation?: FieldValidationDto;
}

// ============================================================================
// FORM SECTION DTOs
// ============================================================================

export class FormSectionDto {
  @IsString()
  id: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsNumber()
  order: number;

  @IsBoolean()
  @IsOptional()
  collapsible?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormFieldConfigDto)
  fields: FormFieldConfigDto[];
}

// ============================================================================
// FORM WORKFLOW REFERENCE DTOs
// ============================================================================

export class FormWorkflowRefDto {
  @IsString()
  workflowId: string;

  @IsString()
  workflowName: string;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;
}

// ============================================================================
// FORM SETTINGS DTOs
// ============================================================================

export class FormSettingsDto {
  @IsString()
  @IsOptional()
  submitButtonText?: string;

  @IsString()
  @IsOptional()
  successMessage?: string;

  @IsBoolean()
  @IsOptional()
  showProgressBar?: boolean;

  @IsIn(['light', 'dark'])
  @IsOptional()
  theme?: 'light' | 'dark';
}

// ============================================================================
// FORM CONFIG DTOs
// ============================================================================

export class FormConfigDto {
  @IsNumber()
  @IsOptional()
  version?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormWorkflowRefDto)
  @IsOptional()
  workflows?: FormWorkflowRefDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormSectionDto)
  @IsOptional()
  sections?: FormSectionDto[];

  @ValidateNested()
  @Type(() => FormSettingsDto)
  @IsOptional()
  settings?: FormSettingsDto;
}

// ============================================================================
// FORM CRUD DTOs
// ============================================================================

export class CreateFormDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @ValidateNested()
  @Type(() => FormConfigDto)
  @IsOptional()
  config?: FormConfigDto;
}

export class UpdateFormDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsOptional()
  name?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @IsOptional()
  slug?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @ValidateNested()
  @Type(() => FormConfigDto)
  @IsOptional()
  config?: FormConfigDto;
}

export class FormResponseDto {
  id: string;
  name: string;
  slug: string;
  description?: string;
  status: string;
  config: FormConfigDto;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// AVAILABLE FIELDS DTOs
// ============================================================================

export class GetAvailableFieldsDto {
  @IsArray()
  @IsString({ each: true })
  workflowIds: string[];
}

export class AvailableFieldDto {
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
