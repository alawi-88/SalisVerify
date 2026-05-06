import { NotFoundException } from '@nestjs/common';
import { RulesService } from './rules.service';
import { PresetsService } from './presets.service';
import { prisma } from '@salis/database';

const mockedPrisma = prisma as jest.Mocked<typeof prisma>;

describe('RulesService', () => {
  let service: RulesService;
  const tenantId = '00000000-0000-0000-0000-000000000001';
  const workflowId = 'wf-001';

  const mockRuleRow = {
    id: 'rule-001',
    name: 'Minimum Credit Score',
    description: 'Deny if score < 600',
    workflowId: 'wf-001',
    priority: 50,
    isActive: true,
    conditions: {
      logic: 'AND',
      conditions: [
        { field: 'checks.step_credit.data.creditScore', operator: 'less_than', value: 600 },
      ],
    },
    action: { decision: 'denied', reason: 'Credit score too low', stopProcessing: true },
    createdBy: 'user-001',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // RulesService has a constructor dependency on PresetsService
    const presetsService = new PresetsService();
    service = new RulesService(presetsService);
  });

  // ---------------------------------------------------------------------------
  // findAll
  // ---------------------------------------------------------------------------
  describe('findAll', () => {
    it('should return all rules when no workflowId filter', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockRuleRow]);

      const result = await service.findAll(tenantId);

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Minimum Credit Score');
    });

    it('should return rules filtered by workflowId (including global)', async () => {
      const globalRule = { ...mockRuleRow, id: 'rule-002', workflowId: null, name: 'Global Rule' };
      mockedPrisma.$queryRaw.mockResolvedValue([mockRuleRow, globalRule]);

      const result = await service.findAll(tenantId, workflowId);

      expect(result).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  // findById
  // ---------------------------------------------------------------------------
  describe('findById', () => {
    it('should return rule when found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockRuleRow]);

      const result = await service.findById('rule-001', tenantId);

      expect(result.id).toBe('rule-001');
      expect(result.conditions).toEqual(mockRuleRow.conditions);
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
    it('should insert rule with conditions and actions', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockRuleRow]);

      const dto = {
        name: 'Minimum Credit Score',
        description: 'Deny if score < 600',
        workflowId: 'wf-001',
        priority: 50,
        isActive: true,
        conditions: mockRuleRow.conditions,
        action: mockRuleRow.action,
      };

      const result = await service.create(dto as any, tenantId, 'user-001');

      expect(result.name).toBe('Minimum Credit Score');
      expect(mockedPrisma.$queryRaw).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // update
  // ---------------------------------------------------------------------------
  describe('update', () => {
    it('should update rule after existence check', async () => {
      const updatedRow = { ...mockRuleRow, name: 'Updated Rule' };
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([mockRuleRow])   // findById check
        .mockResolvedValueOnce([updatedRow]);    // UPDATE RETURNING

      const result = await service.update('rule-001', { name: 'Updated Rule' } as any, tenantId);

      expect(result.name).toBe('Updated Rule');
    });

    it('should throw NotFoundException when rule does not exist', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.update('nonexistent', { name: 'X' } as any, tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // delete
  // ---------------------------------------------------------------------------
  describe('delete', () => {
    it('should soft delete rule', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockRuleRow]); // findById check
      mockedPrisma.$executeRaw.mockResolvedValue(1);

      await service.delete('rule-001', tenantId);

      expect(mockedPrisma.$executeRaw).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // findByWorkflow
  // ---------------------------------------------------------------------------
  describe('findByWorkflow', () => {
    it('should return active rules for workflow including global rules', async () => {
      const globalRule = { ...mockRuleRow, id: 'rule-g1', workflowId: null, name: 'Global' };
      mockedPrisma.$queryRaw.mockResolvedValue([mockRuleRow, globalRule]);

      const result = await service.findByWorkflow(workflowId, tenantId);

      expect(result).toHaveLength(2);
      expect(result.some(r => r.workflowId === null)).toBe(true);
    });
  });
});
