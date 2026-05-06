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
  InternalServerErrorException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import axios from 'axios';

/**
 * Input field definition for form rendering and validation
 * Validation rules are schema-driven, not hardcoded per provider
 */
interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
  // Schema-driven validation rules
  validation?: {
    pattern?: string;       // Regex pattern for validation
    patternMessage?: string; // Custom error message for pattern failure
    minLength?: number;
    maxLength?: number;
    min?: number;           // For number fields
    max?: number;           // For number fields
  };
}

/**
 * Form schema returned by GET /apply/:slug/schema
 */
interface FormSchema {
  workflowId: string;
  workflowName: string;
  workflowDescription?: string;
  endpointSlug: string;
  steps: Array<{
    stepId: string;
    stepName: string;
    providerCode: string;
    providerName: string;
    checkType: string;
    checkTypeName: string;
    fields: InputField[];
  }>;
  /** Aggregated unique fields across all steps */
  allFields: InputField[];
}

/**
 * Request body for form submission
 */
interface ApplySubmitDto {
  data: Record<string, unknown>;
  metadata?: {
    referrer?: string;
    source?: string;
  };
}

/**
 * Response from form submission
 */
interface ApplySubmitResponse {
  success: boolean;
  submissionId: string;
  verificationId?: string;
  status: 'completed' | 'failed' | 'pending';
  decision?: 'approved' | 'denied' | 'review';
  riskScore?: number;
  message?: string;
  errorCode?: string;
  errors?: Array<{ field?: string; message: string }>;
}

/**
 * Validation error for field-level issues
 */
interface ValidationError {
  field: string;
  message: string;
}

/**
 * ApplyController - Public form endpoints for Salis Apply
 *
 * These endpoints are PUBLIC (no authentication required) and allow
 * external users to:
 * 1. Get the form schema for a workflow
 * 2. Submit form data to execute a workflow
 *
 * Rate limiting is applied to prevent abuse.
 */
@Controller('apply')
export class ApplyController {
  private readonly logger = new Logger(ApplyController.name);
  private readonly workflowServiceUrl: string;
  private readonly orchestratorUrl: string;
  private readonly providerGatewayUrl: string;

  constructor() {
    this.workflowServiceUrl = process.env.WORKFLOW_SERVICE_URL || 'http://localhost:3002';
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
    this.providerGatewayUrl = process.env.PROVIDER_GATEWAY_URL || 'http://localhost:3011';
  }

  /**
   * GET /api/v1/apply/:slug/schema
   *
   * Returns the form schema for a workflow, including all input fields
   * needed to execute the workflow.
   *
   * This is a PUBLIC endpoint - no authentication required.
   * Rate limited to 10 requests per minute per IP to prevent enumeration.
   */
  @Get(':slug/schema')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async getFormSchema(@Param('slug') slug: string): Promise<FormSchema> {
    this.logger.log({ message: 'Getting form schema', slug });

    try {
      // 1. Get workflow by slug from workflow-service
      // We need to find the tenant that owns this workflow
      // For public forms, we'll query the workflow directly by endpoint_slug
      const workflowResponse = await axios.get(
        `${this.workflowServiceUrl}/api/v1/workflows/public/by-slug/${slug}`
      );

      this.logger.debug({
        message: 'Workflow response received',
        status: workflowResponse.status,
        hasData: !!workflowResponse.data,
        dataKeys: Object.keys(workflowResponse.data || {}),
      });

      // The workflow service wraps response in { success, data, meta }
      const workflow = workflowResponse.data?.data || workflowResponse.data;
      this.logger.debug({
        message: 'Extracted workflow',
        hasWorkflow: !!workflow,
        workflowId: workflow?.id,
        workflowKeys: Object.keys(workflow || {}),
      });

      if (!workflow || !workflow.id) {
        throw new NotFoundException(`Workflow with slug "${slug}" not found`);
      }

      // 2. Get provider catalog to resolve input fields
      const catalogResponse = await axios.get(
        `${this.providerGatewayUrl}/api/v1/providers`
      );
      // Provider gateway also wraps response
      const providers = catalogResponse.data?.data || catalogResponse.data || [];

      this.logger.debug({
        message: 'Provider catalog loaded',
        providerCount: providers.length,
      });

      // 3. Build form schema from workflow steps
      const steps: FormSchema['steps'] = [];
      const allFieldsMap = new Map<string, InputField>();

      const workflowSteps = workflow.definition?.steps || [];

      for (const step of workflowSteps) {
        // Find provider in catalog
        const provider = providers.find((p: any) => p.code === step.providerCode);
        if (!provider) continue;

        // Find check type
        const checkType = provider.checkTypes?.find((ct: any) => ct.code === step.checkType);
        if (!checkType) continue;

        // Get input fields - use defined inputFields or derive from endpointConfig
        let inputFields: InputField[] = checkType.inputFields || [];
        if (inputFields.length === 0 && checkType.endpointConfig) {
          inputFields = this.deriveInputFieldsFromEndpointConfig(checkType.endpointConfig);
        }

        // Add step to schema
        steps.push({
          stepId: step.id,
          stepName: step.name || `Step ${steps.length + 1}`,
          providerCode: step.providerCode,
          providerName: provider.name,
          checkType: step.checkType,
          checkTypeName: checkType.name,
          fields: inputFields,
        });

        // Aggregate unique fields
        for (const field of inputFields) {
          if (!allFieldsMap.has(field.name)) {
            allFieldsMap.set(field.name, field);
          }
        }
      }

      return {
        workflowId: workflow.id,
        workflowName: workflow.name,
        workflowDescription: workflow.description,
        endpointSlug: slug,
        steps,
        allFields: Array.from(allFieldsMap.values()),
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 404) {
          throw new NotFoundException(`Workflow with slug "${slug}" not found`);
        }
        this.logger.error({
          message: 'Error fetching form schema',
          slug,
          error: error.message,
          status: error.response?.status,
        });
      }
      throw new InternalServerErrorException('Failed to get form schema');
    }
  }

  /**
   * POST /api/v1/apply/:slug/submit
   *
   * Submits form data and executes the workflow.
   * Returns the verification result.
   *
   * This is a PUBLIC endpoint - no authentication required.
   * Rate limited to 5 requests per minute per IP to prevent abuse.
   */
  @Post(':slug/submit')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async submitForm(
    @Param('slug') slug: string,
    @Body() dto: ApplySubmitDto,
    @Req() req: any
  ): Promise<ApplySubmitResponse> {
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
      // 1. Get workflow by slug to get tenantId and form schema
      const workflowResponse = await axios.get(
        `${this.workflowServiceUrl}/api/v1/workflows/public/by-slug/${slug}`
      );

      // The workflow service wraps response in { success, data, meta }
      const workflow = workflowResponse.data?.data || workflowResponse.data;
      if (!workflow || !workflow.id) {
        throw new NotFoundException(`Workflow with slug "${slug}" not found`);
      }

      // 2. Get form schema for validation
      const formSchema = await this.getFormSchema(slug);

      // 3. Validate form data against schema
      const validationErrors = this.validateFormData(dto.data, formSchema);
      if (validationErrors.length > 0) {
        this.logger.warn({
          message: 'Form validation failed',
          slug,
          errors: validationErrors,
        });
        return {
          success: false,
          submissionId: '',
          status: 'failed',
          message: 'Validation failed',
          errorCode: 'VALIDATION_FAILED',
          errors: validationErrors,
        };
      }

      // 2. Determine subject type from workflow steps
      const steps = workflow.definition?.steps || [];
      const subjectType = this.inferSubjectType(steps);

      // 3. Execute workflow via orchestrator (using V2 execute-by-slug for step-level rule evaluation)
      const executionPayload = {
        workflowSlug: slug,  // Use slug to trigger executeV2 which has rule evaluation
        subject: {
          type: subjectType,
          ...dto.data,
        },
        metadata: {
          source: 'salis_apply',
          referrer: dto.metadata?.referrer || req.headers?.referer,
          userAgent: req.headers?.['user-agent'],
          ipAddress: req.ip || req.connection?.remoteAddress,
          ...(dto.metadata || {}),
        },
      };

      const executionResponse = await axios.post(
        `${this.orchestratorUrl}/api/v1/orchestrator/execute-by-slug`,
        executionPayload,
        {
          headers: {
            'x-tenant-id': workflow.tenantId,
          },
          timeout: 120000, // 2 minute timeout for workflow execution
        }
      );

      // Response is wrapped in { success, data, meta } format
      const responseData = executionResponse.data?.data || executionResponse.data;
      const verification = responseData?.verification || {};
      const decisionResult = responseData?.decision || {};

      this.logger.log({
        message: 'Form submission executed',
        slug,
        verificationId: verification.id,
        decision: decisionResult.decision || verification.finalDecision,
      });

      return {
        success: true,
        submissionId: verification.id,
        verificationId: verification.id,
        status: verification.status || 'completed',
        decision: decisionResult.decision || verification.finalDecision,
        riskScore: decisionResult.riskScore || verification.riskScore,
        message: this.getDecisionMessage(decisionResult.decision || verification.finalDecision),
      };
    } catch (error) {
      // Handle 404 specially - this is a user-facing error
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        throw new NotFoundException(`Workflow with slug "${slug}" not found`);
      }

      // Sanitize and log all other errors
      const sanitizedError = this.sanitizeError(error, slug);
      return sanitizedError;
    }
  }

  /**
   * Sanitize error responses to prevent information leakage
   * Never expose upstream service error details to clients
   */
  private sanitizeError(error: unknown, slug: string): ApplySubmitResponse {
    // Log full error details server-side for debugging
    if (axios.isAxiosError(error)) {
      this.logger.error({
        message: 'Form submission failed',
        slug,
        errorType: 'AxiosError',
        status: error.response?.status,
        errorCode: error.code,
        // DO NOT log error.response.data as it may contain PII
      });
    } else {
      this.logger.error({
        message: 'Form submission failed',
        slug,
        errorType: error instanceof Error ? error.name : 'Unknown',
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      });
    }

    // Return generic error message to client - never expose upstream details
    return {
      success: false,
      submissionId: '',
      status: 'failed',
      message: 'Verification processing failed. Please try again later.',
      errorCode: 'VERIFICATION_FAILED',
      errors: [],
    };
  }

  /**
   * Derive input fields from endpoint configuration
   * when inputFields are not explicitly defined
   */
  private deriveInputFieldsFromEndpointConfig(endpointConfig: any): InputField[] {
    const fields: InputField[] = [];
    const addedNames = new Set<string>();

    // Extract from path parameters: /v1/cr/{crNumber} -> crNumber
    if (endpointConfig.path) {
      const pathMatches = endpointConfig.path.match(/\{(\w+)\}/g) || [];
      for (const param of pathMatches) {
        const name = param.replace(/[{}]/g, '');
        if (!addedNames.has(name) && !this.isAuthParam(name)) {
          addedNames.add(name);
          fields.push(this.createInputField(name));
        }
      }
    }

    // Extract from query template: {"phone": "{{phone}}"} -> phone
    if (endpointConfig.queryTemplate) {
      for (const [, value] of Object.entries(endpointConfig.queryTemplate)) {
        const match = String(value).match(/\{\{(\w+)\}\}/);
        if (match && !addedNames.has(match[1]) && !this.isAuthParam(match[1])) {
          addedNames.add(match[1]);
          fields.push(this.createInputField(match[1]));
        }
      }
    }

    // Extract from body template
    if (endpointConfig.bodyTemplate) {
      this.extractFieldsFromBody(endpointConfig.bodyTemplate, fields, addedNames);
    }

    return fields;
  }

  private extractFieldsFromBody(
    body: Record<string, unknown>,
    fields: InputField[],
    addedNames: Set<string>
  ): void {
    for (const [, value] of Object.entries(body)) {
      if (typeof value === 'string') {
        const match = value.match(/\{\{(\w+)\}\}/);
        if (match && !addedNames.has(match[1]) && !this.isAuthParam(match[1])) {
          addedNames.add(match[1]);
          fields.push(this.createInputField(match[1]));
        }
      } else if (typeof value === 'object' && value !== null) {
        this.extractFieldsFromBody(value as Record<string, unknown>, fields, addedNames);
      }
    }
  }

  private isAuthParam(name: string): boolean {
    const lower = name.toLowerCase();
    return ['api_key', 'apikey', 'key', 'token', 'secret', 'password', 'auth', 'authorization'].includes(lower);
  }

  private createInputField(name: string): InputField {
    return {
      name,
      label: this.formatFieldLabel(name),
      type: this.inferFieldType(name),
      required: true,
      placeholder: this.generatePlaceholder(name),
      helpText: this.generateHelpText(name),
    };
  }

  private formatFieldLabel(name: string): string {
    return name
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/([a-z])([0-9])/g, '$1 $2')
      .replace(/^./, s => s.toUpperCase())
      .replace(/\bCr\b/gi, 'CR')
      .replace(/\bId\b/gi, 'ID')
      .replace(/\bSsn\b/gi, 'SSN')
      .trim();
  }

  private inferFieldType(name: string): 'text' | 'number' | 'date' {
    const lower = name.toLowerCase();
    if (lower.includes('date') || lower.includes('dob') || lower.includes('birth')) {
      return 'date';
    }
    if (lower.includes('amount') || lower.includes('score') || lower.includes('count') || lower.includes('age')) {
      return 'number';
    }
    return 'text';
  }

  private generatePlaceholder(name: string): string {
    const lower = name.toLowerCase();
    if (lower.includes('phone') || lower.includes('mobile')) return '+966508665562';
    if (lower.includes('cr') || lower.includes('commercial')) return '7013995753';
    if (lower.includes('email')) return 'user@example.com';
    if (lower.includes('national') || lower.includes('iqama')) return '1234567890';
    if (lower.includes('date') || lower.includes('dob')) return '1990-01-15';
    return '';
  }

  private generateHelpText(name: string): string {
    const lower = name.toLowerCase();
    if (lower.includes('phone')) return 'International format with country code (e.g., +966...)';
    if (lower.includes('cr') || lower.includes('commercial')) return '10-digit Saudi Commercial Registration number';
    if (lower.includes('email')) return 'Valid email address';
    if (lower.includes('national') || lower.includes('iqama')) return '10-digit Saudi National ID or Iqama number';
    return '';
  }

  private getDecisionMessage(decision?: string): string {
    switch (decision) {
      case 'approved':
        return 'Your application has been approved.';
      case 'denied':
        return 'Your application has been denied.';
      case 'review':
        return 'Your application requires additional review.';
      default:
        return 'Your application has been processed.';
    }
  }

  /**
   * Infer subject type from workflow steps
   * If any step is a business verification, the subject is a business
   */
  private inferSubjectType(steps: any[]): 'individual' | 'business' {
    const businessCheckTypes = [
      'business_verification',
      'business_lookup',
      'kyb',
      'company_search',
      'cr_lookup',
      'wathiq',
    ];

    const businessProviders = [
      'wathiq',
      'wathiq_new',
      'experian_business',
    ];

    for (const step of steps) {
      const checkType = step.checkType?.toLowerCase() || '';
      const providerCode = step.providerCode?.toLowerCase() || '';

      if (businessCheckTypes.some(t => checkType.includes(t)) ||
          businessProviders.some(p => providerCode.includes(p))) {
        return 'business';
      }
    }

    return 'individual';
  }

  /**
   * Validate form data against the form schema
   * Validation is SCHEMA-DRIVEN - each field defines its own validation rules
   * No hardcoded provider-specific validation
   */
  private validateFormData(
    data: Record<string, unknown>,
    formSchema: FormSchema
  ): ValidationError[] {
    const errors: ValidationError[] = [];

    // Security defaults - prevent DoS via large payloads
    const DEFAULT_MAX_STRING_LENGTH = 1000;
    const ABSOLUTE_MAX_STRING_LENGTH = 10000;

    // Build set of known field names
    const knownFields = new Set(formSchema.allFields.map(f => f.name));

    // Check for unknown fields (potential injection attempt)
    for (const key of Object.keys(data)) {
      if (!knownFields.has(key)) {
        errors.push({ field: key, message: 'Unknown field' });
      }
    }

    // Validate each field in the schema
    for (const field of formSchema.allFields) {
      const value = data[field.name];

      // Required check
      if (field.required && (value === undefined || value === null || value === '')) {
        errors.push({ field: field.name, message: 'Required field' });
        continue;
      }

      // Skip validation if field is empty and not required
      if (value === undefined || value === null || value === '') continue;

      // Prevent nested objects (potential injection)
      if (typeof value === 'object' && value !== null) {
        errors.push({ field: field.name, message: 'Nested objects not allowed' });
        continue;
      }

      // Type validation
      if (field.type === 'number') {
        const numValue = typeof value === 'string' ? parseFloat(value) : value;
        if (typeof numValue !== 'number' || isNaN(numValue)) {
          errors.push({ field: field.name, message: 'Must be a number' });
          continue;
        }

        // Schema-driven min/max for numbers
        if (field.validation?.min !== undefined && numValue < field.validation.min) {
          errors.push({ field: field.name, message: `Must be at least ${field.validation.min}` });
        }
        if (field.validation?.max !== undefined && numValue > field.validation.max) {
          errors.push({ field: field.name, message: `Must be at most ${field.validation.max}` });
        }
      }

      // String validation
      if (typeof value === 'string') {
        // Schema-driven length validation (with security defaults)
        const maxLen = Math.min(
          field.validation?.maxLength ?? DEFAULT_MAX_STRING_LENGTH,
          ABSOLUTE_MAX_STRING_LENGTH
        );
        const minLen = field.validation?.minLength ?? 0;

        if (value.length > maxLen) {
          errors.push({ field: field.name, message: `Exceeds maximum length of ${maxLen} characters` });
        }
        if (value.length < minLen) {
          errors.push({ field: field.name, message: `Must be at least ${minLen} characters` });
        }

        // Schema-driven pattern validation
        if (field.validation?.pattern) {
          try {
            const regex = new RegExp(field.validation.pattern);
            if (!regex.test(value)) {
              errors.push({
                field: field.name,
                message: field.validation.patternMessage || 'Invalid format'
              });
            }
          } catch (e) {
            // Invalid regex in schema - log but don't fail validation
            this.logger.warn({
              message: 'Invalid validation pattern in field schema',
              field: field.name,
              pattern: field.validation.pattern,
            });
          }
        }
      }
    }

    return errors;
  }
}
