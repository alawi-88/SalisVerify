import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'yaml';

export interface InputField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'checkbox';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface RuleField {
  path: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array' | 'object';
  description?: string;
}

export interface FieldMapping {
  source: string;
  target: string;
}

export interface EndpointConfig {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  path: string;
  queryTemplate?: Record<string, string>;
  bodyTemplate?: Record<string, unknown>;
  headers?: Record<string, string>;
  fieldMappings?: FieldMapping[];
}

export interface CheckTypeDefinition {
  code: string;
  name: string;
  description?: string;
  endpointConfig: EndpointConfig;
  inputFields: InputField[];
  ruleFields: RuleField[];
  sampleResponse?: Record<string, unknown> | unknown[];
}

export interface ApiConfig {
  baseUrl: string;
  auth: {
    type: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
    location: 'header' | 'query' | 'body';
    keyName: string;
    valueTemplate?: string;
  };
  timeout?: number;
  retry?: {
    maxAttempts: number;
    delayMs: number;
    backoffMultiplier?: number;
  };
}

export interface CredentialSchema {
  required: string[];
  properties: Record<string, {
    type: string;
    label: string;
    secret?: boolean;
    description?: string;
  }>;
}

export interface ProviderDefinition {
  code: string;
  name: string;
  category: string;
  description?: string;
  documentationUrl?: string;
  apiConfig: ApiConfig;
  credentialSchema: CredentialSchema;
  checkTypes: CheckTypeDefinition[];
}

@Injectable()
export class YamlLoaderService {
  private readonly logger = new Logger(YamlLoaderService.name);
  private readonly providersDir: string;

  constructor() {
    // Look for providers directory relative to project root
    this.providersDir = path.resolve(process.cwd(), 'providers');

    // Fallback: try monorepo root
    if (!fs.existsSync(this.providersDir)) {
      const monorepoRoot = path.resolve(process.cwd(), '../../providers');
      if (fs.existsSync(monorepoRoot)) {
        this.providersDir = monorepoRoot;
      }
    }

    this.logger.log(`Providers directory: ${this.providersDir}`);
  }

  /**
   * Load a provider definition from YAML file
   */
  async loadProvider(providerCode: string): Promise<ProviderDefinition> {
    const filePath = path.join(this.providersDir, `${providerCode}.yaml`);

    if (!fs.existsSync(filePath)) {
      // Also try .yml extension
      const ymlPath = path.join(this.providersDir, `${providerCode}.yml`);
      if (!fs.existsSync(ymlPath)) {
        throw new NotFoundException(`Provider definition not found: ${providerCode}`);
      }
      return this.loadFile(ymlPath);
    }

    return this.loadFile(filePath);
  }

  /**
   * Load and parse a YAML file
   */
  private loadFile(filePath: string): ProviderDefinition {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const definition = yaml.parse(content) as ProviderDefinition;

      this.validateDefinition(definition);

      this.logger.log(`Loaded provider definition: ${definition.code} with ${definition.checkTypes.length} check types`);

      return definition;
    } catch (error: any) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException(`Failed to parse YAML file: ${error.message}`);
    }
  }

  /**
   * List all available provider YAML files
   */
  async listProviders(): Promise<string[]> {
    if (!fs.existsSync(this.providersDir)) {
      this.logger.warn(`Providers directory not found: ${this.providersDir}`);
      return [];
    }

    const files = fs.readdirSync(this.providersDir);
    return files
      .filter(f => f.endsWith('.yaml') || f.endsWith('.yml'))
      .map(f => f.replace(/\.(yaml|yml)$/, ''));
  }

  /**
   * Get provider definition with specific check type
   */
  async getCheckType(providerCode: string, checkTypeCode: string): Promise<CheckTypeDefinition | null> {
    const definition = await this.loadProvider(providerCode);
    return definition.checkTypes.find(ct => ct.code === checkTypeCode) || null;
  }

  /**
   * Validate provider definition structure
   */
  private validateDefinition(def: ProviderDefinition): void {
    if (!def.code) {
      throw new BadRequestException('Provider code is required');
    }
    if (!/^[a-z][a-z0-9_]*$/.test(def.code)) {
      throw new BadRequestException('Provider code must be lowercase alphanumeric with underscores');
    }
    if (!def.name) {
      throw new BadRequestException('Provider name is required');
    }
    if (!def.apiConfig) {
      throw new BadRequestException('API config is required');
    }
    if (!def.apiConfig.baseUrl) {
      throw new BadRequestException('API baseUrl is required');
    }
    if (!def.checkTypes || def.checkTypes.length === 0) {
      throw new BadRequestException('At least one check type is required');
    }

    for (const ct of def.checkTypes) {
      this.validateCheckType(ct);
    }
  }

  /**
   * Validate check type definition
   */
  private validateCheckType(ct: CheckTypeDefinition): void {
    if (!ct.code) {
      throw new BadRequestException('Check type code is required');
    }
    if (!/^[a-z][a-z0-9_]*$/.test(ct.code)) {
      throw new BadRequestException(`Check type code '${ct.code}' must be lowercase alphanumeric with underscores`);
    }
    if (!ct.name) {
      throw new BadRequestException(`Check type '${ct.code}' requires a name`);
    }
    if (!ct.endpointConfig) {
      throw new BadRequestException(`Check type '${ct.code}' requires endpoint config`);
    }
    if (!ct.endpointConfig.path) {
      throw new BadRequestException(`Check type '${ct.code}' requires endpoint path`);
    }
    if (!ct.endpointConfig.method) {
      throw new BadRequestException(`Check type '${ct.code}' requires endpoint method`);
    }
    if (!['GET', 'POST', 'PUT', 'PATCH'].includes(ct.endpointConfig.method)) {
      throw new BadRequestException(`Check type '${ct.code}' has invalid method: ${ct.endpointConfig.method}`);
    }
  }

  /**
   * Convert provider definition to API request format
   * This transforms YAML structure to the format expected by createProvider
   */
  toCreateRequest(definition: ProviderDefinition): any {
    // Build checkTypes map for ProviderApiConfig
    const checkTypesMap: Record<string, any> = {};
    for (const ct of definition.checkTypes) {
      checkTypesMap[ct.code] = {
        method: ct.endpointConfig.method,
        path: ct.endpointConfig.path,
        queryTemplate: ct.endpointConfig.queryTemplate,
        bodyTemplate: ct.endpointConfig.bodyTemplate,
        headers: ct.endpointConfig.headers,
        fieldMappings: ct.endpointConfig.fieldMappings,
      };
    }

    return {
      code: definition.code,
      name: definition.name,
      category: definition.category,
      description: definition.description,
      documentationUrl: definition.documentationUrl,
      credentialSchema: definition.credentialSchema,
      apiConfig: {
        providerCode: definition.code,
        providerName: definition.name,
        baseUrl: definition.apiConfig.baseUrl,
        auth: definition.apiConfig.auth,
        timeout: definition.apiConfig.timeout || 30000,
        retry: definition.apiConfig.retry || {
          maxAttempts: 3,
          delayMs: 1000,
          backoffMultiplier: 2,
        },
        checkTypes: checkTypesMap,
      },
      // Also pass the full check type definitions for creating provider_check_types records
      checkTypeDefinitions: definition.checkTypes,
    };
  }
}
