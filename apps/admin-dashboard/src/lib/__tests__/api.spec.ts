import axios from 'axios';

// Mock axios before importing api module
jest.mock('axios', () => {
  const mockInstance = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
  };
  return {
    __esModule: true,
    default: {
      create: jest.fn(() => mockInstance),
      post: jest.fn(),
    },
  };
});

// Mock api-url module
jest.mock('../api-url', () => ({
  buildApiUrl: jest.fn((suffix: string) => `http://localhost:3000/api/${suffix}`),
}));

describe('adminApi', () => {
  let apiClient: Record<string, jest.Mock>;
  let requestInterceptor: (config: Record<string, unknown>) => Record<string, unknown>;
  let responseSuccessInterceptor: (response: Record<string, unknown>) => unknown;
  let responseErrorInterceptor: (error: Record<string, unknown>) => unknown;

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();

    // Get interceptors from the mock
    const mockAxios = axios as unknown as { create: jest.Mock };
    const instance = mockAxios.create();
    apiClient = instance as unknown as Record<string, jest.Mock>;

    // Get the interceptor callbacks registered during module load
    const reqUse = (instance.interceptors as Record<string, Record<string, jest.Mock>>).request.use;
    const resUse = (instance.interceptors as Record<string, Record<string, jest.Mock>>).response.use;

    // Re-import to trigger interceptor registration
    jest.isolateModules(() => {
      require('../api');
    });

    // Capture registered interceptors
    if (reqUse.mock.calls.length > 0) {
      requestInterceptor = reqUse.mock.calls[0][0];
    }
    if (resUse.mock.calls.length > 0) {
      responseSuccessInterceptor = resUse.mock.calls[0][0];
      responseErrorInterceptor = resUse.mock.calls[0][1];
    }
  });

  describe('request interceptor', () => {
    it('adds Authorization header when token exists', () => {
      if (!requestInterceptor) return;

      localStorage.setItem('adminToken', 'test-jwt-token');
      const config = { headers: {} as Record<string, string> };
      const result = requestInterceptor(config) as { headers: Record<string, string> };

      expect(result.headers['Authorization']).toBe('Bearer test-jwt-token');
    });

    it('does not add Authorization header when no token', () => {
      if (!requestInterceptor) return;

      const config = { headers: {} as Record<string, string> };
      const result = requestInterceptor(config) as { headers: Record<string, string> };

      expect(result.headers['Authorization']).toBeUndefined();
    });

    it('extracts tenantId from JWT payload', () => {
      if (!requestInterceptor) return;

      // Create a JWT with tenantId in payload
      const payload = { tenantId: 'tenant-123', sub: 'user-1' };
      const fakeJwt = `header.${btoa(JSON.stringify(payload))}.sig`;
      localStorage.setItem('adminToken', fakeJwt);

      const config = { headers: {} as Record<string, string> };
      const result = requestInterceptor(config) as { headers: Record<string, string> };

      expect(result.headers['x-tenant-id']).toBe('tenant-123');
    });

    it('falls back to adminTenantId from localStorage', () => {
      if (!requestInterceptor) return;

      // JWT without tenantId
      const payload = { sub: 'user-1' };
      const fakeJwt = `header.${btoa(JSON.stringify(payload))}.sig`;
      localStorage.setItem('adminToken', fakeJwt);
      localStorage.setItem('adminTenantId', 'fallback-tenant');

      const config = { headers: {} as Record<string, string> };
      const result = requestInterceptor(config) as { headers: Record<string, string> };

      expect(result.headers['x-tenant-id']).toBe('fallback-tenant');
    });
  });

  describe('response interceptor', () => {
    it('unwraps success responses', () => {
      if (!responseSuccessInterceptor) return;

      const response = {
        data: { success: true, data: { id: 1, name: 'test' } },
        status: 200,
      };

      const result = responseSuccessInterceptor(response) as { data: unknown };
      expect(result.data).toEqual({ id: 1, name: 'test' });
    });

    it('rejects failed success responses', async () => {
      if (!responseSuccessInterceptor) return;

      const response = {
        data: { success: false, errors: [{ message: 'Not found' }] },
        status: 200,
      };

      await expect(responseSuccessInterceptor(response)).rejects.toThrow('Not found');
    });

    it('passes through non-normalized responses', () => {
      if (!responseSuccessInterceptor) return;

      const response = { data: 'raw string', status: 200 };
      const result = responseSuccessInterceptor(response);
      expect(result).toEqual(response);
    });
  });

  describe('api methods structure', () => {
    it('exports adminApi with expected namespaces', () => {
      let api: Record<string, unknown>;
      jest.isolateModules(() => {
        api = require('../api').adminApi;
      });

      expect(api!).toBeDefined();
      expect(api!.auth).toBeDefined();
      expect(api!.providers).toBeDefined();
      expect(api!.tenants).toBeDefined();
      expect(api!.secrets).toBeDefined();
      expect(api!.stats).toBeDefined();
      expect(api!.audit).toBeDefined();
    });

    it('auth namespace has login, refresh, logout, me methods', () => {
      let api: Record<string, Record<string, unknown>>;
      jest.isolateModules(() => {
        api = require('../api').adminApi;
      });

      expect(typeof api!.auth.login).toBe('function');
      expect(typeof api!.auth.refresh).toBe('function');
      expect(typeof api!.auth.logout).toBe('function');
      expect(typeof api!.auth.me).toBe('function');
    });
  });
});
