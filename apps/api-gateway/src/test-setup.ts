process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.INTERNAL_SERVICE_SECRET = 'test-internal-secret';

// Mock the database module
jest.mock('@salis/database', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    $queryRawUnsafe: jest.fn(),
    $executeRaw: jest.fn(),
  },
  withTenantContext: jest.fn((tenantId: string, fn: () => any) => fn()),
}));
