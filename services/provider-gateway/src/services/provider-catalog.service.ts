import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { prisma } from '@salis/database';

export interface RuleField {
  path: string;
  label: string;
  type: 'number' | 'boolean' | 'string' | 'array' | 'date';
  description?: string;
}

export interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>; // For select type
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

@Injectable()
export class ProviderCatalogService {
  private readonly logger = new Logger(ProviderCatalogService.name);

  /**
   * Get all providers from the catalog with their check types
   * @param includeInactive - If true, returns all providers including inactive ones (for admin use)
   */
  async listProviders(includeInactive: boolean = false): Promise<ProviderCatalogEntry[]> {
    try {
      // Use different queries based on whether we need inactive providers
      const providers = includeInactive
        ? await prisma.$queryRaw<any[]>`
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
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', ct.id,
                    'code', ct.code,
                    'name', ct.name,
                    'description', ct.description,
                    'ruleFields', ct.rule_fields,
                    'inputFields', ct.input_fields,
                    'sampleResponse', ct.sample_response,
                    'endpointConfig', ct.endpoint_config,
                    'isActive', ct.is_active
                  )
                ) FILTER (WHERE ct.id IS NOT NULL),
                '[]'
              ) as "checkTypes"
            FROM public.provider_catalog p
            LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id
            GROUP BY p.id, p.code, p.name, p.category, p.description,
                     p.logo_url, p.documentation_url, p.is_active, p.credential_schema
            ORDER BY p.name
          `
        : await prisma.$queryRaw<any[]>`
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
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', ct.id,
                    'code', ct.code,
                    'name', ct.name,
                    'description', ct.description,
                    'ruleFields', ct.rule_fields,
                    'inputFields', ct.input_fields,
                    'sampleResponse', ct.sample_response,
                    'endpointConfig', ct.endpoint_config,
                    'isActive', ct.is_active
                  )
                ) FILTER (WHERE ct.id IS NOT NULL),
                '[]'
              ) as "checkTypes"
            FROM public.provider_catalog p
            LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id
            WHERE p.is_active = true
            GROUP BY p.id, p.code, p.name, p.category, p.description,
                     p.logo_url, p.documentation_url, p.is_active, p.credential_schema
            ORDER BY p.name
          `;

    return providers.map(this.mapToProviderEntry);
    } catch (error) {
      this.logger.error('Error listing providers:', error);
      throw error;
    }
  }

  /**
   * Get a single provider by code
   */
  async getProvider(code: string): Promise<ProviderCatalogEntry> {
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
        COALESCE(
          json_agg(
            json_build_object(
              'id', ct.id,
              'code', ct.code,
              'name', ct.name,
              'description', ct.description,
              'ruleFields', ct.rule_fields,
              'inputFields', ct.input_fields,
              'sampleResponse', ct.sample_response,
              'endpointConfig', ct.endpoint_config,
              'isActive', ct.is_active
            )
          ) FILTER (WHERE ct.id IS NOT NULL),
          '[]'
        ) as "checkTypes"
      FROM public.provider_catalog p
      LEFT JOIN public.provider_check_types ct ON p.id = ct.provider_id
      WHERE p.code = ${code}
      GROUP BY p.id, p.code, p.name, p.category, p.description,
               p.logo_url, p.documentation_url, p.is_active, p.credential_schema
    `;

    if (!providers.length) {
      throw new NotFoundException(`Provider '${code}' not found`);
    }

    return this.mapToProviderEntry(providers[0]);
  }

  /**
   * Get rule fields for a specific provider check type
   */
  async getRuleFields(providerCode: string, checkTypeCode: string): Promise<RuleField[]> {
    const checkTypes = await prisma.$queryRaw<any[]>`
      SELECT ct.rule_fields as "ruleFields"
      FROM public.provider_check_types ct
      JOIN public.provider_catalog p ON ct.provider_id = p.id
      WHERE p.code = ${providerCode} AND ct.code = ${checkTypeCode} AND ct.is_active = true
    `;

    if (!checkTypes.length) {
      throw new NotFoundException(
        `Check type '${checkTypeCode}' not found for provider '${providerCode}'`
      );
    }

    return checkTypes[0].ruleFields || [];
  }

  /**
   * Get all check types for a provider
   */
  async getCheckTypes(providerCode: string): Promise<CheckType[]> {
    const checkTypes = await prisma.$queryRaw<any[]>`
      SELECT
        ct.id,
        ct.code,
        ct.name,
        ct.description,
        ct.rule_fields as "ruleFields",
        ct.input_fields as "inputFields",
        ct.sample_response as "sampleResponse",
        ct.endpoint_config as "endpointConfig",
        ct.is_active as "isActive"
      FROM public.provider_check_types ct
      JOIN public.provider_catalog p ON ct.provider_id = p.id
      WHERE p.code = ${providerCode} AND ct.is_active = true
      ORDER BY ct.name
    `;

    return checkTypes.map((ct) => ({
      id: ct.id,
      code: ct.code,
      name: ct.name,
      description: ct.description,
      ruleFields: ct.ruleFields || [],
      inputFields: ct.inputFields || [],
      sampleResponse: ct.sampleResponse,
      endpointConfig: ct.endpointConfig,
      isActive: ct.isActive,
    }));
  }

  /**
   * Get simple provider list (code and name only) for dropdowns
   */
  async listProviderCodes(): Promise<Array<{ code: string; name: string; category: string }>> {
    const providers = await prisma.$queryRaw<any[]>`
      SELECT code, name, category
      FROM public.provider_catalog
      WHERE is_active = true
      ORDER BY name
    `;

    return providers;
  }

  /**
   * Get provider count statistics for the admin dashboard
   */
  async getProviderCounts(): Promise<{
    total: number;
    active: number;
    configured: number;
  }> {
    const counts = await prisma.$queryRaw<any[]>`
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE is_active = true) as active,
        COUNT(*) FILTER (WHERE api_config IS NOT NULL) as configured
      FROM public.provider_catalog
    `;

    const result = counts[0];
    return {
      total: Number(result.total) || 0,
      active: Number(result.active) || 0,
      configured: Number(result.configured) || 0,
    };
  }

  private mapToProviderEntry(row: any): ProviderCatalogEntry {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      description: row.description,
      logoUrl: row.logoUrl,
      documentationUrl: row.documentationUrl,
      isActive: row.isActive,
      credentialSchema: row.credentialSchema || {},
      checkTypes: Array.isArray(row.checkTypes)
        ? row.checkTypes.map((ct: any) => ({
            id: ct.id,
            code: ct.code,
            name: ct.name,
            description: ct.description,
            ruleFields: ct.ruleFields || [],
            inputFields: ct.inputFields || [],
            sampleResponse: ct.sampleResponse,
            endpointConfig: ct.endpointConfig,
            isActive: ct.isActive,
          }))
        : [],
    };
  }
}
