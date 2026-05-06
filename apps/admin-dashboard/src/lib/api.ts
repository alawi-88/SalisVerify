import axios from 'axios';
import { buildApiUrl } from './api-url';

// Admin API client - connects to API Gateway with admin context
// Uses buildApiUrl to handle environment variable with or without /api suffix
const apiClient = axios.create({
  baseURL: buildApiUrl('v1'),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Request interceptor: injects tenant ID and admin bearer token.
 *
 * The tenant ID is derived from the admin JWT token's claims.
 * Falls back to localStorage adminTenantId for backwards compatibility.
 */
apiClient.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('adminToken');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;

      // Extract tenantId from JWT payload
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (payload.tenantId) {
          config.headers['x-tenant-id'] = payload.tenantId;
        }
      } catch {
        // JWT decode failed — fall through to localStorage fallback
      }
    }

    // Fallback: explicit tenant ID from admin context
    if (!config.headers['x-tenant-id']) {
      const tenantId = localStorage.getItem('adminTenantId');
      if (tenantId) {
        config.headers['x-tenant-id'] = tenantId;
      }
    }
  }

  return config;
});

// Response interceptor: unwrap normalized API responses + handle 401
let isRefreshing = false;
let failedQueue: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];

function processQueue(error: unknown) {
  failedQueue.forEach((p) => (error ? p.reject(error) : p.resolve(undefined)));
  failedQueue = [];
}

apiClient.interceptors.response.use(
  (response) => {
    if (response.data && typeof response.data === 'object' && 'success' in response.data) {
      if (response.data.success) {
        return { ...response, data: response.data.data };
      } else {
        const errorMessage = response.data.errors?.[0]?.message || 'An error occurred';
        return Promise.reject(new Error(errorMessage));
      }
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    // Handle 401 — attempt token refresh (skip for auth endpoints to avoid loops)
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/admin/auth/')
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(() => apiClient(originalRequest));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('adminRefreshToken') : null;
        if (!refreshToken) throw new Error('No refresh token');

        const { data: res } = await axios.post(buildApiUrl('v1/admin/auth/refresh'), { refreshToken });
        const data = res.data || res;
        localStorage.setItem('adminToken', data.accessToken);
        localStorage.setItem('adminRefreshToken', data.refreshToken);
        processQueue(null);
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError);
        if (typeof window !== 'undefined') {
          localStorage.removeItem('adminToken');
          localStorage.removeItem('adminRefreshToken');
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    if (error.response?.data?.errors) {
      const errorMessage = error.response.data.errors[0]?.message || 'An error occurred';
      return Promise.reject(new Error(errorMessage));
    }
    return Promise.reject(error);
  }
);

// Provider API Configuration types
export interface ProviderApiConfig {
  baseUrl?: string;
  auth?: {
    type: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
    location: 'header' | 'query' | 'body';
    keyName?: string;
    valueTemplate?: string;
  };
  timeout?: number;
  retry?: {
    maxAttempts: number;
    delayMs: number;
    backoffMultiplier?: number;
  };
  checkTypes?: Record<string, EndpointConfig>;
}

export interface EndpointConfig {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  path: string;
  bodyTemplate?: Record<string, unknown>;
  queryTemplate?: Record<string, string>;
  headers?: Record<string, string>;
  fieldMappings: FieldMapping[];
  responsePath?: string;
  successPath?: string;
  successValue?: unknown;
}

export interface FieldMapping {
  source: string;
  target: string;
  transform?: string;
  defaultValue?: unknown;
}

export interface Provider {
  id: string;
  code: string;
  name: string;
  category: string;
  description?: string;
  logoUrl?: string;
  documentationUrl?: string;
  isActive: boolean;
  credentialSchema: Record<string, unknown>;
  apiConfig?: ProviderApiConfig;
  checkTypes: CheckType[];
}

// Rule field type definition - must match backend and customer dashboard
export type RuleFieldType = 'number' | 'boolean' | 'string' | 'array' | 'date';

export interface RuleField {
  path: string;
  label: string;
  type: RuleFieldType;
  description?: string;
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

export interface CheckType {
  id: string;
  code: string;
  name: string;
  description?: string;
  inputFields?: InputField[];
  ruleFields: RuleField[];
  endpointConfig?: EndpointConfig;
  sampleResponse?: Record<string, unknown>;
  isActive: boolean;
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  plan: 'starter' | 'professional' | 'enterprise';
  settings?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  stats?: TenantStats;
}

export interface TenantStats {
  userCount: number;
  workflowCount: number;
  verificationCount: number;
  apiKeyCount: number;
  formCount: number;
  formFlowCount: number;
  lastVerificationAt?: string;
}

export interface TenantDetailedStats extends TenantStats {
  successRate: number;
  providerBreakdown: { providerCode: string; total: number; success: number; failed: number }[];
  recentVerifications: { id: string; providerCode: string; status: string; createdAt: string }[];
  teamMembers: { id: string; email: string; name: string; role: string; createdAt: string }[];
  activeWorkflows: { id: string; name: string; status: string; createdAt: string }[];
  formFlows: {
    id: string;
    name: string;
    slug: string;
    status: string;
    submissionCount: number;
    lastSubmissionAt: string | null;
    createdAt: string;
  }[];
}

export interface TenantListResponse {
  items: Tenant[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TenantSummaryStats {
  total: number;
  active: number;
  suspended: number;
  byPlan: Record<string, number>;
}

export interface CreateTenantInput {
  name: string;
  slug?: string;
  plan?: 'starter' | 'professional' | 'enterprise';
  adminEmail: string;
  adminName: string;
  adminPassword: string;
}

export interface UpdateTenantInput {
  name?: string;
  settings?: Record<string, unknown>;
}

export interface AdapterStats {
  totalProviders: number;
  activeProviders: number;
  withApiConfig: number;
  loadedAdapters: number;
  staticAdapters: number;
  configurableAdapters: number;
  lastRefresh: string | null;
}

// Document parsing types
export interface ParsedDocument {
  format: 'openapi' | 'pdf' | 'word' | 'text' | 'unknown';
  rawText?: string;
  confidence: number;
  extractedConfig?: ExtractedProviderConfig;
  errors: string[];
  warnings: string[];
  processingSteps: string[];
}

export interface ExtractedProviderConfig {
  providerName?: string;
  baseUrl?: string;
  authType?: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
  authLocation?: 'header' | 'query' | 'body';
  authKeyName?: string;
  endpoints: ExtractedEndpoint[];
  credentialFields?: CredentialField[];
}

export interface ExtractedEndpoint {
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description?: string;
  requestBody?: Record<string, unknown>;
  responseFields?: ResponseField[];
  suggestedCheckType?: string;
}

export interface ResponseField {
  path: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  description?: string;
  example?: unknown;
}

export interface CredentialField {
  key: string;
  label: string;
  type: 'string' | 'password' | 'select';
  required: boolean;
  description?: string;
  options?: string[];
}

export const adminApi = {
  // Admin Authentication
  auth: {
    login: async (email: string, password: string): Promise<{
      accessToken: string;
      refreshToken: string;
      expiresIn: number;
      user: { id: string; email: string; name: string; role: string };
    }> => {
      const { data } = await apiClient.post('/admin/auth/login', { email, password });
      return data;
    },

    refresh: async (refreshToken: string): Promise<{
      accessToken: string;
      refreshToken: string;
      expiresIn: number;
      user: { id: string; email: string; name: string; role: string };
    }> => {
      const { data } = await apiClient.post('/admin/auth/refresh', { refreshToken });
      return data;
    },

    logout: async (accessToken?: string, refreshToken?: string): Promise<void> => {
      await apiClient.post('/admin/auth/logout', { accessToken, refreshToken });
    },

    me: async (): Promise<{
      id: string;
      email: string;
      name: string;
      role: string;
      isActive: boolean;
      lastLoginAt?: string;
      createdAt: string;
    }> => {
      const { data } = await apiClient.get('/admin/auth/me');
      return data;
    },
  },

  // Provider Administration
  providers: {
    // Get adapter stats
    getStats: async (): Promise<AdapterStats> => {
      const { data } = await apiClient.get('/admin/providers');
      return data;
    },

    // List all providers from catalog (including inactive for admin management)
    list: async (): Promise<Provider[]> => {
      const { data } = await apiClient.get('/admin/providers/list');
      return data;
    },

    // Get full provider config (including API config)
    getConfig: async (code: string): Promise<Provider> => {
      const { data } = await apiClient.get(`/admin/providers/${code}`);
      return data;
    },

    // Create new provider with auto-created check types from extracted endpoints
    create: async (provider: {
      code: string;
      name: string;
      category: string;
      description?: string;
      apiConfig?: ProviderApiConfig;
      extractedEndpoints?: ExtractedEndpoint[];
      extractedAuth?: {
        authType?: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'custom';
        authLocation?: 'header' | 'query' | 'body';
        authKeyName?: string;
      };
    }): Promise<{ id: string; code: string; checkTypesCreated?: number }> => {
      const { data } = await apiClient.post('/admin/providers', provider);
      return data;
    },

    // Update provider
    update: async (code: string, updates: Partial<Provider>): Promise<void> => {
      await apiClient.put(`/admin/providers/${code}`, updates);
    },

    // Update API configuration
    updateApiConfig: async (code: string, apiConfig: ProviderApiConfig): Promise<void> => {
      await apiClient.put(`/admin/providers/${code}/api`, apiConfig);
    },

    // Delete provider (soft delete by default, hard delete with option)
    delete: async (code: string, hardDelete: boolean = true): Promise<void> => {
      await apiClient.delete(`/admin/providers/${code}${hardDelete ? '?hard=true' : ''}`);
    },

    // Refresh all provider configurations
    refresh: async (): Promise<{ success: boolean; stats: AdapterStats }> => {
      const { data } = await apiClient.post('/admin/providers/refresh');
      return data;
    },

    // Validate API config
    validate: async (apiConfig: ProviderApiConfig): Promise<{ valid: boolean; errors: string[] }> => {
      const { data } = await apiClient.post('/admin/providers/validate', apiConfig);
      return data;
    },

    // Check type operations
    checkTypes: {
      create: async (providerCode: string, checkType: {
        code: string;
        name: string;
        description?: string;
        ruleFields?: RuleField[];
        endpointConfig?: EndpointConfig;
      }): Promise<{ id: string; code: string }> => {
        const { data } = await apiClient.post(`/admin/providers/${providerCode}/check-types`, checkType);
        return data;
      },

      update: async (providerCode: string, checkTypeCode: string, updates: Partial<CheckType>): Promise<void> => {
        await apiClient.put(`/admin/providers/${providerCode}/check-types/${checkTypeCode}`, updates);
      },

      delete: async (providerCode: string, checkTypeCode: string, hardDelete: boolean = true): Promise<void> => {
        await apiClient.delete(`/admin/providers/${providerCode}/check-types/${checkTypeCode}${hardDelete ? '?hard=true' : ''}`);
      },

      // Test a check type with provided credentials and input parameters
      // Returns raw API response for use as sample response
      testAndFetchSample: async (
        providerCode: string,
        checkTypeCode: string,
        credentials: Record<string, string>,
        inputParams: Record<string, unknown>
      ): Promise<{
        success: boolean;
        rawResponse?: unknown;
        error?: string;
        latencyMs: number;
      }> => {
        const { data } = await apiClient.post(
          `/admin/providers/${providerCode}/check-types/${checkTypeCode}/test`,
          { credentials, inputParams }
        );
        return data;
      },
    },

    // Document parsing for configuration extraction
    documentation: {
      // Parse uploaded documentation file
      parse: async (file: File): Promise<{ success: boolean; data?: ParsedDocument; error?: string }> => {
        const formData = new FormData();
        formData.append('file', file);
        const { data } = await apiClient.post('/admin/documentation/parse', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        });
        return data;
      },

      // Parse documentation from URL
      parseFromUrl: async (
        url: string,
        crawlOptions?: {
          maxDepth?: number;
          maxPages?: number;
          followStrategy?: 'none' | 'docs-only' | 'same-domain';
        }
      ): Promise<{ success: boolean; data?: ParsedDocument; error?: string }> => {
        const { data } = await apiClient.post('/admin/documentation/parse-url', {
          url,
          crawlOptions,
        });
        return data;
      },

      // Get supported file formats
      getSupportedFormats: async (): Promise<{
        formats: { extension: string; mimeTypes: string[]; description: string }[];
        maxFileSize: number;
        maxFileSizeFormatted: string;
      }> => {
        const { data } = await apiClient.get('/admin/documentation/formats');
        return data;
      },
    },
  },

  // Tenant Administration
  tenants: {
    // List tenants with pagination and filtering
    list: async (params?: {
      status?: string;
      plan?: string;
      search?: string;
      page?: number;
      limit?: number;
    }): Promise<TenantListResponse> => {
      const queryParams = new URLSearchParams();
      if (params?.status) queryParams.set('status', params.status);
      if (params?.plan) queryParams.set('plan', params.plan);
      if (params?.search) queryParams.set('search', params.search);
      if (params?.page) queryParams.set('page', params.page.toString());
      if (params?.limit) queryParams.set('limit', params.limit.toString());
      const queryString = queryParams.toString();
      const { data } = await apiClient.get(`/admin/tenants${queryString ? `?${queryString}` : ''}`);
      return data;
    },

    // Get summary statistics
    getSummary: async (): Promise<TenantSummaryStats> => {
      const { data } = await apiClient.get('/admin/tenants/summary');
      return data;
    },

    // Get tenant by ID with optional stats
    get: async (id: string, includeStats = true): Promise<Tenant> => {
      const { data } = await apiClient.get(`/admin/tenants/${id}${includeStats ? '' : '?includeStats=false'}`);
      return data;
    },

    // Get tenant usage statistics
    getStats: async (id: string): Promise<TenantStats> => {
      const { data } = await apiClient.get(`/admin/tenants/${id}/stats`);
      return data;
    },

    // Get detailed tenant statistics (provider breakdown, team, recent activity)
    getDetailedStats: async (id: string): Promise<TenantDetailedStats> => {
      const { data } = await apiClient.get(`/admin/tenants/${id}/detailed-stats`);
      return data;
    },

    // Create a new tenant with admin user
    create: async (input: CreateTenantInput): Promise<Tenant> => {
      const { data } = await apiClient.post('/admin/tenants', input);
      return data;
    },

    // Update tenant info
    update: async (id: string, input: UpdateTenantInput): Promise<Tenant> => {
      const { data } = await apiClient.put(`/admin/tenants/${id}`, input);
      return data;
    },

    // Activate a suspended tenant
    activate: async (id: string): Promise<Tenant> => {
      const { data } = await apiClient.post(`/admin/tenants/${id}/activate`);
      return data;
    },

    // Suspend an active tenant
    suspend: async (id: string): Promise<Tenant> => {
      const { data } = await apiClient.post(`/admin/tenants/${id}/suspend`);
      return data;
    },

    // Update tenant plan
    updatePlan: async (id: string, plan: 'starter' | 'professional' | 'enterprise'): Promise<Tenant> => {
      const { data } = await apiClient.patch(`/admin/tenants/${id}/plan`, { plan });
      return data;
    },

    // Soft delete tenant
    delete: async (id: string): Promise<void> => {
      await apiClient.delete(`/admin/tenants/${id}`);
    },

    // Reset a tenant user's password (admin action)
    resetUserPassword: async (tenantId: string, userId: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
      const { data } = await apiClient.post(`/admin/tenants/${tenantId}/users/${userId}/reset-password`, { newPassword });
      return data;
    },
  },

  // Platform Secrets Management
  secrets: {
    // List all secrets (metadata only, never values)
    list: async (): Promise<{
      secrets: Array<{
        key: string;
        description?: string;
        category: string;
        isConfigured: boolean;
        lastUpdated?: string;
      }>;
      knownKeys: Record<string, { key: string; description: string; category: string; required: boolean }>;
    }> => {
      const { data } = await apiClient.get('/admin/secrets');
      return data;
    },

    // Check status of specific secrets
    getStatus: async (keys?: string[]): Promise<Record<string, boolean>> => {
      const params = keys?.length ? `?keys=${keys.join(',')}` : '';
      const { data } = await apiClient.get(`/admin/secrets/status${params}`);
      return data;
    },

    // Set a secret value
    set: async (key: string, value: string, options?: {
      description?: string;
      category?: string;
    }): Promise<{ success: boolean; message: string }> => {
      const { data } = await apiClient.post('/admin/secrets', {
        key,
        value,
        ...options,
      });
      return data;
    },

    // Delete a secret
    delete: async (key: string): Promise<{ success: boolean; message: string }> => {
      const { data } = await apiClient.delete(`/admin/secrets/${key}`);
      return data;
    },

    // Test a secret (verify it works)
    test: async (key: string): Promise<{
      success: boolean;
      message: string;
      details?: Record<string, unknown>;
    }> => {
      const { data } = await apiClient.post(`/admin/secrets/${key}/test`);
      return data;
    },

    // Get audit log
    getAuditLog: async (options?: {
      secretKey?: string;
      limit?: number;
      offset?: number;
    }): Promise<{
      entries: Array<{
        action: string;
        secretKey: string;
        actorType: string;
        ipAddress?: string;
        createdAt: string;
      }>;
      total: number;
    }> => {
      const params = new URLSearchParams();
      if (options?.secretKey) params.set('secretKey', options.secretKey);
      if (options?.limit) params.set('limit', options.limit.toString());
      if (options?.offset) params.set('offset', options.offset.toString());
      const queryString = params.toString();
      const { data } = await apiClient.get(`/admin/secrets/audit${queryString ? `?${queryString}` : ''}`);
      return data;
    },
  },

  // Admin Audit Logs
  audit: {
    list: async (params?: {
      action?: string;
      resourceType?: string;
      actorEmail?: string;
      limit?: number;
      offset?: number;
    }): Promise<{
      entries: Array<{
        id: string;
        action: string;
        actorId?: string;
        actorEmail?: string;
        resourceType?: string;
        resourceId?: string;
        details: Record<string, unknown>;
        ipAddress?: string;
        createdAt: string;
      }>;
      total: number;
    }> => {
      const queryParams = new URLSearchParams();
      if (params?.action) queryParams.set('action', params.action);
      if (params?.resourceType) queryParams.set('resourceType', params.resourceType);
      if (params?.actorEmail) queryParams.set('actorEmail', params.actorEmail);
      if (params?.limit) queryParams.set('limit', params.limit.toString());
      if (params?.offset) queryParams.set('offset', params.offset.toString());
      const qs = queryParams.toString();
      const { data } = await apiClient.get(`/admin/audit${qs ? `?${qs}` : ''}`);
      return data;
    },
  },

  // Platform Stats
  stats: {
    getPlatformStats: async (): Promise<{
      totalVerifications: number;
      todayVerifications: number;
      avgLatencyMs: number;
      activeTenants: number;
      totalTenants: number;
      activeWorkflows: number;
      activeProviders: number;
    }> => {
      const { data } = await apiClient.get('/admin/stats/platform');
      return data;
    },

    getProviderUsage: async (days: number = 30): Promise<Array<{
      providerCode: string;
      providerName: string;
      totalChecks: number;
      successCount: number;
      failureCount: number;
      avgLatencyMs: number;
    }>> => {
      const { data } = await apiClient.get(`/admin/stats/provider-usage?days=${days}`);
      return data;
    },

    getSystemHealth: async (): Promise<Array<{
      service: string;
      status: 'healthy' | 'unhealthy' | 'unknown';
      latencyMs?: number;
    }>> => {
      const { data } = await apiClient.get('/admin/stats/health');
      return data;
    },
  },
};
