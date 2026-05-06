process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.NODE_ENV = 'test';
process.env.DECISION_ENGINE_URL = 'http://localhost:3004';
process.env.PROVIDER_GATEWAY_URL = 'http://localhost:3011';
process.env.INTERNAL_SERVICE_SECRET = 'test-internal-secret';

jest.mock('@salis/database', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    $queryRawUnsafe: jest.fn(),
    $executeRaw: jest.fn(),
    $executeRawUnsafe: jest.fn(),
  },
  withTenantContext: jest.fn((tenantId: string, fn: () => any) => fn()),
}));
