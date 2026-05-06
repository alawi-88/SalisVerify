import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import axios from 'axios';

/**
 * Form field config from the form builder
 */
interface FormFieldConfig {
  id: string;
  name: string;
  label: string;
  type: string;
  placeholder?: string;
  helpText?: string;
  required: boolean;
  bindings: Array<{
    workflowId: string;
    stepId: string;
    providerFieldName: string;
  }>;
  options?: Array<{ value: string; label: string }>;
  visibilityRules?: {
    logic: 'AND' | 'OR';
    conditions: Array<{
      fieldId: string;
      operator: string;
      value: unknown;
    }>;
  };
  validation?: {
    pattern?: string;
    patternMessage?: string;
    minLength?: number;
    maxLength?: number;
    min?: number;
    max?: number;
  };
}

/**
 * Form section from the form builder
 */
interface FormSection {
  id: string;
  title: string;
  description?: string;
  order: number;
  collapsible?: boolean;
  fields: FormFieldConfig[];
}

/**
 * Form config from the form builder
 */
interface FormConfig {
  version: number;
  workflows: Array<{
    workflowId: string;
    workflowName: string;
    isPrimary?: boolean;
  }>;
  sections: FormSection[];
  settings?: {
    submitButtonText?: string;
    successMessage?: string;
    showProgressBar?: boolean;
    theme?: 'light' | 'dark';
  };
}

/**
 * Public form render response
 */
interface PublicFormRender {
  formId: string;
  name: string;
  description?: string;
  slug: string;
  sections: FormSection[];
  settings: {
    submitButtonText: string;
    successMessage: string;
    showProgressBar: boolean;
    theme: 'light' | 'dark';
  };
}

/**
 * Form submission request
 */
interface FormSubmitDto {
  data: Record<string, unknown>;
  metadata?: {
    referrer?: string;
    source?: string;
  };
}

/**
 * Form submission response
 */
interface FormSubmitResponse {
  success: boolean;
  verificationId?: string;
  decision?: 'approved' | 'denied' | 'review';
  riskScore?: number;
  message: string;
  errorCode?: string;
  errors?: Array<{ field?: string; message: string }>;
}

/**
 * Validation error
 */
interface ValidationError {
  field: string;
  message: string;
}

/**
 * FormController - Public form endpoints for custom forms
 *
 * These endpoints are PUBLIC (no authentication required) and allow
 * external users to:
 * 1. Get the form schema for rendering
 * 2. Submit form data to execute linked workflows
 *
 * Form slugs are globally unique across all tenants.
 * Rate limiting is applied to prevent abuse.
 */
@Controller('f')
export class FormController {
  private readonly logger = new Logger(FormController.name);
  private readonly workflowServiceUrl: string;
  private readonly orchestratorUrl: string;

  constructor() {
    this.workflowServiceUrl = process.env.WORKFLOW_SERVICE_URL || 'http://localhost:3002';
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
  }

  /**
   * GET /api/v1/f/:slug
   *
   * Returns the public form schema for rendering.
   * Only published forms are returned.
   *
   * This is a PUBLIC endpoint - no authentication required.
   * Rate limited to 10 requests per minute per IP.
   */
  @Get(':slug')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async getPublicForm(@Param('slug') slug: string): Promise<PublicFormRender> {
    this.logger.log({ message: 'Getting public form', slug });

    try {
      // Get form by slug from workflow-service (public endpoint)
      const formResponse = await axios.get(
        `${this.workflowServiceUrl}/api/v1/forms/public/by-slug/${slug}`
      );

      // The workflow service wraps response in { success, data, meta }
      const form = formResponse.data?.data || formResponse.data;

      if (!form || !form.id) {
        throw new NotFoundException(`Form with slug "${slug}" not found`);
      }

      // Only return published forms
      if (form.status !== 'published') {
        throw new NotFoundException(`Form with slug "${slug}" not found`);
      }

      const config: FormConfig = form.config || {
        version: 1,
        workflows: [],
        sections: [],
        settings: {},
      };

      return {
        formId: form.id,
        name: form.name,
        description: form.description,
        slug: form.slug,
        sections: config.sections || [],
        settings: {
          submitButtonText: config.settings?.submitButtonText || 'Submit',
          successMessage: config.settings?.successMessage || 'Submitted successfully',
          showProgressBar: config.settings?.showProgressBar || false,
          theme: config.settings?.theme || 'light',
        },
      };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        throw new NotFoundException(`Form with slug "${slug}" not found`);
      }
      this.logger.error({
        message: 'Error fetching public form',
        slug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw new NotFoundException(`Form with slug "${slug}" not found`);
    }
  }

  /**
   * POST /api/v1/f/:slug/submit
   *
   * Submits form data and executes linked workflows.
   * Validates visibility rules and field bindings.
   *
   * This is a PUBLIC endpoint - no authentication required.
   * Rate limited to 5 requests per minute per IP.
   */
  @Post(':slug/submit')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async submitForm(
    @Param('slug') slug: string,
    @Body() dto: FormSubmitDto,
    @Req() req: any
  ): Promise<FormSubmitResponse> {
    this.logger.log({
      message: 'Form submission received',
      slug,
      fieldCount: Object.keys(dto.data || {}).length,
    });

    // Validate input exists
    if (!dto.data || Object.keys(dto.data).length === 0) {
      throw new BadRequestException('Form data is required');
    }

    try {
      // 1. Get form by slug (public endpoint returns tenantId)
      const formResponse = await axios.get(
        `${this.workflowServiceUrl}/api/v1/forms/public/by-slug/${slug}`
      );

      const form = formResponse.data?.data || formResponse.data;
      if (!form || !form.id) {
        throw new NotFoundException(`Form with slug "${slug}" not found`);
      }

      // Only allow published forms
      if (form.status !== 'published') {
        throw new NotFoundException(`Form with slug "${slug}" not found`);
      }

      const config: FormConfig = form.config;
      const tenantId = form.tenantId;

      if (!tenantId) {
        this.logger.error({ message: 'Form missing tenantId', formId: form.id });
        return {
          success: false,
          message: 'Form configuration error',
          errorCode: 'CONFIG_ERROR',
        };
      }

      // 2. Validate form data
      const validationErrors = this.validateFormData(dto.data, config);
      if (validationErrors.length > 0) {
        this.logger.warn({
          message: 'Form validation failed',
          slug,
          errors: validationErrors,
        });
        return {
          success: false,
          message: 'Validation failed',
          errorCode: 'VALIDATION_FAILED',
          errors: validationErrors,
        };
      }

      // 3. Resolve field bindings
      // Map form field values to workflow step input fields
      const workflowInputs = this.resolveFieldBindings(dto.data, config);

      // 4. Execute workflows
      const results: Array<{
        workflowId: string;
        workflowName: string;
        verificationId: string;
        decision: string;
        riskScore: number;
      }> = [];

      for (const workflowRef of config.workflows) {
        const workflowInput = workflowInputs.get(workflowRef.workflowId);
        if (!workflowInput) continue;

        try {
          const executionResponse = await axios.post(
            `${this.orchestratorUrl}/api/v1/orchestrator/execute`,
            {
              workflowId: workflowRef.workflowId,
              subject: {
                type: 'business', // Will be inferred by orchestrator
                ...workflowInput,
              },
              metadata: {
                source: 'custom_form',
                formId: form.id,
                formSlug: slug,
                referrer: dto.metadata?.referrer || req.headers?.referer,
                userAgent: req.headers?.['user-agent'],
                ipAddress: req.ip || req.connection?.remoteAddress,
              },
            },
            {
              headers: { 'x-tenant-id': tenantId },
              timeout: 120000,
            }
          );

          const responseData = executionResponse.data?.data || executionResponse.data;
          const verification = responseData?.verification || {};
          const decisionResult = responseData?.decision || {};

          results.push({
            workflowId: workflowRef.workflowId,
            workflowName: workflowRef.workflowName,
            verificationId: verification.id,
            decision: decisionResult.decision || verification.finalDecision || 'review',
            riskScore: decisionResult.riskScore || verification.riskScore || 0,
          });
        } catch (error) {
          this.logger.error({
            message: 'Workflow execution failed',
            workflowId: workflowRef.workflowId,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          // Continue with other workflows
        }
      }

      if (results.length === 0) {
        return {
          success: false,
          message: 'No workflows executed',
          errorCode: 'EXECUTION_FAILED',
        };
      }

      // 5. Aggregate results (worst case decision wins)
      const finalDecision = this.aggregateDecisions(results.map(r => r.decision));
      const avgRiskScore = Math.round(
        results.reduce((sum, r) => sum + r.riskScore, 0) / results.length
      );

      this.logger.log({
        message: 'Form submission executed',
        slug,
        workflowCount: results.length,
        finalDecision,
      });

      return {
        success: true,
        verificationId: results[0]?.verificationId,
        decision: finalDecision as 'approved' | 'denied' | 'review',
        riskScore: avgRiskScore,
        message: this.getDecisionMessage(finalDecision, config.settings?.successMessage),
      };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        throw new NotFoundException(`Form with slug "${slug}" not found`);
      }

      this.logger.error({
        message: 'Form submission failed',
        slug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      return {
        success: false,
        message: 'Verification processing failed. Please try again later.',
        errorCode: 'VERIFICATION_FAILED',
      };
    }
  }

  /**
   * Validate form data against form config
   */
  private validateFormData(
    data: Record<string, unknown>,
    config: FormConfig
  ): ValidationError[] {
    const errors: ValidationError[] = [];

    // Security defaults
    const DEFAULT_MAX_STRING_LENGTH = 1000;
    const ABSOLUTE_MAX_STRING_LENGTH = 10000;

    // Build field map
    const fieldMap = new Map<string, FormFieldConfig>();
    for (const section of config.sections || []) {
      for (const field of section.fields || []) {
        fieldMap.set(field.name, field);
      }
    }

    // Check for unknown fields
    for (const key of Object.keys(data)) {
      if (!fieldMap.has(key)) {
        errors.push({ field: key, message: 'Unknown field' });
      }
    }

    // Validate each field
    for (const [name, field] of fieldMap.entries()) {
      const value = data[name];

      // Check visibility rules - if field should be hidden, skip validation
      if (field.visibilityRules && !this.evaluateVisibility(field.visibilityRules, data, fieldMap)) {
        continue;
      }

      // Required check
      if (field.required && (value === undefined || value === null || value === '')) {
        errors.push({ field: name, message: 'Required field' });
        continue;
      }

      // Skip if empty and not required
      if (value === undefined || value === null || value === '') continue;

      // Prevent nested objects
      if (typeof value === 'object' && value !== null) {
        errors.push({ field: name, message: 'Nested objects not allowed' });
        continue;
      }

      // Type validation
      if (field.type === 'number') {
        const numValue = typeof value === 'string' ? parseFloat(value) : value;
        if (typeof numValue !== 'number' || isNaN(numValue)) {
          errors.push({ field: name, message: 'Must be a number' });
          continue;
        }

        if (field.validation?.min !== undefined && numValue < field.validation.min) {
          errors.push({ field: name, message: `Must be at least ${field.validation.min}` });
        }
        if (field.validation?.max !== undefined && numValue > field.validation.max) {
          errors.push({ field: name, message: `Must be at most ${field.validation.max}` });
        }
      }

      // String validation
      if (typeof value === 'string') {
        const maxLen = Math.min(
          field.validation?.maxLength ?? DEFAULT_MAX_STRING_LENGTH,
          ABSOLUTE_MAX_STRING_LENGTH
        );
        const minLen = field.validation?.minLength ?? 0;

        if (value.length > maxLen) {
          errors.push({ field: name, message: `Exceeds maximum length of ${maxLen} characters` });
        }
        if (value.length < minLen) {
          errors.push({ field: name, message: `Must be at least ${minLen} characters` });
        }

        // Pattern validation
        if (field.validation?.pattern) {
          try {
            const regex = new RegExp(field.validation.pattern);
            if (!regex.test(value)) {
              errors.push({
                field: name,
                message: field.validation.patternMessage || 'Invalid format',
              });
            }
          } catch {
            // Invalid regex - skip
          }
        }
      }

      // Email validation
      if (field.type === 'email' && typeof value === 'string') {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(value)) {
          errors.push({ field: name, message: 'Invalid email format' });
        }
      }
    }

    return errors;
  }

  /**
   * Evaluate visibility rules for a field
   */
  private evaluateVisibility(
    rules: NonNullable<FormFieldConfig['visibilityRules']>,
    data: Record<string, unknown>,
    fieldMap: Map<string, FormFieldConfig>
  ): boolean {
    if (!rules.conditions || rules.conditions.length === 0) return true;

    const results = rules.conditions.map(condition => {
      // Find the field by id to get its name
      let fieldName: string | undefined;
      for (const [name, field] of fieldMap.entries()) {
        if (field.id === condition.fieldId) {
          fieldName = name;
          break;
        }
      }
      if (!fieldName) return false;

      const actualValue = data[fieldName];
      return this.evaluateCondition(condition.operator, actualValue, condition.value);
    });

    return rules.logic === 'AND' ? results.every(r => r) : results.some(r => r);
  }

  /**
   * Evaluate a single visibility condition
   */
  private evaluateCondition(operator: string, actual: unknown, expected: unknown): boolean {
    switch (operator) {
      case 'equals':
        return actual === expected;
      case 'not_equals':
        return actual !== expected;
      case 'contains':
        return typeof actual === 'string' && typeof expected === 'string'
          ? actual.toLowerCase().includes(expected.toLowerCase())
          : false;
      case 'is_empty':
        return actual === undefined || actual === null || actual === '';
      case 'is_not_empty':
        return actual !== undefined && actual !== null && actual !== '';
      case 'greater_than':
        return typeof actual === 'number' && typeof expected === 'number'
          ? actual > expected
          : false;
      case 'less_than':
        return typeof actual === 'number' && typeof expected === 'number'
          ? actual < expected
          : false;
      default:
        return false;
    }
  }

  /**
   * Resolve field bindings to workflow inputs
   * Maps form field values to the fields each workflow step expects
   */
  private resolveFieldBindings(
    data: Record<string, unknown>,
    config: FormConfig
  ): Map<string, Record<string, unknown>> {
    // Map of workflowId -> { fieldName: value }
    const workflowInputs = new Map<string, Record<string, unknown>>();

    // Initialize for each workflow
    for (const workflow of config.workflows) {
      workflowInputs.set(workflow.workflowId, {});
    }

    // Build field map
    const fieldMap = new Map<string, FormFieldConfig>();
    for (const section of config.sections || []) {
      for (const field of section.fields || []) {
        fieldMap.set(field.name, field);
      }
    }

    // Resolve bindings
    for (const [fieldName, field] of fieldMap.entries()) {
      const value = data[fieldName];
      if (value === undefined || value === null) continue;

      for (const binding of field.bindings || []) {
        const workflowInput = workflowInputs.get(binding.workflowId);
        if (workflowInput) {
          // Use the provider field name (what the API expects)
          workflowInput[binding.providerFieldName] = value;
        }
      }
    }

    return workflowInputs;
  }

  /**
   * Aggregate decisions from multiple workflows
   * Priority: denied > review > approved
   */
  private aggregateDecisions(decisions: string[]): string {
    if (decisions.includes('denied')) return 'denied';
    if (decisions.includes('review')) return 'review';
    if (decisions.includes('approved')) return 'approved';
    return 'review';
  }

  /**
   * Get decision message
   */
  private getDecisionMessage(decision: string, customSuccessMessage?: string): string {
    switch (decision) {
      case 'approved':
        return customSuccessMessage || 'Your application has been approved.';
      case 'denied':
        return 'Your application has been denied.';
      case 'review':
        return 'Your application requires additional review.';
      default:
        return 'Your application has been processed.';
    }
  }
}
