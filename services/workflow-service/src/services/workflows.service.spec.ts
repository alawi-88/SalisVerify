import { NotFoundException, BadRequestException } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { prisma } from '@salis/database';

const mockedPrisma = prisma as jest.Mocked<typeof prisma>;

describe('WorkflowsService', () => {
  let service: WorkflowsService;
  const tenantId = '00000000-0000-0000-0000-000000000001';

  const mockWorkflowRow = {
    id: 'wf-001',
    name: 'KYC Workflow',
    description: 'Standard KYC',
    endpointSlug: 'kyc_workflow',
    status: 'active',
    isDefault: true,
    definition: { steps: [{ id: 's1', name: 'Credit', providerCode: 'equifax', checkType: 'credit_report' }] },
    createdBy: 'user-001',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WorkflowsService();
  });

  // ---------------------------------------------------------------------------
  // findAll
  // ---------------------------------------------------------------------------
  describe('findAll', () => {
    it('should return mapped workflows', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockWorkflowRow]);

      const result = await service.findAll(tenantId);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(expect.objectContaining({
        id: 'wf-001',
        name: 'KYC Workflow',
        endpointSlug: 'kyc_workflow',
        status: 'active',
        isDefault: true,
      }));
    });

    it('should return empty array when no workflows', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.findAll(tenantId);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // findById
  // ---------------------------------------------------------------------------
  describe('findById', () => {
    it('should return workflow when found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockWorkflowRow]);

      const result = await service.findById('wf-001', tenantId);

      expect(result.id).toBe('wf-001');
      expect(result.name).toBe('KYC Workflow');
    });

    it('should throw NotFoundException when not found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.findById('nonexistent', tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // create
  // ---------------------------------------------------------------------------
  describe('create', () => {
    it('should create workflow, generate slug, and register in global registry', async () => {
      // validateWorkflowDefinition passes (steps are valid)
      // generateEndpointSlug -> findBySlug returns null (slug available)
      // validateSlugUniqueGlobally -> no collisions
      // INSERT -> returns created workflow
      // registerGlobalSlug -> success
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([])   // findBySlug (slug not taken in tenant)
        .mockResolvedValueOnce([])   // validateSlugUniqueGlobally (no global collision)
        .mockResolvedValueOnce([{ ...mockWorkflowRow, status: 'draft' }]); // INSERT RETURNING
      mockedPrisma.$executeRaw.mockResolvedValue(1); // registerGlobalSlug

      const dto = {
        name: 'KYC Workflow',
        definition: {
          steps: [{ id: 's1', name: 'Credit', providerCode: 'equifax', checkType: 'credit_report' }],
        },
      };

      const result = await service.create(dto as any, tenantId, 'user-001');

      expect(result.name).toBe('KYC Workflow');
      expect(result.status).toBe('draft');
      expect(mockedPrisma.$executeRaw).toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid definition (no steps)', async () => {
      const dto = {
        name: 'Bad Workflow',
        definition: { steps: [] },
      };

      await expect(service.create(dto as any, tenantId))
        .rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for duplicate step IDs', async () => {
      const dto = {
        name: 'Dup Steps',
        definition: {
          steps: [
            { id: 's1', name: 'A', providerCode: 'p1', checkType: 'ct1' },
            { id: 's1', name: 'B', providerCode: 'p2', checkType: 'ct2' },
          ],
        },
      };

      await expect(service.create(dto as any, tenantId))
        .rejects.toThrow('Workflow steps must have unique IDs');
    });
  });

  // ---------------------------------------------------------------------------
  // update
  // ---------------------------------------------------------------------------
  describe('update', () => {
    it('should update workflow and return mapped response', async () => {
      const updatedRow = { ...mockWorkflowRow, name: 'Updated KYC' };
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([{ id: 'wf-001', endpointSlug: 'kyc_workflow' }]) // existing check
        .mockResolvedValueOnce([updatedRow]); // UPDATE RETURNING

      const result = await service.update('wf-001', { name: 'Updated KYC' } as any, tenantId);

      expect(result.name).toBe('Updated KYC');
    });

    it('should throw NotFoundException when workflow does not exist', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.update('nonexistent', { name: 'X' } as any, tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // delete
  // ---------------------------------------------------------------------------
  describe('delete', () => {
    it('should soft delete and remove global slug', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([
        { id: 'wf-001', isDefault: false, endpointSlug: 'kyc_workflow' },
      ]);
      mockedPrisma.$executeRaw.mockResolvedValue(1);

      await service.delete('wf-001', tenantId);

      // Two $executeRaw calls: soft-delete + removeGlobalSlug
      expect(mockedPrisma.$executeRaw).toHaveBeenCalledTimes(2);
    });

    it('should throw BadRequestException when deleting default workflow', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([
        { id: 'wf-001', isDefault: true, endpointSlug: 'kyc_workflow' },
      ]);

      await expect(service.delete('wf-001', tenantId))
        .rejects.toThrow('Cannot delete default workflow');
    });

    it('should throw NotFoundException when workflow not found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.delete('nonexistent', tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // findDefault
  // ---------------------------------------------------------------------------
  describe('findDefault', () => {
    it('should return default workflow when found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockWorkflowRow]);

      const result = await service.findDefault(tenantId);

      expect(result).not.toBeNull();
      expect(result!.isDefault).toBe(true);
    });

    it('should return null when no default workflow', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.findDefault(tenantId);

      expect(result).toBeNull();
    });
  });
});
