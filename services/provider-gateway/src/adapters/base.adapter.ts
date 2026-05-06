export interface ProviderCredentials { [key: string]: string; }
export interface ProviderConfig { [key: string]: unknown; }
export interface NormalizedInput { firstName?: string; lastName?: string; ssn?: string; dateOfBirth?: string; email?: string; address?: { street: string; city: string; state: string; zip: string; country: string; }; }
export interface NormalizedOutput { status: 'success' | 'error' | 'pending'; resultCode: string; resultMessage?: string; data: Record<string, unknown>; }
export interface HealthStatus { healthy: boolean; latencyMs: number; message?: string; lastChecked: Date; }

export interface IProviderAdapter {
  readonly providerCode: string;
  readonly supportedOperations: string[];
  validateCredentials(credentials: ProviderCredentials): Promise<boolean>;
  testConnection(credentials: ProviderCredentials): Promise<HealthStatus>;
  execute(operation: string, input: NormalizedInput, credentials: ProviderCredentials, config: ProviderConfig): Promise<NormalizedOutput>;
}

export abstract class BaseProviderAdapter implements IProviderAdapter {
  abstract readonly providerCode: string;
  abstract readonly supportedOperations: string[];
  abstract validateCredentials(credentials: ProviderCredentials): Promise<boolean>;
  abstract testConnection(credentials: ProviderCredentials): Promise<HealthStatus>;
  abstract execute(operation: string, input: NormalizedInput, credentials: ProviderCredentials, config: ProviderConfig): Promise<NormalizedOutput>;

  protected createErrorOutput(code: string, message: string): NormalizedOutput {
    return { status: 'error', resultCode: code, resultMessage: message, data: {} };
  }
  protected createSuccessOutput(code: string, data: Record<string, unknown>): NormalizedOutput {
    return { status: 'success', resultCode: code, data };
  }
}
