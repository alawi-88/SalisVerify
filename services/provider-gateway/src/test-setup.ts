// Test setup file for provider-gateway
// Set up test environment variables to prevent database validation errors

process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.VAULT_ADDR = 'http://localhost:8200';
process.env.VAULT_TOKEN = 'test-token';
process.env.NODE_ENV = 'test';

// Mock the database module
jest.mock('@salis/database', () => ({
  prisma: {
    provider: { findMany: jest.fn(), findUnique: jest.fn() },
    providerCredential: { findMany: jest.fn(), findUnique: jest.fn() },
  },
  ProviderType: {
    KYC: 'KYC',
    KYB: 'KYB',
    AML: 'AML',
  },
  PrismaClient: jest.fn(),
}));
