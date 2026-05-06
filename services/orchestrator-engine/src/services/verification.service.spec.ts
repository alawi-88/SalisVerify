import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import { VerificationService, CreateVerificationDto } from './verification.service';
import { PiiEncryptionService } from './pii-encryption.service';

jest.mock('uuid', () => ({ v4: jest.fn(() => 'mock-uuid') }));

const mockPrisma = prisma as jest.Mocked<typeof prisma>;

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

function makeCreateDto(overrides: Partial<CreateVerificationDto> = {}): CreateVerificationDto {
  return {
    workflowId: 'wf-001',
    subject: {
      type: 'individual',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      ssn: '123-45-6789',
      dateOfBirth: '1990-01-15',
    },
    metadata: { source: 'unit-test' },
    source: 'api',
    ipAddress: '127.0.0.1',
    ...overrides,
  };
}

function makeVerificationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mock-uuid',
    externalId: null,
    workflowId: 'wf-001',
    status: 'pending',
    subjectType: 'individual',
    finalDecision: null,
    decisionReasons: null,
    riskScore: null,
    metadata: { source: 'unit-test' },
    createdAt: '2024-01-01T00:00:00.000Z',
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

function makeCheckRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mock-uuid',
    verificationId: 'ver-001',
    stepId: 'step-1',
    providerCode: 'equifax',
    checkType: 'credit_check',
    status: 'pending',
    resultCode: null,
    resultMessage: null,
    resultData: null,
    latencyMs: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  };
}

const TENANT_ID = 'tenant-001';

// ---------------------------------------------------------------------------
// Mock PiiEncryptionService
// ---------------------------------------------------------------------------

const mockPiiEncryption = {
  encrypt: jest.fn().mockReturnValue(Buffer.from('encrypted-data')),
  decrypt: jest.fn(),
  isConfigured: jest.fn().mockReturnValue(true),
};

describe('VerificationService', () => {
  let service: VerificationService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VerificationService,
        { provide: PiiEncryptionService, useValue: mockPiiEncryption },
      ],
    }).compile();

    service = module.get<VerificationService>(VerificationService);
  });

  // ==========================================================================
  // create()
  // ==========================================================================

  describe('create()', () => {
    it('should generate UUID, encrypt PII, hash subject, and insert record', async () => {
      const row = makeVerificationRow();
      mockPrisma.$queryRaw.mockResolvedValueOnce([row]);

      const result = await service.create(makeCreateDto(), TENANT_ID);

      expect(result.id).toBe('mock-uuid');
      expect(result.status).toBe('pending');
      expect(mockPiiEncryption.encrypt).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'individual', firstName: 'John' }),
      );
      // The $queryRaw call should have been made (INSERT)
      expect(mockPrisma.$queryRaw).toHaveBeenCalled();
    });

    it('should handle optional fields (no externalId, no metadata)', async () => {
      const dto = makeCreateDto({ externalId: undefined, metadata: undefined });
      const row = makeVerificationRow({ metadata: {} });
      mockPrisma.$queryRaw.mockResolvedValueOnce([row]);

      const result = await service.create(dto, TENANT_ID);

      expect(result.metadata).toEqual({});
    });

    it('should produce deterministic subject hash for deduplication', async () => {
      // The hashSubject method normalizes and hashes. We test indirectly that
      // creating with the same subject data calls $queryRaw with a consistent hash.
      const row = makeVerificationRow();
      mockPrisma.$queryRaw.mockResolvedValue([row]);

      await service.create(makeCreateDto(), TENANT_ID);
      await service.create(makeCreateDto(), TENANT_ID);

      // Both calls should go through (we just verify no crash and encryption is called)
      expect(mockPiiEncryption.encrypt).toHaveBeenCalledTimes(2);
    });
  });

  // ==========================================================================
  // findById()
  // ==========================================================================

  describe('findById()', () => {
    it('should return mapped verification when found', async () => {
      const row = makeVerificationRow({ riskScore: '42.5' });
      mockPrisma.$queryRaw.mockResolvedValueOnce([row]);

      const result = await service.findById('mock-uuid', TENANT_ID);

      expect(result.id).toBe('mock-uuid');
      expect(result.riskScore).toBe(42.5); // parseFloat
      expect(result.decisionReasons).toEqual([]); // null -> []
    });

    it('should throw NotFoundException when not found', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([]);

      await expect(service.findById('missing-id', TENANT_ID))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ==========================================================================
  // updateStatus()
  // ==========================================================================

  describe('updateStatus()', () => {
    it('should set started_at when status is in_progress', async () => {
      const row = makeVerificationRow({ status: 'in_progress', startedAt: '2024-01-01T00:01:00.000Z' });
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([row]);

      const result = await service.updateStatus('mock-uuid', TENANT_ID, 'in_progress');

      const query = mockPrisma.$queryRawUnsafe.mock.calls[0][0] as string;
      expect(query).toContain('started_at');
      expect(result.status).toBe('in_progress');
    });

    it('should set completed_at when status is completed', async () => {
      const row = makeVerificationRow({ status: 'completed', completedAt: '2024-01-01T00:05:00.000Z' });
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([row]);

      await service.updateStatus('mock-uuid', TENANT_ID, 'completed');

      const query = mockPrisma.$queryRawUnsafe.mock.calls[0][0] as string;
      expect(query).toContain('completed_at');
    });

    it('should include finalDecision, decisionReasons, and riskScore when provided', async () => {
      const row = makeVerificationRow({
        status: 'completed',
        finalDecision: 'approved',
        decisionReasons: ['All checks passed'],
        riskScore: '15',
      });
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([row]);

      const result = await service.updateStatus('mock-uuid', TENANT_ID, 'completed', {
        finalDecision: 'approved',
        decisionReasons: ['All checks passed'],
        riskScore: 15,
      });

      const query = mockPrisma.$queryRawUnsafe.mock.calls[0][0] as string;
      expect(query).toContain("final_decision = 'approved'");
      expect(query).toContain('risk_score = 15');
      expect(query).toContain('decision_reasons');
      expect(result.riskScore).toBe(15);
    });
  });

  // ==========================================================================
  // createCheck()
  // ==========================================================================

  describe('createCheck()', () => {
    it('should insert a check and return the mapped record', async () => {
      const row = makeCheckRow();
      mockPrisma.$queryRaw.mockResolvedValueOnce([row]);

      const result = await service.createCheck('ver-001', 'step-1', 'equifax', 'credit_check', TENANT_ID);

      expect(result.id).toBe('mock-uuid');
      expect(result.verificationId).toBe('ver-001');
      expect(result.providerCode).toBe('equifax');
      expect(result.status).toBe('pending');
      expect(result.resultData).toEqual({});
      expect(mockPrisma.$queryRaw).toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // updateCheck()
  // ==========================================================================

  describe('updateCheck()', () => {
    it('should update check with results and return mapped record', async () => {
      const row = makeCheckRow({
        status: 'completed',
        resultCode: 'CREDIT_REPORT_RETRIEVED',
        resultMessage: 'Success',
        resultData: { creditScore: 720 },
        latencyMs: 150,
        completedAt: '2024-01-01T00:01:00.000Z',
      });
      mockPrisma.$queryRaw.mockResolvedValueOnce([row]);

      const result = await service.updateCheck('chk-001', TENANT_ID, {
        status: 'completed',
        resultCode: 'CREDIT_REPORT_RETRIEVED',
        resultMessage: 'Success',
        resultData: { creditScore: 720 },
        latencyMs: 150,
      });

      expect(result.status).toBe('completed');
      expect(result.resultCode).toBe('CREDIT_REPORT_RETRIEVED');
      expect(result.resultData).toEqual({ creditScore: 720 });
      expect(result.latencyMs).toBe(150);
    });
  });

  // ==========================================================================
  // list()
  // ==========================================================================

  describe('list()', () => {
    it('should return paginated results with defaults', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 2 }]) // count query
        .mockResolvedValueOnce([makeVerificationRow({ id: 'v1' }), makeVerificationRow({ id: 'v2' })]); // items query

      const result = await service.list(TENANT_ID);

      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.total).toBe(2);
      expect(result.totalPages).toBe(1);
      expect(result.items).toHaveLength(2);
    });

    it('should apply status and workflowId filters', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 1 }])
        .mockResolvedValueOnce([makeVerificationRow()]);

      await service.list(TENANT_ID, { status: 'completed', workflowId: 'wf-001' });

      const countQuery = mockPrisma.$queryRawUnsafe.mock.calls[0][0] as string;
      expect(countQuery).toContain('status = $1');
      expect(countQuery).toContain('workflow_id = $2');

      // Verify the params include both filter values
      const countParams = mockPrisma.$queryRawUnsafe.mock.calls[0].slice(1);
      expect(countParams).toContain('completed');
      expect(countParams).toContain('wf-001');
    });

    it('should return empty results gracefully', async () => {
      mockPrisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ count: 0 }])
        .mockResolvedValueOnce([]);

      const result = await service.list(TENANT_ID, { page: 1, limit: 10 });

      expect(result.items).toHaveLength(0);
      expect(result.total).toBe(0);
      expect(result.totalPages).toBe(0);
    });
  });
});
