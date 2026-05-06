import { NotFoundException, BadRequestException } from '@nestjs/common';
import { FormsService } from './forms.service';
import { prisma } from '@salis/database';

const mockedPrisma = prisma as jest.Mocked<typeof prisma>;

describe('FormsService', () => {
  let service: FormsService;
  const tenantId = '00000000-0000-0000-0000-000000000001';

  const mockFormRow = {
    id: 'form-001',
    name: 'Onboarding Form',
    slug: 'onboarding-form',
    description: 'Customer onboarding',
    status: 'draft',
    config: {
      version: 1,
      workflows: [{ workflowId: 'wf-001', workflowName: 'KYC', isPrimary: true }],
      sections: [{
        id: 's1',
        title: 'Personal Info',
        order: 1,
        fields: [{
          id: 'f1',
          name: 'fullName',
          label: 'Full Name',
          type: 'text',
          bindings: [{ workflowId: 'wf-001', stepId: 'step1', providerFieldName: 'name' }],
        }],
      }],
      settings: { submitButtonText: 'Submit', successMessage: 'Done', showProgressBar: false, theme: 'light' },
    },
    createdBy: 'user-001',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FormsService();
  });

  // ---------------------------------------------------------------------------
  // findAll
  // ---------------------------------------------------------------------------
  describe('findAll', () => {
    it('should return mapped forms list', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockFormRow]);

      const result = await service.findAll(tenantId);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('form-001');
      expect(result[0].slug).toBe('onboarding-form');
    });

    it('should return empty array when no forms exist', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.findAll(tenantId);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // findById
  // ---------------------------------------------------------------------------
  describe('findById', () => {
    it('should return form when found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([mockFormRow]);

      const result = await service.findById('form-001', tenantId);

      expect(result.id).toBe('form-001');
      expect(result.config).toBeDefined();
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
    it('should create form with generated slug and register global slug', async () => {
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([])  // findBySlug (slug not taken in tenant)
        .mockResolvedValueOnce([])  // validateSlugUniqueGlobally (no global collision)
        .mockResolvedValueOnce([mockFormRow]); // INSERT RETURNING
      mockedPrisma.$executeRaw.mockResolvedValue(1); // registerGlobalSlug

      const dto = { name: 'Onboarding Form', description: 'Customer onboarding' };
      const result = await service.create(dto as any, tenantId, 'user-001');

      expect(result.id).toBe('form-001');
      expect(mockedPrisma.$executeRaw).toHaveBeenCalled();
    });

    it('should throw BadRequestException if slug is already in use globally', async () => {
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([])   // findBySlug returns null (available in tenant)
        .mockResolvedValueOnce([{ slug: 'onboarding-form' }]); // global collision

      const dto = { name: 'Onboarding Form' };

      await expect(service.create(dto as any, tenantId))
        .rejects.toThrow(BadRequestException);
    });
  });

  // ---------------------------------------------------------------------------
  // update
  // ---------------------------------------------------------------------------
  describe('update', () => {
    it('should update form and return mapped response', async () => {
      const updatedRow = { ...mockFormRow, name: 'Updated Form' };
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([{ id: 'form-001', slug: 'onboarding-form' }]) // existing check
        .mockResolvedValueOnce([updatedRow]); // UPDATE RETURNING

      const result = await service.update('form-001', { name: 'Updated Form' } as any, tenantId);

      expect(result.name).toBe('Updated Form');
    });

    it('should throw NotFoundException when form does not exist', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.update('nonexistent', { name: 'X' } as any, tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // delete
  // ---------------------------------------------------------------------------
  describe('delete', () => {
    it('should soft delete form and remove global slug', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([{ id: 'form-001', slug: 'onboarding-form' }]);
      mockedPrisma.$executeRaw.mockResolvedValue(1);

      await service.delete('form-001', tenantId);

      // soft-delete + removeGlobalSlug
      expect(mockedPrisma.$executeRaw).toHaveBeenCalledTimes(2);
    });

    it('should throw NotFoundException when form not found', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.delete('nonexistent', tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // duplicate
  // ---------------------------------------------------------------------------
  describe('duplicate', () => {
    it('should create a copy of the form with new slug', async () => {
      const duplicatedRow = { ...mockFormRow, id: 'form-002', name: 'Onboarding Form (Copy)', slug: 'onboarding-form-copy' };
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([mockFormRow])           // findById (get original)
        .mockResolvedValueOnce([])                       // generateUniqueSlugForDuplicate (no collision in global)
        .mockResolvedValueOnce([])                       // validateSlugUniqueGlobally
        .mockResolvedValueOnce([duplicatedRow]);          // INSERT RETURNING
      mockedPrisma.$executeRaw.mockResolvedValue(1);     // registerGlobalSlug

      const result = await service.duplicate('form-001', tenantId, 'user-001');

      expect(result.name).toBe('Onboarding Form (Copy)');
      expect(result.id).toBe('form-002');
    });
  });

  // ---------------------------------------------------------------------------
  // publish (setPublished)
  // ---------------------------------------------------------------------------
  describe('publish', () => {
    it('should publish form with valid config', async () => {
      const publishedRow = { ...mockFormRow, status: 'published' };
      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([mockFormRow])    // findById inside publish
        .mockResolvedValueOnce([publishedRow]);  // UPDATE status

      const result = await service.publish('form-001', tenantId);

      expect(result.status).toBe('published');
    });

    it('should throw BadRequestException if form has no workflows', async () => {
      const formNoWorkflows = { ...mockFormRow, config: { ...mockFormRow.config, workflows: [] } };
      mockedPrisma.$queryRaw.mockResolvedValue([formNoWorkflows]);

      await expect(service.publish('form-001', tenantId))
        .rejects.toThrow('Form must have at least one workflow to publish');
    });
  });

  // ---------------------------------------------------------------------------
  // archive
  // ---------------------------------------------------------------------------
  describe('archive', () => {
    it('should archive form successfully', async () => {
      const archivedRow = { ...mockFormRow, status: 'archived' };
      mockedPrisma.$queryRaw.mockResolvedValue([archivedRow]);

      const result = await service.archive('form-001', tenantId);

      expect(result.status).toBe('archived');
    });

    it('should throw NotFoundException if form does not exist', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      await expect(service.archive('nonexistent', tenantId))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ---------------------------------------------------------------------------
  // findBySlugPublic
  // ---------------------------------------------------------------------------
  describe('findBySlugPublic', () => {
    it('should resolve slug across tenants and return form with tenantId', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([{ tenantId, formId: 'form-001' }]);
      mockedPrisma.$queryRawUnsafe.mockResolvedValue([{ ...mockFormRow, status: 'published' }]);

      const result = await service.findBySlugPublic('onboarding-form');

      expect(result).not.toBeNull();
      expect(result!.tenantId).toBe(tenantId);
      expect(result!.id).toBe('form-001');
    });

    it('should return null when slug is not registered', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([]);

      const result = await service.findBySlugPublic('unknown-slug');

      expect(result).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // getAvailableFields
  // ---------------------------------------------------------------------------
  describe('getAvailableFields', () => {
    it('should collect input fields from workflow steps via provider catalog', async () => {
      const workflowRow = {
        id: 'wf-001',
        name: 'KYC',
        definition: {
          steps: [{ id: 's1', name: 'Credit', providerCode: 'equifax', checkType: 'credit_report' }],
        },
      };
      const checkTypeRow = {
        inputFields: [
          { name: 'ssn', label: 'SSN', type: 'text', required: true },
        ],
      };

      mockedPrisma.$queryRaw
        .mockResolvedValueOnce([workflowRow])   // get workflow
        .mockResolvedValueOnce([checkTypeRow]);  // get check type input fields

      const result = await service.getAvailableFields(
        { workflowIds: ['wf-001'] } as any,
        tenantId,
      );

      expect(result).toHaveLength(1);
      expect(result[0].field.name).toBe('ssn');
      expect(result[0].providerCode).toBe('equifax');
    });
  });
});
