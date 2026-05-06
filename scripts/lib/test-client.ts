/**
 * Salis Platform - API Test Client
 *
 * Frontend session wrapper that handles:
 * - Authentication headers (x-tenant-id, Authorization)
 * - Request/response logging
 * - Retry logic with exponential backoff
 * - Response validation
 * - Direct database queries for verification
 */

import axios, { AxiosInstance, AxiosRequestConfig, AxiosError } from 'axios';
// Import from compiled database package (requires `pnpm build` in packages/database first)
import { getClient, PrismaClient } from '../../packages/database/dist';

// API Response envelope from the platform
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  errors?: Array<{ code: string; message: string; field?: string }>;
  meta: {
    timestamp: string;
    requestId: string;
    path: string;
    version: string;
  };
}

// Test assertion result
export interface TestResult {
  name: string;
  passed: boolean;
  duration: number;
  error?: string;
  details?: Record<string, unknown>;
}

// Session configuration
export interface SessionConfig {
  baseUrl: string;
  tenantId?: string;
  apiKey?: string;
  verbose?: boolean;
}

export class ApiClient {
  private client: AxiosInstance;
  private prisma: PrismaClient;
  private config: SessionConfig;
  private results: TestResult[] = [];

  constructor(config: SessionConfig) {
    this.config = config;
    // Will be initialized asynchronously
    this.prisma = null as unknown as PrismaClient;

    this.client = axios.create({
      baseURL: config.baseUrl,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
        ...(config.tenantId && { 'x-tenant-id': config.tenantId }),
        ...(config.apiKey && { Authorization: `Bearer ${config.apiKey}` }),
      },
    });

    // Request interceptor for logging
    this.client.interceptors.request.use((req) => {
      if (this.config.verbose) {
        console.log(`  -> ${req.method?.toUpperCase()} ${req.url}`);
      }
      return req;
    });

    // Response interceptor for logging
    this.client.interceptors.response.use(
      (res) => {
        if (this.config.verbose) {
          console.log(`  <- ${res.status} (${res.data?.success ? 'success' : 'failed'})`);
        }
        return res;
      },
      (err: AxiosError) => {
        if (this.config.verbose) {
          const status = err.response?.status || 'N/A';
          console.log(`  <- ${status} ERROR: ${err.message}`);
        }
        throw err;
      }
    );
  }

  // Update session headers
  setTenantId(tenantId: string): void {
    this.config.tenantId = tenantId;
    this.client.defaults.headers['x-tenant-id'] = tenantId;
  }

  setApiKey(apiKey: string): void {
    this.config.apiKey = apiKey;
    this.client.defaults.headers['Authorization'] = `Bearer ${apiKey}`;
  }

  clearApiKey(): void {
    this.config.apiKey = undefined;
    delete this.client.defaults.headers['Authorization'];
  }

  // HTTP methods with typed responses
  async get<T>(path: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.client.get<ApiResponse<T>>(path, config);
      return response.data;
    } catch (error) {
      return this.handleError<T>(error);
    }
  }

  async post<T>(path: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.client.post<ApiResponse<T>>(path, data, config);
      return response.data;
    } catch (error) {
      return this.handleError<T>(error);
    }
  }

  async put<T>(path: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.client.put<ApiResponse<T>>(path, data, config);
      return response.data;
    } catch (error) {
      return this.handleError<T>(error);
    }
  }

  async delete<T>(path: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.client.delete<ApiResponse<T>>(path, config);
      return response.data;
    } catch (error) {
      return this.handleError<T>(error);
    }
  }

  private handleError<T>(error: unknown): ApiResponse<T> {
    if (axios.isAxiosError(error) && error.response?.data) {
      return error.response.data as ApiResponse<T>;
    }
    return {
      success: false,
      errors: [{ code: 'NETWORK_ERROR', message: String(error) }],
      meta: { timestamp: new Date().toISOString(), requestId: 'unknown', path: 'unknown', version: '1.0' },
    };
  }

  // Poll for async operation completion
  async pollUntil<T>(
    path: string,
    predicate: (data: T) => boolean,
    options: { maxAttempts?: number; intervalMs?: number } = {}
  ): Promise<ApiResponse<T>> {
    const { maxAttempts = 30, intervalMs = 1000 } = options;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = await this.get<T>(path);
      if (response.success && response.data && predicate(response.data)) {
        return response;
      }
      if (this.config.verbose && attempt % 5 === 0) {
        console.log(`     (polling attempt ${attempt}/${maxAttempts}...)`);
      }
      await this.sleep(intervalMs);
    }

    throw new Error(`Polling timeout after ${maxAttempts} attempts`);
  }

  // Ensure database connection is ready
  private async ensurePrisma(): Promise<PrismaClient> {
    if (!this.prisma) {
      this.prisma = await getClient();
    }
    return this.prisma;
  }

  // Direct database query for verification
  async queryDb<T>(query: string, params: unknown[] = []): Promise<T> {
    const prisma = await this.ensurePrisma();
    const result = await prisma.$queryRawUnsafe<T>(query, ...params);
    return result;
  }

  // Test runner methods
  async runTest(name: string, testFn: () => Promise<void>): Promise<TestResult> {
    const startTime = Date.now();
    let result: TestResult;

    console.log(`\n  ${name}`);

    try {
      await testFn();
      result = {
        name,
        passed: true,
        duration: Date.now() - startTime,
      };
      console.log(`   PASSED (${result.duration}ms)`);
    } catch (error) {
      result = {
        name,
        passed: false,
        duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
      };
      console.log(`   FAILED: ${result.error}`);
    }

    this.results.push(result);
    return result;
  }

  // Assertions
  assertEqual<T>(actual: T, expected: T, message?: string): void {
    if (actual !== expected) {
      throw new Error(message || `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  }

  assertTruthy(value: unknown, message?: string): void {
    if (!value) {
      throw new Error(message || `Expected truthy value, got ${value}`);
    }
  }

  assertFalsy(value: unknown, message?: string): void {
    if (value) {
      throw new Error(message || `Expected falsy value, got ${value}`);
    }
  }

  assertSuccess<T>(response: ApiResponse<T>, message?: string): asserts response is ApiResponse<T> & { data: T } {
    if (!response.success) {
      const errorMsg = response.errors?.map((e) => e.message).join(', ') || 'Unknown error';
      throw new Error(message || `API call failed: ${errorMsg}`);
    }
    if (response.data === undefined) {
      throw new Error(message || 'API response has no data');
    }
  }

  assertFailure<T>(response: ApiResponse<T>, expectedCode?: string, message?: string): void {
    if (response.success) {
      throw new Error(message || 'Expected API call to fail, but it succeeded');
    }
    if (expectedCode && !response.errors?.some((e) => e.code === expectedCode)) {
      throw new Error(message || `Expected error code ${expectedCode}, got ${response.errors?.map((e) => e.code).join(', ')}`);
    }
  }

  // Summary
  getSummary(): { total: number; passed: number; failed: number; results: TestResult[] } {
    const passed = this.results.filter((r) => r.passed).length;
    return {
      total: this.results.length,
      passed,
      failed: this.results.length - passed,
      results: this.results,
    };
  }

  printSummary(): void {
    const summary = this.getSummary();
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY');
    console.log('='.repeat(60));
    console.log(`Total:  ${summary.total}`);
    console.log(`Passed: ${summary.passed}`);
    console.log(`Failed: ${summary.failed}`);

    if (summary.failed > 0) {
      console.log('\nFailed Tests:');
      summary.results
        .filter((r) => !r.passed)
        .forEach((r) => console.log(`  - ${r.name}: ${r.error}`));
    }
  }

  // Reset results for fresh run
  resetResults(): void {
    this.results = [];
  }

  // Cleanup
  async disconnect(): Promise<void> {
    if (this.prisma) {
      await this.prisma.$disconnect();
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

// Test data constants
// All API keys MUST be provided via environment variables.
// See .env.test for required variables.
export const TEST_DATA = {
  // Verification providers (tenant-level)
  wathiq: {
    code: 'wathiq',
    apiKey: process.env.WATHIQ_API_KEY || '',
    testCR: '7013995753',
  },
  veriphone: {
    code: 'veriphone',
    apiKey: process.env.VERIPHONE_API_KEY || '',
    testPhone: '+966508665562',
  },
  // Platform-level LLM providers (for AI parsing features)
  groq: {
    key: 'GROQ_API_KEY',
    apiKey: process.env.GROQ_API_KEY || '',
    description: 'API key for Groq LLM inference (used for document parsing)',
    category: 'llm',
  },
  anthropic: {
    key: 'ANTHROPIC_API_KEY',
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    description: 'API key for Anthropic Claude (used for fallback/refinement)',
    category: 'llm',
  },
};

// Factory function
export function createClient(options: Partial<SessionConfig> = {}): ApiClient {
  return new ApiClient({
    baseUrl: options.baseUrl || process.env.API_BASE_URL || 'http://localhost:3000/api/v1',
    verbose: options.verbose ?? true,
    ...options,
  });
}
