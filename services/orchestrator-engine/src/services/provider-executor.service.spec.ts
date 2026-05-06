import axios from 'axios';
import { ProviderExecutorService, ProviderCheckRequest } from './provider-executor.service';

jest.mock('axios');

const mockAxios = axios as jest.Mocked<typeof axios>;

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

function makeRequest(overrides: Partial<ProviderCheckRequest> = {}): ProviderCheckRequest {
  return {
    tenantId: 'tenant-001',
    providerCode: 'equifax',
    checkType: 'credit_check',
    input: { firstName: 'John', lastName: 'Doe', ssn: '123-45-6789' },
    timeout: 30,
    ...overrides,
  };
}

describe('ProviderExecutorService', () => {
  let service: ProviderExecutorService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ProviderExecutorService();
  });

  // ==========================================================================
  // executeCheck()
  // ==========================================================================

  describe('executeCheck()', () => {
    it('should return gateway result when gateway succeeds', async () => {
      mockAxios.post.mockResolvedValue({
        data: {
          data: {
            status: 'success',
            resultCode: 'CREDIT_REPORT_RETRIEVED',
            data: { creditScore: 720 },
          },
        },
      });

      const result = await service.executeCheck(makeRequest());

      expect(result.status).toBe('success');
      expect(result.resultCode).toBe('CREDIT_REPORT_RETRIEVED');
      expect(result.data).toEqual({ creditScore: 720 });
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(mockAxios.post).toHaveBeenCalledTimes(1);
    });

    it('should fall back to mock response when gateway returns ADAPTER_NOT_FOUND', async () => {
      // Gateway returns 404 -> callProviderGateway returns ADAPTER_NOT_FOUND
      const error404: any = new Error('Not Found');
      error404.response = { status: 404 };
      mockAxios.post.mockRejectedValue(error404);

      const result = await service.executeCheck(makeRequest({
        input: { firstName: 'John', lastName: 'Doe' },
      }));

      // Should get the mock equifax response (John -> high credit score)
      expect(result.status).toBe('success');
      expect(result.resultCode).toBe('CREDIT_REPORT_RETRIEVED');
      expect(result.data.creditScore).toBe(720);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('should return error result when both gateway and mock fail', async () => {
      // Gateway throws a non-404 error
      const networkError = new Error('ECONNREFUSED');
      mockAxios.post.mockRejectedValue(networkError);

      const result = await service.executeCheck(makeRequest({
        providerCode: 'equifax', // gateway error gets re-thrown, caught by outer catch
      }));

      expect(result.status).toBe('error');
      expect(result.resultCode).toBe('PROVIDER_ERROR');
      expect(result.resultMessage).toContain('ECONNREFUSED');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('should track latency in all results', async () => {
      mockAxios.post.mockResolvedValue({
        data: { data: { status: 'success', resultCode: 'OK', data: {} } },
      });

      const result = await service.executeCheck(makeRequest());

      expect(typeof result.latencyMs).toBe('number');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  // ==========================================================================
  // callProviderGateway (private)
  // ==========================================================================

  describe('callProviderGateway()', () => {
    const callGateway = (request: ProviderCheckRequest) =>
      (service as any).callProviderGateway(request);

    it('should POST to correct URL with correct headers', async () => {
      mockAxios.post.mockResolvedValue({
        data: { data: { status: 'success', resultCode: 'OK', data: {} } },
      });

      await callGateway(makeRequest());

      expect(mockAxios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/internal/execute'),
        expect.objectContaining({
          tenantId: 'tenant-001',
          providerCode: 'equifax',
          operation: 'credit_check',
          input: expect.objectContaining({ firstName: 'John' }),
          isByok: false,
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            'x-tenant-id': 'tenant-001',
            'x-internal-secret': 'test-internal-secret',
          }),
        }),
      );
    });

    it('should convert timeout from seconds to milliseconds when < 1000', async () => {
      mockAxios.post.mockResolvedValue({
        data: { data: { status: 'success', resultCode: 'OK', data: {} } },
      });

      await callGateway(makeRequest({ timeout: 30 }));

      const callArgs = mockAxios.post.mock.calls[0][2];
      expect(callArgs!.timeout).toBe(30000); // 30s * 1000
    });

    it('should return ADAPTER_NOT_FOUND on 404 response', async () => {
      const error404: any = new Error('Not Found');
      error404.response = { status: 404 };
      mockAxios.post.mockRejectedValue(error404);

      const result = await callGateway(makeRequest());

      expect(result.status).toBe('error');
      expect(result.resultCode).toBe('ADAPTER_NOT_FOUND');
    });

    it('should throw on non-404 errors', async () => {
      const serverError: any = new Error('Internal Server Error');
      serverError.response = { status: 500 };
      mockAxios.post.mockRejectedValue(serverError);

      await expect(callGateway(makeRequest())).rejects.toThrow('Internal Server Error');
    });
  });

  // ==========================================================================
  // Mock provider responses (private)
  // ==========================================================================

  describe('mockProviderResponse()', () => {
    const mockResponse = (request: ProviderCheckRequest) =>
      (service as any).mockProviderResponse(request);

    // --- Equifax ---

    describe('Equifax', () => {
      it('should return high credit score for firstName=John', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'equifax',
          checkType: 'credit_check',
          input: { firstName: 'John', lastName: 'Doe' },
        }));

        expect(result.status).toBe('success');
        expect(result.resultCode).toBe('CREDIT_REPORT_RETRIEVED');
        expect(result.data.creditScore).toBe(720);
      });

      it('should return low credit score for firstName=Jane', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'equifax',
          checkType: 'credit_check',
          input: { firstName: 'Jane', lastName: 'Doe' },
        }));

        expect(result.data.creditScore).toBe(480);
        expect(result.data.delinquentAccounts).toBe(2);
      });

      it('should return identity check result', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'equifax',
          checkType: 'identity_check',
          input: { firstName: 'John', lastName: 'Doe' },
        }));

        expect(result.resultCode).toBe('IDENTITY_VERIFIED');
        expect(result.data.identityMatch).toBe(true);
        expect(result.data.confidenceScore).toBe(0.95);
      });
    });

    // --- Veriff ---

    describe('Veriff', () => {
      it('should return verified for normal names', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'veriff',
          checkType: 'document_verification',
          input: { firstName: 'John' },
        }));

        expect(result.resultCode).toBe('IDENTITY_VERIFIED');
        expect(result.data.verified).toBe(true);
        expect(result.data.faceMatchScore).toBe(92);
      });

      it('should return failed verification for firstName=fraud', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'veriff',
          checkType: 'document_verification',
          input: { firstName: 'fraud' },
        }));

        expect(result.resultCode).toBe('VERIFICATION_FAILED');
        expect(result.data.verified).toBe(false);
        expect(result.data.tamperingDetected).toBe(true);
        expect(result.data.faceMatchScore).toBe(45);
      });
    });

    // --- OFAC ---

    describe('OFAC', () => {
      it('should return match for lastName=testdeny', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'ofac',
          checkType: 'aml_screening',
          input: { firstName: 'John', lastName: 'testdeny' },
        }));

        expect(result.resultCode).toBe('POTENTIAL_MATCH');
        expect(result.data.watchlistMatch).toBe(true);
        expect(result.data.matchScore).toBe(0.98);
        expect(result.data.matchedLists).toContain('OFAC-SDN');
      });

      it('should return no match for clean names', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'ofac',
          checkType: 'aml_screening',
          input: { firstName: 'John', lastName: 'Smith' },
        }));

        expect(result.resultCode).toBe('NO_MATCHES');
        expect(result.data.watchlistMatch).toBe(false);
        expect(result.data.matchScore).toBe(0);
      });
    });

    // --- Unknown provider ---

    describe('Unknown provider', () => {
      it('should return UNKNOWN_PROVIDER error', async () => {
        const result = await mockResponse(makeRequest({
          providerCode: 'nonexistent_provider',
          checkType: 'some_check',
          input: {},
        }));

        expect(result.status).toBe('error');
        expect(result.resultCode).toBe('UNKNOWN_PROVIDER');
        expect(result.resultMessage).toContain('nonexistent_provider');
      });
    });
  });

  // ==========================================================================
  // BYOK support
  // ==========================================================================

  describe('BYOK request fields', () => {
    it('should pass isByok and providerConfigId to gateway', async () => {
      mockAxios.post.mockResolvedValue({
        data: { data: { status: 'success', resultCode: 'OK', data: {} } },
      });

      await service.executeCheck(makeRequest({
        isByok: true,
        providerConfigId: 'cfg-123',
      }));

      expect(mockAxios.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          isByok: true,
          providerConfigId: 'cfg-123',
        }),
        expect.any(Object),
      );
    });
  });

  // ==========================================================================
  // Timeout handling
  // ==========================================================================

  describe('timeout handling', () => {
    it('should use 30000ms default when no timeout specified', async () => {
      mockAxios.post.mockResolvedValue({
        data: { data: { status: 'success', resultCode: 'OK', data: {} } },
      });

      await (service as any).callProviderGateway(makeRequest({ timeout: undefined }));

      const config = mockAxios.post.mock.calls[0][2];
      expect(config!.timeout).toBe(30000);
    });

    it('should pass large timeout values as-is (>= 1000)', async () => {
      mockAxios.post.mockResolvedValue({
        data: { data: { status: 'success', resultCode: 'OK', data: {} } },
      });

      await (service as any).callProviderGateway(makeRequest({ timeout: 5000 }));

      const config = mockAxios.post.mock.calls[0][2];
      expect(config!.timeout).toBe(5000);
    });
  });
});
