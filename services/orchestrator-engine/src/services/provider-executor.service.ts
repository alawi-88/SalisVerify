import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

export interface ProviderCheckRequest {
  tenantId: string;
  providerCode: string;
  checkType: string;
  input: Record<string, unknown>;
  timeout?: number;
  // BYOK support - when these are provided, use the tenant's own credentials
  isByok?: boolean;
  providerConfigId?: string;
}

export interface ProviderCheckResult {
  status: 'success' | 'error' | 'pending';
  resultCode: string;
  resultMessage?: string;
  data: Record<string, unknown>;
  latencyMs: number;
}

@Injectable()
export class ProviderExecutorService {
  private readonly logger = new Logger(ProviderExecutorService.name);
  private readonly providerGatewayUrl: string;

  constructor() {
    this.providerGatewayUrl = process.env.PROVIDER_GATEWAY_URL || 'http://localhost:3011';
  }

  /**
   * Execute a provider check via the Provider Gateway
   */
  async executeCheck(request: ProviderCheckRequest): Promise<ProviderCheckResult> {
    const startTime = Date.now();

    try {
      this.logger.debug({
        message: 'Executing provider check',
        providerCode: request.providerCode,
        checkType: request.checkType,
      });

      // First try the Provider Gateway for dynamic/configurable providers
      const gatewayResult = await this.callProviderGateway(request);

      if (gatewayResult.status !== 'error' || gatewayResult.resultCode !== 'ADAPTER_NOT_FOUND') {
        const latencyMs = Date.now() - startTime;
        this.logger.log({
          message: 'Provider check completed via gateway',
          providerCode: request.providerCode,
          checkType: request.checkType,
          status: gatewayResult.status,
          latencyMs,
        });
        return { ...gatewayResult, latencyMs };
      }

      // Fall back to mock responses for legacy/test providers
      const result = await this.mockProviderResponse(request);
      const latencyMs = Date.now() - startTime;

      this.logger.log({
        message: 'Provider check completed via mock',
        providerCode: request.providerCode,
        checkType: request.checkType,
        status: result.status,
        latencyMs,
      });

      return {
        ...result,
        latencyMs,
      };

    } catch (error: any) {
      const latencyMs = Date.now() - startTime;

      this.logger.error({
        message: 'Provider check failed',
        providerCode: request.providerCode,
        checkType: request.checkType,
        error: error.message,
        latencyMs,
      });

      return {
        status: 'error',
        resultCode: 'PROVIDER_ERROR',
        resultMessage: error.message,
        data: {},
        latencyMs,
      };
    }
  }

  /**
   * Call the Provider Gateway to execute a check
   */
  private async callProviderGateway(request: ProviderCheckRequest): Promise<Omit<ProviderCheckResult, 'latencyMs'>> {
    try {
      const response = await axios.post(
        `${this.providerGatewayUrl}/api/v1/internal/execute`,
        {
          tenantId: request.tenantId,
          providerCode: request.providerCode,
          operation: request.checkType,
          input: request.input,
          // Use BYOK credentials when provided
          isByok: request.isByok ?? false,
          providerConfigId: request.providerConfigId,
        },
        {
          // Timeout: if provided as seconds (< 1000), convert to ms, otherwise use as-is
          timeout: request.timeout
            ? (request.timeout < 1000 ? request.timeout * 1000 : request.timeout)
            : 30000,
          headers: {
            'Content-Type': 'application/json',
            'x-tenant-id': request.tenantId,
            'x-internal-secret': process.env.INTERNAL_SERVICE_SECRET || '',
          },
        }
      );

      const result = response.data.data || response.data;
      return {
        status: result.status || 'success',
        resultCode: result.resultCode || 'SUCCESS',
        resultMessage: result.resultMessage,
        data: result.data || result,
      };
    } catch (error: any) {
      if (error.response?.status === 404) {
        return {
          status: 'error',
          resultCode: 'ADAPTER_NOT_FOUND',
          resultMessage: `No adapter found for provider: ${request.providerCode}`,
          data: {},
        };
      }

      throw error;
    }
  }

  /**
   * Mock provider responses for testing
   * Uses deterministic logic based on input for predictable test results:
   *
   * TEST SCENARIOS:
   * - firstName="John" → High credit score (720), approved
   * - firstName="Jane" → Low credit score (480), denied
   * - firstName="Bob" → Medium credit score (650), may need review
   * - lastName="Testdeny" → AML watchlist match, review required
   * - businessName contains "International" → Potential AML match
   */
  private async mockProviderResponse(request: ProviderCheckRequest): Promise<Omit<ProviderCheckResult, 'latencyMs'>> {
    // Simulate network latency
    await new Promise(resolve => setTimeout(resolve, 100 + Math.random() * 200));

    const { providerCode, checkType, input } = request;

    switch (providerCode) {
      case 'equifax':
        return this.mockEquifaxResponse(checkType, input);
      case 'experian':
        return this.mockExperianResponse(checkType, input);
      case 'veriff':
        return this.mockVeriffResponse(checkType, input);
      case 'ofac':
        return this.mockOfacResponse(checkType, input);
      case 'transunion':
        return this.mockTransunionResponse(checkType, input);
      default:
        return {
          status: 'error',
          resultCode: 'UNKNOWN_PROVIDER',
          resultMessage: `Unknown provider: ${providerCode}`,
          data: {},
        };
    }
  }

  private mockEquifaxResponse(checkType: string, input: Record<string, unknown>): Omit<ProviderCheckResult, 'latencyMs'> {
    const firstName = String(input.firstName || '').toLowerCase();
    const lastName = String(input.lastName || '').toLowerCase();

    // Deterministic credit scores based on test names
    let creditScore: number;
    let identityMatch = true;

    if (firstName === 'john' || firstName === 'approved') {
      creditScore = 720; // High score - should approve
    } else if (firstName === 'jane' || firstName === 'denied') {
      creditScore = 480; // Low score - should deny
    } else if (firstName === 'bob' || firstName === 'review') {
      creditScore = 620; // Medium score - may need review
    } else if (firstName === 'alice') {
      creditScore = 680; // Decent score
    } else {
      // Default: generate based on name length
      const seed = (firstName.length + lastName.length) * 17;
      creditScore = 550 + (seed % 200);
    }

    // Identity check response
    if (checkType === 'identity_check') {
      identityMatch = firstName !== 'mismatch' && lastName !== 'fake';

      return {
        status: 'success',
        resultCode: identityMatch ? 'IDENTITY_VERIFIED' : 'IDENTITY_MISMATCH',
        data: {
          identityMatch,
          nameMatch: identityMatch,
          dobMatch: identityMatch,
          ssnMatch: identityMatch,
          addressMatch: firstName !== 'moved',
          confidenceScore: identityMatch ? 0.95 : 0.45,
        },
      };
    }

    // Credit report response
    return {
      status: 'success',
      resultCode: 'CREDIT_REPORT_RETRIEVED',
      data: {
        creditScore,
        scoreModel: 'FICO Score 8',
        tradelines: Math.floor(creditScore / 80),
        delinquentAccounts: creditScore < 600 ? 2 : 0,
        publicRecords: creditScore < 550 ? 1 : 0,
        inquiries: 3,
        oldestAccount: '2015-06-01',
        utilization: creditScore > 700 ? 15 : creditScore > 600 ? 35 : 65,
      },
    };
  }

  private mockExperianResponse(checkType: string, input: Record<string, unknown>): Omit<ProviderCheckResult, 'latencyMs'> {
    const businessName = String(input.businessName || '').toLowerCase();
    const ein = String(input.ein || '');

    // Business credit check
    let businessCreditScore: number;
    let riskClass: string;

    if (businessName.includes('acme') || businessName.includes('test')) {
      businessCreditScore = 75; // Good business credit
      riskClass = 'Low';
    } else if (businessName.includes('risky') || businessName.includes('bad')) {
      businessCreditScore = 35;
      riskClass = 'High';
    } else {
      businessCreditScore = 55 + (ein.length % 30);
      riskClass = businessCreditScore > 60 ? 'Medium' : 'High';
    }

    return {
      status: 'success',
      resultCode: 'BUSINESS_CREDIT_RETRIEVED',
      data: {
        businessCreditScore,
        riskClass,
        yearsInBusiness: 5 + (businessName.length % 15),
        annualRevenue: businessCreditScore * 50000,
        employeeCount: businessCreditScore * 2,
        bankruptcies: riskClass === 'High' ? 1 : 0,
        liens: riskClass === 'High' ? 2 : 0,
      },
    };
  }

  private mockVeriffResponse(checkType: string, input: Record<string, unknown>): Omit<ProviderCheckResult, 'latencyMs'> {
    const firstName = String(input.firstName || '').toLowerCase();

    // Deterministic document verification
    let verified = true;
    let faceMatchScore = 92;

    if (firstName === 'fake' || firstName === 'fraud') {
      verified = false;
      faceMatchScore = 45;
    } else if (firstName === 'blur') {
      verified = false;
      faceMatchScore = 60;
    }

    return {
      status: 'success',
      resultCode: verified ? 'IDENTITY_VERIFIED' : 'VERIFICATION_FAILED',
      data: {
        verified,
        documentType: 'drivers_license',
        documentValid: verified,
        documentExpired: false,
        faceMatch: faceMatchScore >= 80,
        faceMatchScore,
        livenessCheck: verified,
        tamperingDetected: firstName === 'fraud',
      },
    };
  }

  private mockOfacResponse(checkType: string, input: Record<string, unknown>): Omit<ProviderCheckResult, 'latencyMs'> {
    const firstName = String(input.firstName || '').toLowerCase();
    const lastName = String(input.lastName || '').toLowerCase();
    const businessName = String(input.businessName || '').toLowerCase();

    // Deterministic AML matching for testing
    let watchlistMatch = false;
    let pepMatch = false;
    let matchedLists: string[] = [];
    let matchScore = 0;

    // Test cases for AML matches
    if (lastName === 'testdeny' || firstName === 'blocked' || firstName === 'sanctioned') {
      watchlistMatch = true;
      matchScore = 0.98;
      matchedLists = ['OFAC-SDN', 'UN-Sanctions'];
    } else if (lastName === 'testpep' || firstName === 'politician') {
      pepMatch = true;
      matchScore = 0.85;
      matchedLists = ['PEP-Database'];
    } else if (businessName.includes('international trading') || businessName.includes('offshore')) {
      watchlistMatch = true;
      matchScore = 0.75;
      matchedLists = ['OFAC-SDN'];
    }

    return {
      status: 'success',
      resultCode: watchlistMatch || pepMatch ? 'POTENTIAL_MATCH' : 'NO_MATCHES',
      data: {
        watchlistMatch,
        pepMatch,
        matchScore,
        matchedLists,
        screenedName: input.firstName ? `${input.firstName} ${input.lastName}` : businessName,
        screeningDate: new Date().toISOString(),
        adverseMedia: false,
      },
    };
  }

  private mockTransunionResponse(checkType: string, input: Record<string, unknown>): Omit<ProviderCheckResult, 'latencyMs'> {
    const firstName = String(input.firstName || '').toLowerCase();
    const ssn = String(input.ssn || '');

    // Similar logic to Equifax but slightly different scores
    let creditScore: number;
    let fraudAlert = false;

    if (firstName === 'john' || firstName === 'approved') {
      creditScore = 715;
    } else if (firstName === 'jane' || firstName === 'denied') {
      creditScore = 490;
    } else if (firstName === 'fraud') {
      creditScore = 600;
      fraudAlert = true;
    } else {
      const seed = ssn.replace(/\D/g, '').length * 23;
      creditScore = 540 + (seed % 210);
    }

    return {
      status: 'success',
      resultCode: 'CREDIT_REPORT_RETRIEVED',
      data: {
        creditScore,
        fraudAlert,
        creditFreeze: false,
        recentInquiries: 2,
        newAccountsLast90Days: creditScore < 600 ? 3 : 0,
      },
    };
  }
}
