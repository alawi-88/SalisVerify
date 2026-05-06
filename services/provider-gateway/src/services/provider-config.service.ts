import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '@salis/database';
import { ProviderApiConfig, EndpointConfig, FieldMapping, ConfigurableAdapter } from '../adapters/configurable.adapter';
import { v4 as uuidv4 } from 'uuid';

export interface ExtractedEndpointInput {
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description?: string;
  requestParams?: Array<{
    name: string;
    type: 'string' | 'number' | 'boolean';
    required: boolean;
    description?: string;
  }>;
  requestBody?: Record<string, unknown>;
  responseFields?: Array<{
    path: string;
    type: 'string' | 'number' | 'boolean' | 'object' | 'array';
    description?: string;
  }>;
  suggestedCheckType?: string;
}

export interface CreateProviderRequest {
  code: string;
  name: string;
  category: 'credit' | 'identity' | 'aml' | 'fraud' | 'custom';
  description?: string;
  logoUrl?: string;
  documentationUrl?: string;
  credentialSchema?: Record<string, unknown>;
  apiConfig?: Partial<ProviderApiConfig>;
  // Extracted endpoints that should become check types
  extractedEndpoints?: ExtractedEndpointInput[];
  // Optional: extracted auth config from OpenAPI parsing
  extractedAuth?: {
    authType?: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
    authLocation?: 'header' | 'query' | 'body';
    authKeyName?: string;
  };
}

export interface UpdateProviderRequest {
  name?: string;
  description?: string;
  logoUrl?: string;
  documentationUrl?: string;
  credentialSchema?: Record<string, unknown>;
  apiConfig?: Partial<ProviderApiConfig>;
  isActive?: boolean;
}

export interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface CreateCheckTypeRequest {
  code: string;
  name: string;
  description?: string;
  ruleFields?: FieldMapping[];
  inputFields?: InputField[];
  endpointConfig?: EndpointConfig;
  sampleResponse?: Record<string, unknown>;
}

export interface UpdateCheckTypeRequest {
  name?: string;
  description?: string;
  inputFields?: InputField[];
  ruleFields?: FieldMapping[];
  endpointConfig?: EndpointConfig;
  sampleResponse?: Record<string, unknown>;
  isActive?: boolean;
}

@Injectable()
export class ProviderConfigService {
  private readonly logger = new Logger(ProviderConfigService.name);

  /**
   * Create a new provider in the catalog
   */
  async createProvider(request: CreateProviderRequest): Promise<{ id: string; code: string; checkTypesCreated: number }> {
    // Validate provider code format
    if (!/^[a-z][a-z0-9_]*$/.test(request.code)) {
      throw new BadRequestException('Provider code must be lowercase alphanumeric with underscores, starting with a letter');
    }

    // Check for duplicate code
    const existing = await prisma.$queryRaw<any[]>`
      SELECT id FROM public.provider_catalog WHERE code = ${request.code}
    `;
    if (existing.length > 0) {
      throw new BadRequestException(`Provider with code '${request.code}' already exists`);
    }

    const id = uuidv4();

    // Build complete api_config from extracted endpoints if provided
    let finalApiConfig = request.apiConfig;
    if (request.extractedEndpoints && request.extractedEndpoints.length > 0) {
      finalApiConfig = this.buildCompleteApiConfig(request);
      this.logger.log(`Built complete api_config with ${Object.keys(finalApiConfig?.checkTypes || {}).length} check types`);
    }

    await prisma.$executeRaw`
      INSERT INTO public.provider_catalog (
        id, code, name, category, description, logo_url, documentation_url,
        credential_schema, api_config, is_active, created_at, updated_at
      ) VALUES (
        ${id},
        ${request.code},
        ${request.name},
        ${request.category},
        ${request.description || null},
        ${request.logoUrl || null},
        ${request.documentationUrl || null},
        ${JSON.stringify(request.credentialSchema || {})}::jsonb,
        ${finalApiConfig ? JSON.stringify(finalApiConfig) : null}::jsonb,
        true,
        NOW(),
        NOW()
      )
    `;

    this.logger.log(`Created provider: ${request.code}`);

    // Auto-create check types from extracted endpoints
    let checkTypesCreated = 0;
    if (request.extractedEndpoints && request.extractedEndpoints.length > 0) {
      for (const endpoint of request.extractedEndpoints) {
        try {
          // Generate a check type code from the endpoint name or suggested check type
          const checkTypeCode = (endpoint.suggestedCheckType || endpoint.name)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');

          // Convert response fields to rule fields format
          const ruleFields = (endpoint.responseFields || []).map(field => ({
            path: `step.data.${field.path}`,
            label: this.pathToLabel(field.path),
            type: field.type,
          }));

          // Build queryTemplate from requestParams (for GET requests with query parameters)
          const queryTemplate: Record<string, string> = {};
          if (endpoint.requestParams && endpoint.requestParams.length > 0) {
            for (const param of endpoint.requestParams) {
              // Skip auth-related params (they're handled separately)
              const paramLower = param.name.toLowerCase();
              if (!['key', 'api_key', 'apikey', 'token', 'secret', 'auth'].includes(paramLower)) {
                queryTemplate[param.name] = `{{${param.name}}}`;
              }
            }
          }

          // Create endpoint config
          const endpointConfig: EndpointConfig = {
            method: endpoint.method === 'DELETE' ? 'GET' : endpoint.method,
            path: endpoint.path,
            ...(Object.keys(queryTemplate).length > 0 && { queryTemplate }),
            bodyTemplate: endpoint.requestBody,
            fieldMappings: (endpoint.responseFields || []).map(f => ({
              source: f.path,
              target: `step.data.${f.path}`,
            })),
          };

          const checkTypeId = uuidv4();
          await prisma.$executeRaw`
            INSERT INTO public.provider_check_types (
              id, provider_id, code, name, description, input_fields, rule_fields,
              endpoint_config, is_active, created_at, updated_at
            ) VALUES (
              ${checkTypeId}::uuid,
              ${id}::uuid,
              ${checkTypeCode},
              ${endpoint.name},
              ${endpoint.description || null},
              ${JSON.stringify(this.extractInputFieldsFromEndpoint(endpoint))}::jsonb,
              ${JSON.stringify(ruleFields)}::jsonb,
              ${JSON.stringify(endpointConfig)}::jsonb,
              true,
              NOW(),
              NOW()
            )
          `;
          checkTypesCreated++;
          this.logger.log(`Created check type: ${request.code}/${checkTypeCode}`);
        } catch (err) {
          this.logger.warn(`Failed to create check type from endpoint ${endpoint.name}: ${(err as Error).message}`);
        }
      }
    }

    return { id, code: request.code, checkTypesCreated };
  }

  /**
   * Build a complete ProviderApiConfig from extracted endpoints
   * This ensures the adapter can work with the provider
   */
  private buildCompleteApiConfig(request: CreateProviderRequest): ProviderApiConfig {
    const checkTypes: Record<string, EndpointConfig> = {};

    for (const endpoint of request.extractedEndpoints || []) {
      // Generate check type code from endpoint name or suggested check type
      const checkTypeCode = (endpoint.suggestedCheckType || endpoint.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

      // Skip if empty code
      if (!checkTypeCode) continue;

      // Build field mappings from response fields
      const fieldMappings: FieldMapping[] = (endpoint.responseFields || []).map(field => ({
        source: field.path,
        target: field.path,
      }));

      // Build queryTemplate from requestParams (for GET requests with query parameters)
      const queryTemplate: Record<string, string> = {};
      if (endpoint.requestParams && endpoint.requestParams.length > 0) {
        for (const param of endpoint.requestParams) {
          // Skip auth-related params (they're handled separately)
          const paramLower = param.name.toLowerCase();
          if (!['key', 'api_key', 'apikey', 'token', 'secret', 'auth'].includes(paramLower)) {
            queryTemplate[param.name] = `{{${param.name}}}`;
          }
        }
      }

      // Build the endpoint config
      checkTypes[checkTypeCode] = {
        method: endpoint.method === 'DELETE' ? 'GET' : endpoint.method,
        path: endpoint.path,
        ...(Object.keys(queryTemplate).length > 0 && { queryTemplate }),
        bodyTemplate: endpoint.requestBody,
        fieldMappings,
      };
    }

    // Get auth settings from request
    const authType = request.extractedAuth?.authType || request.apiConfig?.auth?.type || 'api_key';
    const authLocation = request.extractedAuth?.authLocation || request.apiConfig?.auth?.location || 'header';
    const authKeyName = request.extractedAuth?.authKeyName || request.apiConfig?.auth?.keyName ||
      (authType === 'bearer' ? 'Authorization' : 'X-API-Key');

    // Build value template based on auth type
    let valueTemplate: string | undefined;
    if (authType === 'bearer') {
      valueTemplate = 'Bearer {{api_key}}';
    } else if (authType === 'basic') {
      valueTemplate = 'Basic {{credentials}}';
    }

    return {
      providerCode: request.code,
      providerName: request.name,
      baseUrl: request.apiConfig?.baseUrl || '',
      auth: {
        type: authType,
        location: authLocation,
        keyName: authKeyName,
        valueTemplate,
      },
      timeout: 30000,
      retry: {
        maxAttempts: 3,
        delayMs: 1000,
        backoffMultiplier: 2,
      },
      checkTypes,
    };
  }

  /**
   * Convert a path like "entityType.formName" to a label like "Entity Type Form Name"
   * Includes parent context for nested paths to provide clarity
   * Handles array paths intelligently (e.g., "parties[].name" -> "Party Name")
   */
  private pathToLabel(path: string): string {
    const parts = path.split('.');

    // Process parts to handle array notation and extract meaningful context
    const processedParts: string[] = [];

    for (let i = 0; i < parts.length; i++) {
      let part = parts[i];
      const isArray = part.includes('[]');

      // Remove array notation
      part = part.replace(/\[\]$/, '');

      // Skip generic "items" at the start if followed by more specific fields
      if (part.toLowerCase() === 'items' && i === 0 && parts.length > 1) {
        continue;
      }

      // For array items, use singular form as context (e.g., "parties" -> "Party")
      if (isArray && i < parts.length - 1) {
        part = this.toSingular(part);
      }

      // Skip duplicate context (e.g., if parent is "status" and child is "statusId", just use "Status ID")
      if (processedParts.length > 0) {
        const prevPart = processedParts[processedParts.length - 1].toLowerCase();
        if (part.toLowerCase().startsWith(prevPart)) {
          part = part.slice(prevPart.length);
        }
      }

      if (part) {
        processedParts.push(part);
      }
    }

    // For very deep paths (3+), only include the last 2 parts to avoid overly long labels
    const relevantParts = processedParts.length > 2 ? processedParts.slice(-2) : processedParts;

    // Convert each part from camelCase to Title Case and join
    return relevantParts
      .map(part => {
        // Convert camelCase/snake_case to Title Case
        return part
          .replace(/([A-Z])/g, ' $1')
          .replace(/[_-]/g, ' ')
          .trim()
          .split(' ')
          .filter(word => word.length > 0)
          .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
          .join(' ');
      })
      .filter(part => part.length > 0)
      .join(' ');
  }

  /**
   * Extract input fields from endpoint path and request body
   * Analyzes path parameters like /v1/cr/{crNumber} and body template
   */
  private extractInputFieldsFromEndpoint(endpoint: ExtractedEndpointInput): InputField[] {
    const inputFields: InputField[] = [];

    // Extract path parameters: /v1/cr/{crNumber} → crNumber
    const pathParams = endpoint.path.match(/\{(\w+)\}/g);
    if (pathParams) {
      for (const param of pathParams) {
        const name = param.replace(/[{}]/g, '');
        inputFields.push({
          name,
          label: this.pathToLabel(name),
          type: 'text',
          required: true,
          placeholder: this.generatePlaceholder(name),
        });
      }
    }

    // Extract from request body template if POST/PUT/PATCH
    if (endpoint.requestBody && typeof endpoint.requestBody === 'object') {
      this.extractInputFieldsFromBody(endpoint.requestBody, inputFields, '');
    }

    return inputFields;
  }

  /**
   * Recursively extract input fields from request body structure
   */
  private extractInputFieldsFromBody(
    body: Record<string, unknown>,
    inputFields: InputField[],
    prefix: string
  ): void {
    for (const [key, value] of Object.entries(body)) {
      const fieldName = prefix ? `${prefix}.${key}` : key;

      // Skip template placeholders like {{value}}
      if (typeof value === 'string' && value.startsWith('{{') && value.endsWith('}}')) {
        const templateVar = value.slice(2, -2);
        inputFields.push({
          name: templateVar,
          label: this.pathToLabel(templateVar),
          type: 'text',
          required: true,
        });
      } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        this.extractInputFieldsFromBody(value as Record<string, unknown>, inputFields, fieldName);
      }
    }
  }

  /**
   * Generate placeholder text based on field name
   */
  private generatePlaceholder(name: string): string {
    const lowerName = name.toLowerCase();
    if (lowerName.includes('phone')) return '+966508665562';
    if (lowerName.includes('email')) return 'example@domain.com';
    if (lowerName.includes('cr') || lowerName.includes('commercial')) return '7013995753';
    if (lowerName.includes('id') || lowerName.includes('number')) return '1234567890';
    if (lowerName.includes('date')) return '2024-01-15';
    return '';
  }

  /**
   * Convert a plural word to singular (simple heuristic)
   */
  private toSingular(word: string): string {
    if (!word) return word;
    // Simple English plural rules
    if (word.endsWith('ies')) {
      return word.slice(0, -3) + 'y'; // activities -> activity
    }
    if (word.endsWith('es') && !word.endsWith('ses') && word.length > 3) {
      return word.slice(0, -2); // statuses -> status
    }
    if (word.endsWith('s') && !word.endsWith('ss') && word.length > 2) {
      return word.slice(0, -1); // items -> item
    }
    return word;
  }

  /**
   * Update an existing provider
   */
  async updateProvider(code: string, request: UpdateProviderRequest): Promise<void> {
    const existing = await prisma.$queryRaw<any[]>`
      SELECT id FROM public.provider_catalog WHERE code = ${code}
    `;
    if (existing.length === 0) {
      throw new NotFoundException(`Provider '${code}' not found`);
    }

    const updates: string[] = ['updated_at = NOW()'];
    const values: any[] = [];

    if (request.name !== undefined) {
      values.push(request.name);
      updates.push(`name = $${values.length}`);
    }
    if (request.description !== undefined) {
      values.push(request.description);
      updates.push(`description = $${values.length}`);
    }
    if (request.logoUrl !== undefined) {
      values.push(request.logoUrl);
      updates.push(`logo_url = $${values.length}`);
    }
    if (request.documentationUrl !== undefined) {
      values.push(request.documentationUrl);
      updates.push(`documentation_url = $${values.length}`);
    }
    if (request.credentialSchema !== undefined) {
      values.push(JSON.stringify(request.credentialSchema));
      updates.push(`credential_schema = $${values.length}::jsonb`);
    }
    if (request.apiConfig !== undefined) {
      values.push(JSON.stringify(request.apiConfig));
      updates.push(`api_config = $${values.length}::jsonb`);
    }
    if (request.isActive !== undefined) {
      values.push(request.isActive);
      updates.push(`is_active = $${values.length}`);
    }

    // Use Prisma's executeRaw with template literal for simple update
    if (request.apiConfig !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_catalog
        SET api_config = ${JSON.stringify(request.apiConfig)}::jsonb, updated_at = NOW()
        WHERE code = ${code}
      `;
    }
    if (request.name !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_catalog
        SET name = ${request.name}, updated_at = NOW()
        WHERE code = ${code}
      `;
    }
    if (request.description !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_catalog
        SET description = ${request.description}, updated_at = NOW()
        WHERE code = ${code}
      `;
    }
    if (request.isActive !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_catalog
        SET is_active = ${request.isActive}, updated_at = NOW()
        WHERE code = ${code}
      `;
    }
    if (request.credentialSchema !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_catalog
        SET credential_schema = ${JSON.stringify(request.credentialSchema)}::jsonb, updated_at = NOW()
        WHERE code = ${code}
      `;
    }

    this.logger.log(`Updated provider: ${code}`);
  }

  /**
   * Convert field name to human-readable label
   * api_key -> Api Key, username -> Username
   */
  private fieldNameToLabel(fieldName: string): string {
    return fieldName
      .replace(/[_-]/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Derive credentialSchema from API auth configuration
   * Extracts placeholders from valueTemplate like {{api_key}}, {{username}}
   */
  private deriveCredentialSchemaFromAuth(auth: {
    type?: string;
    valueTemplate?: string;
  }): Record<string, unknown> {
    if (!auth?.valueTemplate) {
      return {};
    }

    const schema: {
      required: string[];
      properties: Record<string, { type: string; label: string; secret: boolean }>;
    } = {
      required: [],
      properties: {},
    };

    // Extract placeholders from valueTemplate like {{api_key}}, {{username}}
    const placeholders = auth.valueTemplate.match(/\{\{(\w+)\}\}/g) || [];
    const fieldNames = placeholders.map(p => p.replace(/\{\{|\}\}/g, ''));

    // Remove duplicates
    const uniqueFieldNames = [...new Set(fieldNames)];

    // Add each placeholder as a required credential field
    for (const fieldName of uniqueFieldNames) {
      schema.required.push(fieldName);
      schema.properties[fieldName] = {
        type: 'password',
        label: this.fieldNameToLabel(fieldName),
        secret: true,
      };
    }

    // Special handling for basic auth type
    if (auth.type === 'basic' && uniqueFieldNames.length === 0) {
      schema.required = ['username', 'password'];
      schema.properties = {
        username: { type: 'text', label: 'Username', secret: false },
        password: { type: 'password', label: 'Password', secret: true },
      };
    }

    return schema;
  }

  /**
   * Update provider API configuration
   * Also auto-syncs credentialSchema from auth.valueTemplate
   */
  async updateApiConfig(code: string, apiConfig: Partial<ProviderApiConfig>): Promise<void> {
    const existing = await prisma.$queryRaw<any[]>`
      SELECT id, api_config, credential_schema FROM public.provider_catalog WHERE code = ${code}
    `;
    if (existing.length === 0) {
      throw new NotFoundException(`Provider '${code}' not found`);
    }

    // Merge with existing config
    const currentConfig = existing[0].api_config || {};
    const mergedConfig = { ...currentConfig, ...apiConfig };

    // Auto-derive credentialSchema from auth config
    const authConfig = mergedConfig.auth || apiConfig.auth;
    let derivedSchema = existing[0].credential_schema || {};

    if (authConfig?.valueTemplate) {
      derivedSchema = this.deriveCredentialSchemaFromAuth(authConfig);
      this.logger.log(`Auto-derived credentialSchema for provider ${code}: ${JSON.stringify(derivedSchema)}`);
    }

    // Update both api_config and credential_schema in a single query
    await prisma.$executeRaw`
      UPDATE public.provider_catalog
      SET
        api_config = ${JSON.stringify(mergedConfig)}::jsonb,
        credential_schema = ${JSON.stringify(derivedSchema)}::jsonb,
        updated_at = NOW()
      WHERE code = ${code}
    `;

    this.logger.log(`Updated API config for provider: ${code}`);
  }

  /**
   * Create a new check type for a provider
   */
  async createCheckType(providerCode: string, request: CreateCheckTypeRequest): Promise<{ id: string; code: string }> {
    // Validate check type code format
    if (!/^[a-z][a-z0-9_]*$/.test(request.code)) {
      throw new BadRequestException('Check type code must be lowercase alphanumeric with underscores');
    }

    // Get provider ID
    const providers = await prisma.$queryRaw<any[]>`
      SELECT id FROM public.provider_catalog WHERE code = ${providerCode}
    `;
    if (providers.length === 0) {
      throw new NotFoundException(`Provider '${providerCode}' not found`);
    }
    // Convert to string to prevent Prisma from inferring UUID type
    const providerId = String(providers[0].id);

    // Check for duplicate
    const existing = await prisma.$queryRaw<any[]>`
      SELECT id FROM public.provider_check_types
      WHERE provider_id = ${providerId} AND code = ${request.code}
    `;
    if (existing.length > 0) {
      throw new BadRequestException(`Check type '${request.code}' already exists for provider '${providerCode}'`);
    }

    const id = uuidv4();

    await prisma.$executeRaw`
      INSERT INTO public.provider_check_types (
        id, provider_id, code, name, description, rule_fields,
        input_fields, endpoint_config, sample_response, is_active, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${providerId}::uuid,
        ${request.code},
        ${request.name},
        ${request.description || null},
        ${JSON.stringify(request.ruleFields || [])}::jsonb,
        ${JSON.stringify(request.inputFields || [])}::jsonb,
        ${request.endpointConfig ? JSON.stringify(request.endpointConfig) : '{}'}::jsonb,
        ${request.sampleResponse ? JSON.stringify(request.sampleResponse) : '{}'}::jsonb,
        true,
        NOW(),
        NOW()
      )
    `;

    this.logger.log(`Created check type: ${providerCode}/${request.code}`);
    return { id, code: request.code };
  }

  /**
   * Update a check type
   */
  async updateCheckType(providerCode: string, checkTypeCode: string, request: UpdateCheckTypeRequest): Promise<void> {
    // Verify check type exists
    const checkTypes = await prisma.$queryRaw<any[]>`
      SELECT ct.id
      FROM public.provider_check_types ct
      JOIN public.provider_catalog p ON ct.provider_id = p.id
      WHERE p.code = ${providerCode} AND ct.code = ${checkTypeCode}
    `;
    if (checkTypes.length === 0) {
      throw new NotFoundException(`Check type '${checkTypeCode}' not found for provider '${providerCode}'`);
    }
    const checkTypeId = String(checkTypes[0].id);

    if (request.name !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET name = ${request.name}, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }
    if (request.description !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET description = ${request.description}, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }
    if (request.inputFields !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET input_fields = ${JSON.stringify(request.inputFields)}::jsonb, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }
    if (request.ruleFields !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET rule_fields = ${JSON.stringify(request.ruleFields)}::jsonb, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }
    if (request.endpointConfig !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET endpoint_config = ${JSON.stringify(request.endpointConfig)}::jsonb, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }
    if (request.sampleResponse !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET sample_response = ${JSON.stringify(request.sampleResponse)}::jsonb, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }
    if (request.isActive !== undefined) {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET is_active = ${request.isActive}, updated_at = NOW()
        WHERE id = ${checkTypeId}::uuid`;
    }

    this.logger.log(`Updated check type: ${providerCode}/${checkTypeCode}`);
  }

  /**
   * Delete a provider (soft delete by default, hard delete with option)
   */
  async deleteProvider(code: string, hardDelete: boolean = false): Promise<void> {
    // Get provider ID first
    const providers = await prisma.$queryRaw<any[]>`
      SELECT id FROM public.provider_catalog WHERE code = ${code}
    `;

    if (providers.length === 0) {
      throw new NotFoundException(`Provider '${code}' not found`);
    }

    const providerId = providers[0].id;

    if (hardDelete) {
      // Hard delete - remove from database completely
      // First delete all associated check types
      await prisma.$executeRaw`
        DELETE FROM public.provider_check_types
        WHERE provider_id = ${providerId}`;

      // Then delete the provider
      await prisma.$executeRaw`
        DELETE FROM public.provider_catalog
        WHERE id = ${providerId}`;

      this.logger.log(`Hard deleted provider: ${code} and all associated check types`);
    } else {
      // Soft delete - just deactivate
      await prisma.$executeRaw`
        UPDATE public.provider_catalog
        SET is_active = false, updated_at = NOW()
        WHERE code = ${code}
      `;

      // Also deactivate all check types
      await prisma.$executeRaw`
        UPDATE public.provider_check_types
        SET is_active = false, updated_at = NOW()
        WHERE provider_id = ${providerId}`;

      this.logger.log(`Soft deleted (deactivated) provider: ${code}`);
    }
  }

  /**
   * Delete a check type (soft delete by default, hard delete with option)
   */
  async deleteCheckType(providerCode: string, checkTypeCode: string, hardDelete: boolean = false): Promise<void> {
    if (hardDelete) {
      await prisma.$executeRaw`
        DELETE FROM public.provider_check_types ct
        USING public.provider_catalog p
        WHERE ct.provider_id = p.id AND p.code = ${providerCode} AND ct.code = ${checkTypeCode}
      `;
      this.logger.log(`Hard deleted check type: ${providerCode}/${checkTypeCode}`);
    } else {
      await prisma.$executeRaw`
        UPDATE public.provider_check_types ct
        SET is_active = false, updated_at = NOW()
        FROM public.provider_catalog p
        WHERE ct.provider_id = p.id AND p.code = ${providerCode} AND ct.code = ${checkTypeCode}
      `;
      this.logger.log(`Soft deleted (deactivated) check type: ${providerCode}/${checkTypeCode}`);
    }
  }

  /**
   * Get full provider configuration including API config (for admin use)
   */
  async getFullProviderConfig(code: string): Promise<any> {
    const providers = await prisma.$queryRaw<any[]>`
      SELECT
        p.id,
        p.code,
        p.name,
        p.category,
        p.description,
        p.logo_url as "logoUrl",
        p.documentation_url as "documentationUrl",
        p.is_active as "isActive",
        p.credential_schema as "credentialSchema",
        p.api_config as "apiConfig",
        p.created_at as "createdAt",
        p.updated_at as "updatedAt",
        COALESCE(
          json_agg(
            json_build_object(
              'id', ct.id,
              'code', ct.code,
              'name', ct.name,
              'description', ct.description,
              'inputFields', ct.input_fields,
              'ruleFields', ct.rule_fields,
              'endpointConfig', ct.endpoint_config,
              'sampleResponse', ct.sample_response,
              'isActive', ct.is_active
            )
          ) FILTER (WHERE ct.id IS NOT NULL),
          '[]'
        ) as "checkTypes"
      FROM public.provider_catalog p
      LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id
      WHERE p.code = ${code}
      GROUP BY p.id
    `;

    if (providers.length === 0) {
      throw new NotFoundException(`Provider '${code}' not found`);
    }

    return providers[0];
  }

  /**
   * Validate a provider configuration
   */
  validateApiConfig(config: Partial<ProviderApiConfig>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (config.baseUrl && !config.baseUrl.startsWith('http')) {
      errors.push('baseUrl must start with http:// or https://');
    }

    if (config.auth) {
      if (!['api_key', 'bearer', 'basic', 'oauth2', 'custom'].includes(config.auth.type)) {
        errors.push('Invalid auth type');
      }
      if (!['header', 'query', 'body'].includes(config.auth.location)) {
        errors.push('Invalid auth location');
      }
    }

    if (config.checkTypes) {
      for (const [checkType, endpoint] of Object.entries(config.checkTypes)) {
        if (!['GET', 'POST', 'PUT', 'PATCH'].includes(endpoint.method)) {
          errors.push(`Invalid method for check type '${checkType}'`);
        }
        if (!endpoint.fieldMappings || endpoint.fieldMappings.length === 0) {
          errors.push(`Check type '${checkType}' must have at least one field mapping`);
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Test a check type with provided credentials and input parameters.
   * Returns the raw API response (before transformation) for use as sample response.
   */
  async testCheckType(
    providerCode: string,
    checkTypeCode: string,
    credentials: Record<string, string>,
    inputParams: Record<string, unknown>
  ): Promise<{ success: boolean; rawResponse?: unknown; error?: string; latencyMs: number }> {
    // 1. Get provider config
    const providers = await prisma.$queryRaw<any[]>`
      SELECT
        p.code,
        p.name,
        p.api_config,
        p.credential_schema as "credentialSchema",
        COALESCE(
          json_agg(
            json_build_object(
              'code', ct.code,
              'endpoint_config', ct.endpoint_config
            )
          ) FILTER (WHERE ct.id IS NOT NULL AND ct.endpoint_config IS NOT NULL),
          '[]'
        ) as check_types
      FROM public.provider_catalog p
      LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id AND ct.is_active = true
      WHERE p.code = ${providerCode} AND p.is_active = true
      GROUP BY p.id, p.code, p.name, p.api_config, p.credential_schema
    `;

    if (providers.length === 0) {
      throw new NotFoundException(`Provider '${providerCode}' not found`);
    }

    const provider = providers[0];
    const apiConfig = provider.api_config as ProviderApiConfig;

    if (!apiConfig) {
      throw new BadRequestException(`Provider '${providerCode}' has no API configuration`);
    }

    // 2. Build the complete provider config (merge api_config with check_types)
    const checkTypes: Record<string, EndpointConfig> = {};

    // Base check types from api_config
    if (apiConfig.checkTypes) {
      Object.assign(checkTypes, apiConfig.checkTypes);
    }

    // Override with endpoint configs from provider_check_types table
    if (Array.isArray(provider.check_types)) {
      for (const ct of provider.check_types) {
        if (ct.code && ct.endpoint_config) {
          checkTypes[ct.code] = ct.endpoint_config;
        }
      }
    }

    // Verify the check type exists
    if (!checkTypes[checkTypeCode]) {
      throw new NotFoundException(`Check type '${checkTypeCode}' not found for provider '${providerCode}'`);
    }

    const fullConfig: ProviderApiConfig = {
      ...apiConfig,
      providerCode: provider.code,
      providerName: provider.name,
      checkTypes,
    };

    // 3. Create adapter and execute
    const adapter = new ConfigurableAdapter(fullConfig);

    // 4. Validate credentials have required fields
    // Handle both flat schema {api_key: {required: true}} and JSON Schema format {required: [...], properties: {...}}
    const credentialSchema = provider.credentialSchema as Record<string, any> | null;
    if (credentialSchema) {
      const missingFields: string[] = [];

      // Check if it's JSON Schema format (has 'properties' key)
      if (credentialSchema.properties) {
        const requiredList: string[] = credentialSchema.required || [];
        for (const fieldName of requiredList) {
          if (!credentials[fieldName]) {
            missingFields.push(fieldName);
          }
        }
      } else {
        // Flat schema format
        for (const [fieldName, fieldConfig] of Object.entries(credentialSchema)) {
          if ((fieldConfig as any)?.required && !credentials[fieldName]) {
            missingFields.push(fieldName);
          }
        }
      }

      if (missingFields.length > 0) {
        return {
          success: false,
          error: `Missing required credentials: ${missingFields.join(', ')}`,
          latencyMs: 0,
        };
      }
    }

    // 5. Execute and return raw response
    this.logger.log(`Testing check type: ${providerCode}/${checkTypeCode}`);
    return adapter.executeRaw(checkTypeCode, inputParams, credentials, {});
  }
}
