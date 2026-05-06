import {
  BaseProviderAdapter,
  NormalizedInput,
  NormalizedOutput,
  ProviderCredentials,
  ProviderConfig,
  HealthStatus,
} from './base.adapter';
import axios, { AxiosRequestConfig, Method } from 'axios';

/**
 * Field mapping configuration for transforming provider responses
 */
export interface FieldMapping {
  // Source path in provider response (JSONPath-like: "data.credit.score" or "response[0].value")
  source: string;
  // Target field name in normalized output
  target: string;
  // Optional transformation
  transform?: 'number' | 'boolean' | 'string' | 'uppercase' | 'lowercase' | 'round' | 'floor' | 'ceil';
  // Default value if source is missing
  defaultValue?: unknown;
}

/**
 * API endpoint configuration for a check type
 */
export interface EndpointConfig {
  // HTTP method
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  // URL path (supports placeholders like {ssn}, {firstName})
  path: string;
  // Request body template (for POST/PUT) - supports {{field}} placeholders
  bodyTemplate?: Record<string, unknown>;
  // Query parameters template
  queryTemplate?: Record<string, string>;
  // Custom headers
  headers?: Record<string, string>;
  // Field mappings from response to normalized output
  fieldMappings: FieldMapping[];
  // Path to the data in response (e.g., "data.results" or "response.payload")
  responsePath?: string;
  // Success condition - JSONPath to a field that indicates success
  successPath?: string;
  successValue?: unknown;
}

/**
 * Complete provider API configuration
 */
export interface ProviderApiConfig {
  // Provider identification
  providerCode: string;
  providerName: string;
  // Base URL for all API calls
  baseUrl: string;
  // Authentication configuration
  auth: {
    type: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
    // Where to place credentials
    location: 'header' | 'query' | 'body';
    // Header/param name (e.g., "Authorization", "X-API-Key")
    keyName?: string;
    // Template for value (e.g., "Bearer {{api_key}}" or "{{username}}:{{password}}")
    valueTemplate?: string;
    // For OAuth2
    tokenUrl?: string;
    tokenBodyTemplate?: Record<string, string>;
  };
  // Timeout in milliseconds
  timeout?: number;
  // Retry configuration
  retry?: {
    maxAttempts: number;
    delayMs: number;
    backoffMultiplier?: number;
  };
  // Check type configurations
  checkTypes: Record<string, EndpointConfig>;
  // Input field definitions per check type (used for test connection with placeholder values)
  inputFieldsByCheckType?: Record<string, Array<{ name: string; placeholder?: string }>>;
}

/**
 * Circuit breaker states for provider resilience.
 * Prevents cascading failures when a provider is down.
 */
interface CircuitBreakerState {
  status: 'closed' | 'open' | 'half-open';
  failureCount: number;
  lastFailureTime: number;
  successCount: number; // used in half-open to determine recovery
}

// Shared circuit breaker state across adapter instances (per provider)
const circuitBreakers = new Map<string, CircuitBreakerState>();

const CIRCUIT_BREAKER_DEFAULTS = {
  failureThreshold: 5,      // Open circuit after 5 consecutive failures
  resetTimeoutMs: 30_000,   // Try half-open after 30 seconds
  halfOpenSuccesses: 2,     // Close circuit after 2 successes in half-open
};

/**
 * Configurable adapter that can handle any REST API based on configuration
 */
export class ConfigurableAdapter extends BaseProviderAdapter {
  readonly providerCode: string;
  readonly supportedOperations: string[];

  private config: ProviderApiConfig;

  constructor(config: ProviderApiConfig) {
    super();
    this.config = config;
    this.providerCode = config.providerCode;
    this.supportedOperations = Object.keys(config.checkTypes);
  }

  /**
   * Get or create circuit breaker state for this provider
   */
  private getCircuitBreaker(): CircuitBreakerState {
    if (!circuitBreakers.has(this.providerCode)) {
      circuitBreakers.set(this.providerCode, {
        status: 'closed',
        failureCount: 0,
        lastFailureTime: 0,
        successCount: 0,
      });
    }
    return circuitBreakers.get(this.providerCode)!;
  }

  /**
   * Check if the circuit breaker allows the request
   */
  private checkCircuitBreaker(): { allowed: boolean; reason?: string } {
    const cb = this.getCircuitBreaker();

    if (cb.status === 'closed') {
      return { allowed: true };
    }

    if (cb.status === 'open') {
      const elapsed = Date.now() - cb.lastFailureTime;
      if (elapsed >= CIRCUIT_BREAKER_DEFAULTS.resetTimeoutMs) {
        // Transition to half-open
        cb.status = 'half-open';
        cb.successCount = 0;
        return { allowed: true };
      }
      const retryIn = Math.ceil((CIRCUIT_BREAKER_DEFAULTS.resetTimeoutMs - elapsed) / 1000);
      return {
        allowed: false,
        reason: `Provider ${this.providerCode} circuit breaker is open. Retry in ${retryIn}s.`,
      };
    }

    // half-open: allow limited requests
    return { allowed: true };
  }

  /**
   * Record a successful request for circuit breaker
   */
  private recordSuccess(): void {
    const cb = this.getCircuitBreaker();
    if (cb.status === 'half-open') {
      cb.successCount++;
      if (cb.successCount >= CIRCUIT_BREAKER_DEFAULTS.halfOpenSuccesses) {
        cb.status = 'closed';
        cb.failureCount = 0;
        cb.successCount = 0;
      }
    } else {
      cb.failureCount = 0;
    }
  }

  /**
   * Record a failed request for circuit breaker
   */
  private recordFailure(): void {
    const cb = this.getCircuitBreaker();
    cb.failureCount++;
    cb.lastFailureTime = Date.now();

    if (cb.status === 'half-open') {
      // Failed during half-open — re-open
      cb.status = 'open';
      cb.successCount = 0;
    } else if (cb.failureCount >= CIRCUIT_BREAKER_DEFAULTS.failureThreshold) {
      cb.status = 'open';
    }
  }

  async validateCredentials(credentials: ProviderCredentials): Promise<boolean> {
    // Check that all required auth fields are present
    const authType = this.config.auth.type;

    switch (authType) {
      case 'api_key':
        return !!credentials.api_key;
      case 'bearer':
        return !!credentials.token || !!credentials.api_key;
      case 'basic':
        return !!credentials.username && !!credentials.password;
      case 'oauth2':
        return !!credentials.client_id && !!credentials.client_secret;
      default:
        return Object.keys(credentials).length > 0;
    }
  }

  async testConnection(credentials: ProviderCredentials): Promise<HealthStatus> {
    const startTime = Date.now();
    const testInput: Record<string, string> = {};

    try {
      // Prefer lookup endpoints for testing (they don't require path params)
      // Fall back to first check type if no lookup found
      const lookupEndpoint = this.supportedOperations.find(op =>
        op.startsWith('get_lookup_') || op.includes('lookup')
      );
      const testCheckType = lookupEndpoint || this.supportedOperations[0];

      if (!testCheckType) {
        return {
          healthy: false,
          latencyMs: Date.now() - startTime,
          message: 'No check types configured',
          lastChecked: new Date(),
        };
      }

      // Build test input from placeholder values in input_fields
      const inputFields = this.config.inputFieldsByCheckType?.[testCheckType] || [];
      for (const field of inputFields) {
        const fieldName = (field as any).name || (field as any).key;
        if (fieldName && field.placeholder) {
          testInput[fieldName] = field.placeholder;
        }
      }

      const config = this.buildRequestConfig(
        testCheckType,
        testInput as NormalizedInput,
        credentials,
        {}
      );

      // Use a shorter timeout for connection tests
      config.timeout = 10000;

      await axios.request(config);

      return {
        healthy: true,
        latencyMs: Date.now() - startTime,
        message: 'Connection successful - API credentials verified',
        lastChecked: new Date(),
      };
    } catch (error) {
      const latencyMs = Date.now() - startTime;

      // Provide user-friendly error messages based on error type
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const responseData = error.response?.data;

        // Extract error message from response if available
        const apiErrorMessage = typeof responseData === 'object' && responseData !== null
          ? (responseData as any).message || (responseData as any).error || JSON.stringify(responseData)
          : String(responseData || '');

        if (status === 401) {
          return {
            healthy: false,
            latencyMs,
            message: 'Authentication failed - please verify your API credentials are correct',
            lastChecked: new Date(),
          };
        }

        if (status === 403) {
          // 403 can mean: (a) invalid credentials, (b) valid creds but no permission for this resource,
          // or (c) malformed URL (some APIs return 403 for missing path params).
          // If we had no test input (no placeholders), this might be a URL issue, not auth.
          const hadTestInput = Object.keys(testInput).length > 0;
          if (!hadTestInput) {
            return {
              healthy: true,
              latencyMs,
              message: 'Connection successful - credentials accepted (endpoint requires input parameters for full test)',
              lastChecked: new Date(),
            };
          }

          const isPermissionIssue = apiErrorMessage.toLowerCase().includes('permission') ||
            apiErrorMessage.toLowerCase().includes('access denied') ||
            apiErrorMessage.toLowerCase().includes('forbidden');

          return {
            healthy: false,
            latencyMs,
            message: isPermissionIssue
              ? `API access denied - ${apiErrorMessage}`
              : 'Authentication failed - please verify your API credentials are correct',
            lastChecked: new Date(),
          };
        }

        // Handle 400 errors - could be missing required parameters (auth succeeded)
        // or could be truly invalid request
        if (status === 400) {
          // Check if response is HTML (provider returned error page instead of JSON)
          const isHtmlResponse = typeof responseData === 'string' &&
            (responseData.includes('<!doctype') || responseData.includes('<html') || responseData.includes('<body'));

          // Check for common "missing parameter" indicators in error message or code
          const errorStr = typeof responseData === 'string' ? responseData.toLowerCase() : apiErrorMessage.toLowerCase();

          // Also check the 'code' field in the response if it's an object
          const responseCode = typeof responseData === 'object' && responseData !== null
            ? ((responseData as any).code || '').toLowerCase()
            : '';

          const isMissingParam = errorStr.includes('missing') ||
            errorStr.includes('required') ||
            errorStr.includes('parameter') ||
            errorStr.includes('validation') ||
            errorStr.includes('invalid') ||
            responseCode.includes('validation') ||
            responseCode.includes('invalid');

          // If HTML response OR missing param indicator, treat as "auth worked, needs input"
          // 400 (not 401/403) typically means auth succeeded but request was invalid
          if (isHtmlResponse || isMissingParam) {
            return {
              healthy: true,
              latencyMs,
              message: 'Connection successful - API credentials verified (endpoint requires input parameters)',
              lastChecked: new Date(),
            };
          }

          // Truncate HTML/long error messages for display
          const displayMessage = apiErrorMessage.length > 100
            ? apiErrorMessage.substring(0, 100) + '...'
            : apiErrorMessage;

          return {
            healthy: false,
            latencyMs,
            message: `Bad request - ${displayMessage}`,
            lastChecked: new Date(),
          };
        }

        if (status === 404) {
          // 404 usually means invalid endpoint, not auth success
          // Don't treat as healthy - the endpoint might just not exist
          return {
            healthy: false,
            latencyMs,
            message: 'Test endpoint not found (404) - API may require different configuration',
            lastChecked: new Date(),
          };
        }

        if (status === 429) {
          return {
            healthy: false,
            latencyMs,
            message: 'Rate limited - too many requests. Please try again later.',
            lastChecked: new Date(),
          };
        }

        if (status && status >= 500) {
          return {
            healthy: false,
            latencyMs,
            message: `Provider API error (${status}) - the service may be temporarily unavailable`,
            lastChecked: new Date(),
          };
        }

        // Check for network errors
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
          return {
            healthy: false,
            latencyMs,
            message: 'Could not reach provider API - please check your network connection',
            lastChecked: new Date(),
          };
        }

        if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') {
          return {
            healthy: false,
            latencyMs,
            message: 'Connection timed out - the provider may be slow or unreachable',
            lastChecked: new Date(),
          };
        }
      }

      return {
        healthy: false,
        latencyMs,
        message: error instanceof Error ? error.message : 'Connection failed',
        lastChecked: new Date(),
      };
    }
  }

  /**
   * Execute a check type and return the RAW response without transformation.
   * Used by admin dashboard to fetch and save sample responses.
   */
  async executeRaw(
    operation: string,
    input: NormalizedInput,
    credentials: ProviderCredentials,
    config: ProviderConfig
  ): Promise<{ success: boolean; rawResponse?: unknown; error?: string; latencyMs: number }> {
    const endpointConfig = this.config.checkTypes[operation];

    if (!endpointConfig) {
      return {
        success: false,
        error: `Operation ${operation} is not supported by ${this.providerCode}`,
        latencyMs: 0,
      };
    }

    // Check circuit breaker
    const cbCheck = this.checkCircuitBreaker();
    if (!cbCheck.allowed) {
      return { success: false, error: cbCheck.reason, latencyMs: 0 };
    }

    const startTime = Date.now();
    try {
      const requestConfig = this.buildRequestConfig(operation, input, credentials, config);
      const response = await this.executeWithRetry(requestConfig);
      const latencyMs = Date.now() - startTime;

      this.recordSuccess();

      // Return raw response without transformation
      return {
        success: true,
        rawResponse: response.data,
        latencyMs,
      };
    } catch (error) {
      const latencyMs = Date.now() - startTime;

      // Only record failure for server errors (not client errors)
      if (axios.isAxiosError(error) && (!error.response?.status || error.response.status >= 500)) {
        this.recordFailure();
      }

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const message = error.response?.data?.message || error.message;

        if (status === 401 || status === 403) {
          return { success: false, error: `Authentication failed: ${message}`, latencyMs };
        }
        if (status === 429) {
          return { success: false, error: 'Rate limit exceeded. Please wait and try again.', latencyMs };
        }
        if (status && status >= 500) {
          return { success: false, error: `Provider error: ${message}`, latencyMs };
        }

        return { success: false, error: message, latencyMs };
      }

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred',
        latencyMs,
      };
    }
  }

  async execute(
    operation: string,
    input: NormalizedInput,
    credentials: ProviderCredentials,
    config: ProviderConfig
  ): Promise<NormalizedOutput> {
    const endpointConfig = this.config.checkTypes[operation];

    if (!endpointConfig) {
      return this.createErrorOutput(
        'UNSUPPORTED_OPERATION',
        `Operation ${operation} is not supported by ${this.providerCode}`
      );
    }

    // Check circuit breaker
    const cbCheck = this.checkCircuitBreaker();
    if (!cbCheck.allowed) {
      return this.createErrorOutput('CIRCUIT_OPEN', cbCheck.reason!);
    }

    try {
      const requestConfig = this.buildRequestConfig(operation, input, credentials, config);
      const response = await this.executeWithRetry(requestConfig);

      this.recordSuccess();
      return this.transformResponse(response.data, endpointConfig, operation);
    } catch (error) {
      // Only record failure for server/network errors (not client errors)
      if (axios.isAxiosError(error) && (!error.response?.status || error.response.status >= 500)) {
        this.recordFailure();
      }

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const message = error.response?.data?.message || error.message;
        const url = error.config?.url || 'unknown';

        console.error(`[ConfigurableAdapter] Request failed for ${this.providerCode}/${operation}: ${status} ${message} | URL: ${url} | Params: ${JSON.stringify(error.config?.params)}`);

        if (status === 401 || status === 403) {
          return this.createErrorOutput('AUTH_FAILED', `Authentication failed: ${message}`);
        }
        if (status === 429) {
          return this.createErrorOutput('RATE_LIMITED', 'Rate limit exceeded');
        }
        if (status && status >= 500) {
          return this.createErrorOutput('PROVIDER_ERROR', `Provider error: ${message}`);
        }

        return this.createErrorOutput('REQUEST_FAILED', `Status ${status}: ${message} (URL: ${url})`);
      }

      return this.createErrorOutput(
        'UNKNOWN_ERROR',
        error instanceof Error ? error.message : 'Unknown error occurred'
      );
    }
  }

  private buildRequestConfig(
    operation: string,
    input: NormalizedInput,
    credentials: ProviderCredentials,
    config: ProviderConfig
  ): AxiosRequestConfig {
    const endpointConfig = this.config.checkTypes[operation];
    const context = { ...input, ...credentials, ...config };

    // Build URL
    let url = this.config.baseUrl + this.interpolate(endpointConfig.path, context);

    // Build headers
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...endpointConfig.headers,
    };

    // Add authentication
    this.addAuthentication(headers, credentials, context);

    // Build query params
    const params: Record<string, string> = {};

    // Add auth to query params if location is 'query'
    const auth = this.config.auth;
    if (auth.location === 'query' && auth.keyName) {
      // Use valueTemplate if provided, otherwise use api_key directly
      if (auth.valueTemplate) {
        params[auth.keyName] = this.interpolate(auth.valueTemplate, context);
      } else {
        params[auth.keyName] = credentials.api_key;
      }
    }

    // Add endpoint-specific query params
    if (endpointConfig.queryTemplate) {
      for (const [key, template] of Object.entries(endpointConfig.queryTemplate)) {
        params[key] = this.interpolate(template, context);
      }
    }

    // Build body
    let data: Record<string, unknown> | undefined;
    if (endpointConfig.bodyTemplate && ['POST', 'PUT', 'PATCH'].includes(endpointConfig.method)) {
      data = this.interpolateObject(endpointConfig.bodyTemplate, context);
    }

    return {
      method: endpointConfig.method as Method,
      url,
      headers,
      params,
      data,
      timeout: this.config.timeout || 30000,
    };
  }

  private addAuthentication(
    headers: Record<string, string>,
    credentials: ProviderCredentials,
    context: Record<string, unknown>
  ): void {
    const auth = this.config.auth;

    if (auth.location === 'header' && auth.keyName) {
      if (auth.valueTemplate) {
        headers[auth.keyName] = this.interpolate(auth.valueTemplate, context);
      } else if (auth.type === 'bearer') {
        headers[auth.keyName] = `Bearer ${credentials.token || credentials.api_key}`;
      } else if (auth.type === 'api_key') {
        headers[auth.keyName] = credentials.api_key;
      } else if (auth.type === 'basic') {
        const encoded = Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64');
        headers[auth.keyName] = `Basic ${encoded}`;
      }
    }
  }

  private async executeWithRetry(config: AxiosRequestConfig): Promise<any> {
    const retry = this.config.retry || { maxAttempts: 3, delayMs: 1000, backoffMultiplier: 2 };
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= retry.maxAttempts; attempt++) {
      try {
        return await axios.request(config);
      } catch (error) {
        lastError = error as Error;

        // Don't retry on client errors (4xx) — these won't resolve on retry
        if (axios.isAxiosError(error) && error.response?.status && error.response.status < 500) {
          throw error;
        }

        if (attempt < retry.maxAttempts) {
          // Exponential backoff with jitter to avoid thundering herd
          const baseDelay = retry.delayMs * Math.pow(retry.backoffMultiplier || 2, attempt - 1);
          const jitter = baseDelay * 0.2 * Math.random(); // ±20% jitter
          const delay = Math.min(baseDelay + jitter, 10_000); // cap at 10s
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    throw lastError;
  }

  private transformResponse(
    responseData: unknown,
    endpointConfig: EndpointConfig,
    operation: string
  ): NormalizedOutput {
    // Extract data from response path
    let data = responseData;
    if (endpointConfig.responsePath) {
      data = this.getValueByPath(responseData, endpointConfig.responsePath);
    }

    // Check success condition
    if (endpointConfig.successPath) {
      const successValue = this.getValueByPath(responseData, endpointConfig.successPath);
      if (endpointConfig.successValue !== undefined && successValue !== endpointConfig.successValue) {
        return this.createErrorOutput(
          'PROVIDER_FAILURE',
          `Provider indicated failure: ${JSON.stringify(successValue)}`
        );
      }
    }

    // If no fieldMappings defined, return raw response data (raw response mode)
    // This allows providers to be configured without fieldMappings when the
    // raw API response should be used directly (e.g., mock_wathiq, wathiq_new)
    if (!endpointConfig.fieldMappings || endpointConfig.fieldMappings.length === 0) {
      return this.createSuccessOutput(
        `${operation.toUpperCase()}_COMPLETED`,
        data as Record<string, unknown>
      );
    }

    // Apply field mappings
    const normalizedData: Record<string, unknown> = {};

    for (const mapping of endpointConfig.fieldMappings) {
      let value = this.getValueByPath(data, mapping.source);

      // Use default value if source is missing
      if (value === undefined && mapping.defaultValue !== undefined) {
        value = mapping.defaultValue;
      }

      // Apply transformation
      if (value !== undefined && mapping.transform) {
        value = this.applyTransform(value, mapping.transform);
      }

      if (value !== undefined) {
        // Strip "step.data." prefix from target path — this prefix is for UI display only
        let targetPath = mapping.target;
        if (targetPath.startsWith('step.data.')) {
          targetPath = targetPath.slice('step.data.'.length);
        }

        // Build nested object structure from dotted path
        this.setNestedValue(normalizedData, targetPath, value);
      }
    }

    return this.createSuccessOutput(
      `${operation.toUpperCase()}_COMPLETED`,
      normalizedData
    );
  }

  /**
   * Set a value at a nested path in an object, creating intermediate objects as needed.
   * Path like "capital.contributionCapital.cashCapital" creates nested structure.
   * Array bracket notation in paths (e.g., "parties[].name") creates arrays.
   */
  private setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
    // Skip array bracket paths (e.g., "parties[].name") — these are metadata, not actual values
    if (path.includes('[]')) {
      return;
    }

    const parts = path.split('.');
    let current: Record<string, unknown> = obj;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!(part in current) || typeof current[part] !== 'object' || current[part] === null) {
        current[part] = {};
      }
      current = current[part] as Record<string, unknown>;
    }

    current[parts[parts.length - 1]] = value;
  }

  private interpolate(template: string, context: Record<string, unknown>): string {
    return template.replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (match, p1, p2) => {
      const key = p1 || p2;
      const value = context[key];
      // Return empty string for missing values — prevents literal "{{field}}" being sent to providers
      return value !== undefined ? String(value) : '';
    });
  }

  private interpolateObject(
    template: Record<string, unknown>,
    context: Record<string, unknown>
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(template)) {
      if (typeof value === 'string') {
        result[key] = this.interpolate(value, context);
      } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        result[key] = this.interpolateObject(value as Record<string, unknown>, context);
      } else {
        result[key] = value;
      }
    }

    return result;
  }

  private getValueByPath(obj: unknown, path: string): unknown {
    if (!obj || typeof obj !== 'object') return undefined;

    const parts = path.split(/[.\[\]]/).filter(Boolean);
    let current: unknown = obj;

    for (const part of parts) {
      if (current === null || current === undefined) return undefined;
      if (typeof current !== 'object') return undefined;
      current = (current as Record<string, unknown>)[part];
    }

    return current;
  }

  private applyTransform(value: unknown, transform: string): unknown {
    switch (transform) {
      case 'number':
        return Number(value);
      case 'boolean':
        return Boolean(value) && value !== 'false' && value !== '0';
      case 'string':
        return String(value);
      case 'uppercase':
        return String(value).toUpperCase();
      case 'lowercase':
        return String(value).toLowerCase();
      case 'round':
        return Math.round(Number(value));
      case 'floor':
        return Math.floor(Number(value));
      case 'ceil':
        return Math.ceil(Number(value));
      default:
        return value;
    }
  }
}

/**
 * Factory function to create a configurable adapter from a stored configuration
 */
export function createAdapterFromConfig(config: ProviderApiConfig): ConfigurableAdapter {
  return new ConfigurableAdapter(config);
}
