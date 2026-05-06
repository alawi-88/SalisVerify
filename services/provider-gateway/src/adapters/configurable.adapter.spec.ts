import axios from 'axios';
import { ConfigurableAdapter, ProviderApiConfig } from './configurable.adapter';
import { NormalizedInput, NormalizedOutput } from './base.adapter';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

function createTestConfig(overrides: Partial<ProviderApiConfig> = {}): ProviderApiConfig {
  return {
    providerCode: 'test_provider',
    providerName: 'Test Provider',
    baseUrl: 'https://api.test.com',
    auth: {
      type: 'api_key',
      location: 'header',
      keyName: 'X-API-Key',
    },
    checkTypes: {
      identity_check: {
        method: 'POST',
        path: '/verify',
        bodyTemplate: { id: '{{ssn}}' },
        fieldMappings: [
          { source: 'data.name', target: 'fullName' },
          { source: 'data.verified', target: 'isVerified', transform: 'boolean' },
        ],
      },
    },
    ...overrides,
  };
}

describe('ConfigurableAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should set providerCode and supportedOperations', () => {
      const adapter = new ConfigurableAdapter(createTestConfig());
      expect(adapter.providerCode).toBe('test_provider');
      expect(adapter.supportedOperations).toEqual(['identity_check']);
    });
  });

  describe('validateCredentials', () => {
    it('should validate api_key credentials', async () => {
      const adapter = new ConfigurableAdapter(createTestConfig());
      expect(await adapter.validateCredentials({ api_key: 'test-key' })).toBe(true);
      expect(await adapter.validateCredentials({})).toBe(false);
    });

    it('should validate bearer credentials', async () => {
      const adapter = new ConfigurableAdapter(
        createTestConfig({ auth: { type: 'bearer', location: 'header', keyName: 'Authorization' } }),
      );
      expect(await adapter.validateCredentials({ token: 'test-token' })).toBe(true);
      expect(await adapter.validateCredentials({ api_key: 'key' })).toBe(true);
      expect(await adapter.validateCredentials({})).toBe(false);
    });

    it('should validate basic credentials', async () => {
      const adapter = new ConfigurableAdapter(
        createTestConfig({ auth: { type: 'basic', location: 'header', keyName: 'Authorization' } }),
      );
      expect(await adapter.validateCredentials({ username: 'user', password: 'pass' })).toBe(true);
      expect(await adapter.validateCredentials({ username: 'user' })).toBe(false);
    });
  });

  describe('execute', () => {
    it('should return error for unsupported operation', async () => {
      const adapter = new ConfigurableAdapter(createTestConfig());
      const result = await adapter.execute('unknown_op', {} as NormalizedInput, { api_key: 'key' }, {});
      expect(result.status).toBe('error');
      expect(result.resultCode).toBe('UNSUPPORTED_OPERATION');
    });

    it('should execute a successful request and transform response', async () => {
      mockedAxios.request.mockResolvedValue({
        data: { data: { name: 'Ahmed', verified: true } },
      });

      const adapter = new ConfigurableAdapter(createTestConfig());
      const result = await adapter.execute(
        'identity_check',
        { ssn: '1234567890' } as NormalizedInput,
        { api_key: 'test-key' },
        {},
      );

      expect(result.status).toBe('success');
      expect(result.data?.fullName).toBe('Ahmed');
      expect(result.data?.isVerified).toBe(true);
    });

    it('should handle 401 errors', async () => {
      const error = Object.assign(new Error('Unauthorized'), {
        isAxiosError: true,
        response: { status: 401, data: { message: 'Invalid API key' } },
        config: { url: 'https://api.test.com/verify' },
      });
      mockedAxios.request.mockRejectedValue(error);
      mockedAxios.isAxiosError.mockReturnValue(true);

      const adapter = new ConfigurableAdapter(createTestConfig());
      const result = await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'bad-key' }, {});
      expect(result.status).toBe('error');
      expect(result.resultCode).toBe('AUTH_FAILED');
    });

    it('should handle 429 rate limit errors', async () => {
      const error = Object.assign(new Error('Too Many Requests'), {
        isAxiosError: true,
        response: { status: 429, data: {} },
        config: { url: 'https://api.test.com/verify' },
      });
      mockedAxios.request.mockRejectedValue(error);
      mockedAxios.isAxiosError.mockReturnValue(true);

      const adapter = new ConfigurableAdapter(createTestConfig());
      const result = await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'key' }, {});
      expect(result.status).toBe('error');
      expect(result.resultCode).toBe('RATE_LIMITED');
    });
  });

  describe('retry logic', () => {
    it('should retry on 500 errors with configured attempts', async () => {
      const error = Object.assign(new Error('Server Error'), {
        isAxiosError: true,
        response: { status: 500, data: { message: 'Internal error' } },
        config: { url: 'https://api.test.com/verify' },
      });
      mockedAxios.request.mockRejectedValue(error);
      mockedAxios.isAxiosError.mockReturnValue(true);

      const config = createTestConfig({ retry: { maxAttempts: 2, delayMs: 10, backoffMultiplier: 1 } });
      const adapter = new ConfigurableAdapter(config);
      await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'key' }, {});

      expect(mockedAxios.request).toHaveBeenCalledTimes(2);
    });

    it('should not retry on 4xx errors', async () => {
      const error = Object.assign(new Error('Bad Request'), {
        isAxiosError: true,
        response: { status: 400, data: { message: 'Bad request' } },
        config: { url: 'https://api.test.com/verify' },
      });
      mockedAxios.request.mockRejectedValue(error);
      mockedAxios.isAxiosError.mockReturnValue(true);

      const config = createTestConfig({ retry: { maxAttempts: 3, delayMs: 10 } });
      const adapter = new ConfigurableAdapter(config);
      await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'key' }, {});

      expect(mockedAxios.request).toHaveBeenCalledTimes(1);
    });

    it('should succeed on retry after transient failure', async () => {
      const error = Object.assign(new Error('Service Unavailable'), {
        isAxiosError: true,
        response: { status: 503, data: { message: 'Service unavailable' } },
        config: { url: 'https://api.test.com/verify' },
      });
      mockedAxios.request
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce({ data: { data: { name: 'Test', verified: true } } });
      mockedAxios.isAxiosError.mockReturnValue(true);

      const config = createTestConfig({ retry: { maxAttempts: 3, delayMs: 10, backoffMultiplier: 1 } });
      const adapter = new ConfigurableAdapter(config);
      const result = await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'key' }, {});

      expect(result.status).toBe('success');
      expect(mockedAxios.request).toHaveBeenCalledTimes(2);
    });
  });

  describe('circuit breaker', () => {
    it('should open circuit after threshold failures', async () => {
      const error = Object.assign(new Error('Server Error'), {
        isAxiosError: true,
        response: { status: 500, data: { message: 'Server error' } },
        config: { url: 'https://api.test.com/verify' },
      });
      mockedAxios.request.mockRejectedValue(error);
      mockedAxios.isAxiosError.mockReturnValue(true);

      // Use unique provider code to isolate this test
      const config = createTestConfig({
        providerCode: 'circuit_test_' + Date.now(),
        retry: { maxAttempts: 1, delayMs: 10 },
      });
      const adapter = new ConfigurableAdapter(config);

      // Make 5 failing requests (threshold)
      for (let i = 0; i < 5; i++) {
        await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'key' }, {});
      }

      // 6th request should be blocked by circuit breaker
      mockedAxios.request.mockClear();
      const result = await adapter.execute('identity_check', {} as NormalizedInput, { api_key: 'key' }, {});
      expect(result.status).toBe('error');
      expect(result.resultCode).toBe('CIRCUIT_OPEN');
      expect(mockedAxios.request).not.toHaveBeenCalled();
    });
  });

  describe('response transformation', () => {
    it('should handle responsePath', async () => {
      mockedAxios.request.mockResolvedValue({
        data: { result: { payload: { name: 'Test' } } },
      });

      const config = createTestConfig({
        checkTypes: {
          deep_check: {
            method: 'GET',
            path: '/deep',
            responsePath: 'result.payload',
            fieldMappings: [{ source: 'name', target: 'fullName' }],
          },
        },
      });
      const adapter = new ConfigurableAdapter(config);
      const result = await adapter.execute('deep_check', {} as NormalizedInput, { api_key: 'key' }, {});

      expect(result.status).toBe('success');
      expect(result.data?.fullName).toBe('Test');
    });

    it('should apply field transforms', async () => {
      mockedAxios.request.mockResolvedValue({
        data: { score: '85.7', active: 1, name: 'test' },
      });

      const config = createTestConfig({
        checkTypes: {
          transform_check: {
            method: 'GET',
            path: '/transform',
            fieldMappings: [
              { source: 'score', target: 'score', transform: 'number' },
              { source: 'active', target: 'isActive', transform: 'boolean' },
              { source: 'name', target: 'name', transform: 'uppercase' },
            ],
          },
        },
      });
      const adapter = new ConfigurableAdapter(config);
      const result = await adapter.execute('transform_check', {} as NormalizedInput, { api_key: 'key' }, {});

      expect(result.data?.score).toBe(85.7);
      expect(result.data?.isActive).toBe(true);
      expect(result.data?.name).toBe('TEST');
    });

    it('should return raw response when no fieldMappings', async () => {
      mockedAxios.request.mockResolvedValue({
        data: { custom: 'response', nested: { value: 42 } },
      });

      const config = createTestConfig({
        checkTypes: {
          raw_check: {
            method: 'GET',
            path: '/raw',
            fieldMappings: [],
          },
        },
      });
      const adapter = new ConfigurableAdapter(config);
      const result = await adapter.execute('raw_check', {} as NormalizedInput, { api_key: 'key' }, {});

      expect(result.status).toBe('success');
      expect(result.data?.custom).toBe('response');
    });
  });
});
