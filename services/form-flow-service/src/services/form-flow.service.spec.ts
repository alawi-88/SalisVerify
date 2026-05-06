import { NotFoundException, ConflictException } from '@nestjs/common';
import { prisma } from '@salis/database';
import { FormFlowService } from './form-flow.service';

const mockPrisma = prisma as jest.Mocked<typeof prisma>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const SCHEMA = 'tenant_00000000_0000_0000_0000_000000000001';
const FORM_FLOW_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

/** Minimal DB row that rowToFormFlow expects */
function makeRow(overrides: Record<string, any> = {}) {
  return {
    id: FORM_FLOW_ID,
    name: 'KYB Flow',
    description: 'Know your business',
    slug: 'kyb-flow',
    config: {
      sections: [{ id: 's1', name: 'Company Info' }],
      pipelines: [{ id: 'p1', name: 'Enrichment' }],
      decisionRules: [{ id: 'r1', name: 'Auto Approve' }],
      settings: { showProgressSteps: true },
    },
    status: 'published',
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-06-01'),
    ...overrides,
  };
}

/** Minimal submission row */
function makeSubmissionRow(overrides: Record<string, any> = {}) {
  return {
    id: 'sub-1',
    formFlowId: FORM_FLOW_ID,
    formFlowName: 'KYB Flow',
    formFlowSlug: 'kyb-flow',
    status: 'completed',
    currentSectionId: 's1',
    sectionStates: { s1: { status: 'completed' } },
    collectedData: { crNumber: '1234' },
    verificationIds: ['v1'],
    createdAt: new Date('2025-03-01'),
    updatedAt: new Date('2025-03-02'),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('FormFlowService', () => {
  let service: FormFlowService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FormFlowService();
  });

  // =========================================================================
  // rowToFormFlow (private)
  // =========================================================================

  describe('rowToFormFlow', () => {
    it('should map all fields correctly from a DB row', () => {
      const row = makeRow();
      const result = (service as any).rowToFormFlow(row, TENANT_ID);

      expect(result).toEqual({
        id: FORM_FLOW_ID,
        tenantId: TENANT_ID,
        name: 'KYB Flow',
        description: 'Know your business',
        slug: 'kyb-flow',
        sections: [{ id: 's1', name: 'Company Info' }],
        pipelines: [{ id: 'p1', name: 'Enrichment' }],
        decisionRules: [{ id: 'r1', name: 'Auto Approve' }],
        settings: { showProgressSteps: true },
        isPublished: true,
        createdAt: new Date('2025-01-01'),
        updatedAt: new Date('2025-06-01'),
      });
    });

    it('should default empty arrays when config sub-keys are missing', () => {
      const row = makeRow({ config: {} });
      const result = (service as any).rowToFormFlow(row, TENANT_ID);

      expect(result.sections).toEqual([]);
      expect(result.pipelines).toEqual([]);
      expect(result.decisionRules).toEqual([]);
      expect(result.settings).toEqual({});
    });

    it('should derive isPublished from status field', () => {
      const published = (service as any).rowToFormFlow(makeRow({ status: 'published' }), TENANT_ID);
      const draft = (service as any).rowToFormFlow(makeRow({ status: 'draft' }), TENANT_ID);
      const archived = (service as any).rowToFormFlow(makeRow({ status: 'archived' }), TENANT_ID);

      expect(published.isPublished).toBe(true);
      expect(draft.isPublished).toBe(false);
      expect(archived.isPublished).toBe(false);
    });
  });

  // =========================================================================
  // listFormFlows
  // =========================================================================

  describe('listFormFlows', () => {
    it('should call $queryRawUnsafe with the correct tenant schema', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      await service.listFormFlows(TENANT_ID);

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(1);
      const sql: string = mockPrisma.$queryRawUnsafe.mock.calls[0][0];
      expect(sql).toContain(`${SCHEMA}.form_flows`);
      expect(sql).toContain('deleted_at IS NULL');
    });

    it('should map all returned rows through rowToFormFlow', async () => {
      const rows = [makeRow(), makeRow({ id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Second' })];
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce(rows);

      const result = await service.listFormFlows(TENANT_ID);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe(FORM_FLOW_ID);
      expect(result[1].name).toBe('Second');
      expect(result[0].tenantId).toBe(TENANT_ID);
    });
  });

  // =========================================================================
  // getFormFlow
  // =========================================================================

  describe('getFormFlow', () => {
    it('should return a mapped form flow when found', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);

      const result = await service.getFormFlow(TENANT_ID, FORM_FLOW_ID);

      expect(result.id).toBe(FORM_FLOW_ID);
      expect(result.isPublished).toBe(true);
    });

    it('should throw NotFoundException when no rows returned', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      await expect(service.getFormFlow(TENANT_ID, FORM_FLOW_ID)).rejects.toThrow(NotFoundException);
    });

    it('should pass the formFlowId as parameter to the query', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);

      await service.getFormFlow(TENANT_ID, FORM_FLOW_ID);

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('$1::uuid'),
        FORM_FLOW_ID,
      );
    });
  });

  // =========================================================================
  // getFormFlowBySlug
  // =========================================================================

  describe('getFormFlowBySlug', () => {
    it('should return a form flow matching the given slug', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);

      const result = await service.getFormFlowBySlug(TENANT_ID, 'kyb-flow');

      expect(result.slug).toBe('kyb-flow');
      const sql: string = mockPrisma.$queryRawUnsafe.mock.calls[0][0];
      expect(sql).toContain("status = 'published'");
      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(expect.any(String), 'kyb-flow');
    });

    it('should throw NotFoundException when slug is not found', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      await expect(service.getFormFlowBySlug(TENANT_ID, 'nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // getPublicFormFlowBySlug
  // =========================================================================

  describe('getPublicFormFlowBySlug', () => {
    it('should look up slug in global registry then fetch from tenant schema', async () => {
      // First call: global slug lookup
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        { tenant_id: TENANT_ID, form_flow_id: FORM_FLOW_ID },
      ]);
      // Second call: fetch from tenant schema
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);

      const result = await service.getPublicFormFlowBySlug('kyb-flow');

      expect(result.id).toBe(FORM_FLOW_ID);
      expect(result.tenantId).toBe(TENANT_ID);

      // Verify first query hits public.form_flow_slugs
      const firstSql: string = mockPrisma.$queryRawUnsafe.mock.calls[0][0];
      expect(firstSql).toContain('public.form_flow_slugs');
      // Verify second query hits tenant schema
      const secondSql: string = mockPrisma.$queryRawUnsafe.mock.calls[1][0];
      expect(secondSql).toContain(`${SCHEMA}.form_flows`);
    });

    it('should throw NotFoundException when slug is not in global registry', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      await expect(service.getPublicFormFlowBySlug('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // createFormFlow
  // =========================================================================

  describe('createFormFlow', () => {
    const dto = {
      name: 'New Flow',
      description: 'A new flow',
      slug: 'new-flow',
      sections: [{ id: 's1', name: 'Step 1' }] as any[],
      settings: { showProgressSteps: true } as any,
    };

    it('should create a form flow and register the slug globally', async () => {
      // 1. Slug check in tenant — empty (no conflict)
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      // 2. Global slug check — empty (no conflict)
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      // 3. INSERT form flow
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // 4. INSERT global slug
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // 5. getFormFlow (called at end) — returns the created row
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ name: 'New Flow', slug: 'new-flow' })]);

      const result = await service.createFormFlow(TENANT_ID, dto);

      expect(result.name).toBe('New Flow');

      // Verify the INSERT into tenant form_flows
      const insertSql: string = mockPrisma.$executeRawUnsafe.mock.calls[0][0];
      expect(insertSql).toContain(`INSERT INTO ${SCHEMA}.form_flows`);

      // Verify the INSERT into public.form_flow_slugs
      const globalInsertSql: string = mockPrisma.$executeRawUnsafe.mock.calls[1][0];
      expect(globalInsertSql).toContain('public.form_flow_slugs');
    });

    it('should build config JSON from dto sections and settings', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ name: 'New Flow', slug: 'new-flow' })]);

      await service.createFormFlow(TENANT_ID, dto);

      // The 5th argument to the INSERT is JSON.stringify(config)
      const configArg = mockPrisma.$executeRawUnsafe.mock.calls[0][5];
      const config = JSON.parse(configArg);
      expect(config.sections).toEqual(dto.sections);
      expect(config.settings).toEqual(dto.settings);
      expect(config.pipelines).toEqual([]);
      expect(config.decisionRules).toEqual([]);
    });

    it('should throw ConflictException when slug exists in tenant', async () => {
      // Slug exists in tenant
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ id: 'existing-id' }]);

      await expect(service.createFormFlow(TENANT_ID, dto)).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException when slug exists globally', async () => {
      // Tenant slug check — empty
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      // Global slug check — already taken
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ slug: 'new-flow' }]);

      await expect(service.createFormFlow(TENANT_ID, dto)).rejects.toThrow(ConflictException);
    });
  });

  // =========================================================================
  // updateFormFlow
  // =========================================================================

  describe('updateFormFlow', () => {
    it('should update name and description', async () => {
      // getFormFlow inside updateFormFlow (verify exists)
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);
      // $executeRawUnsafe for UPDATE
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // getFormFlow at end of updateFormFlow
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ name: 'Updated', description: 'New desc' })]);

      const result = await service.updateFormFlow(TENANT_ID, FORM_FLOW_ID, {
        name: 'Updated',
        description: 'New desc',
      });

      expect(result.name).toBe('Updated');

      const updateSql: string = mockPrisma.$executeRawUnsafe.mock.calls[0][0];
      expect(updateSql).toContain(`UPDATE ${SCHEMA}.form_flows`);
      expect(updateSql).toContain('name = $1');
      expect(updateSql).toContain('description = $2');
    });

    it('should update config when sections, pipelines, decisionRules, or settings are provided', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);

      await service.updateFormFlow(TENANT_ID, FORM_FLOW_ID, {
        sections: [{ id: 's-new', name: 'New Section' }] as any[],
      });

      const updateSql: string = mockPrisma.$executeRawUnsafe.mock.calls[0][0];
      expect(updateSql).toContain('config = $');
    });

    it('should check slug uniqueness and update global registry when slug changes', async () => {
      // getFormFlow
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ slug: 'old-slug' })]);
      // Slug uniqueness check within tenant
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      // Update global registry
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // Main UPDATE
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // getFormFlow at end
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ slug: 'new-slug' })]);

      const result = await service.updateFormFlow(TENANT_ID, FORM_FLOW_ID, { slug: 'new-slug' });

      expect(result.slug).toBe('new-slug');

      // Verify slug uniqueness query was executed
      const slugCheckSql: string = mockPrisma.$queryRawUnsafe.mock.calls[1][0];
      expect(slugCheckSql).toContain(`${SCHEMA}.form_flows`);
      expect(slugCheckSql).toContain('slug = $1');

      // Verify global registry update
      const globalUpdateSql: string = mockPrisma.$executeRawUnsafe.mock.calls[0][0];
      expect(globalUpdateSql).toContain('public.form_flow_slugs');
    });
  });

  // =========================================================================
  // deleteFormFlow
  // =========================================================================

  describe('deleteFormFlow', () => {
    it('should soft delete and remove slug from global registry', async () => {
      // getFormFlow (verify exists)
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow()]);
      // DELETE from global registry
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // Soft delete UPDATE
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);

      await service.deleteFormFlow(TENANT_ID, FORM_FLOW_ID);

      // Verify DELETE from public.form_flow_slugs
      const deleteSql: string = mockPrisma.$executeRawUnsafe.mock.calls[0][0];
      expect(deleteSql).toContain('DELETE FROM public.form_flow_slugs');

      // Verify soft delete sets deleted_at and status='archived'
      const softDeleteSql: string = mockPrisma.$executeRawUnsafe.mock.calls[1][0];
      expect(softDeleteSql).toContain('deleted_at = NOW()');
      expect(softDeleteSql).toContain("status = 'archived'");
    });

    it('should throw NotFoundException when form flow does not exist', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      await expect(service.deleteFormFlow(TENANT_ID, FORM_FLOW_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // duplicateFormFlow
  // =========================================================================

  describe('duplicateFormFlow', () => {
    it('should create a copy with "(Copy)" suffix in the name', async () => {
      const originalRow = makeRow({ name: 'KYB Flow', slug: 'kyb-flow' });

      // getFormFlow (fetch original)
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([originalRow]);
      // createFormFlow: tenant slug check
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      // createFormFlow: global slug check
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);
      // createFormFlow: INSERT
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // createFormFlow: global slug INSERT
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // createFormFlow -> getFormFlow at end
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ name: 'KYB Flow (Copy)', slug: 'kyb-flow-copy' })]);

      const result = await service.duplicateFormFlow(TENANT_ID, FORM_FLOW_ID, 'kyb-flow-copy');

      expect(result.name).toBe('KYB Flow (Copy)');
      expect(result.slug).toBe('kyb-flow-copy');

      // Verify createFormFlow was called with "(Copy)" in name
      const insertCall = mockPrisma.$executeRawUnsafe.mock.calls[0];
      expect(insertCall[2]).toBe('KYB Flow (Copy)'); // name param
    });
  });

  // =========================================================================
  // setPublished
  // =========================================================================

  describe('setPublished', () => {
    it('should set status to published when isPublished is true', async () => {
      // getFormFlow inside updateFormFlow
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ status: 'draft' })]);
      // UPDATE
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      // getFormFlow at end
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ status: 'published' })]);

      const result = await service.setPublished(TENANT_ID, FORM_FLOW_ID, true);

      expect(result.isPublished).toBe(true);
      // The UPDATE should include status = 'published'
      const updateCall = mockPrisma.$executeRawUnsafe.mock.calls[0];
      expect(updateCall).toContain('published');
    });

    it('should set status to draft when isPublished is false', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ status: 'published' })]);
      mockPrisma.$executeRawUnsafe.mockResolvedValueOnce(undefined as any);
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeRow({ status: 'draft' })]);

      const result = await service.setPublished(TENANT_ID, FORM_FLOW_ID, false);

      expect(result.isPublished).toBe(false);
      const updateCall = mockPrisma.$executeRawUnsafe.mock.calls[0];
      expect(updateCall).toContain('draft');
    });
  });

  // =========================================================================
  // listSubmissions
  // =========================================================================

  describe('listSubmissions', () => {
    it('should return submissions with total count', async () => {
      // COUNT query
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ count: BigInt(2) }]);
      // SELECT submissions
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        makeSubmissionRow(),
        makeSubmissionRow({ id: 'sub-2', status: 'pending_review' }),
      ]);

      const result = await service.listSubmissions(TENANT_ID);

      expect(result.total).toBe(2);
      expect(result.submissions).toHaveLength(2);
      expect(result.submissions[0].decision).toBe('verified'); // completed -> verified
      expect(result.submissions[1].decision).toBe('review'); // pending_review -> review
    });

    it('should filter by formFlowId', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ count: BigInt(1) }]);
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeSubmissionRow()]);

      await service.listSubmissions(TENANT_ID, { formFlowId: FORM_FLOW_ID });

      // Both COUNT and SELECT queries should include formFlowId filter
      const countSql: string = mockPrisma.$queryRawUnsafe.mock.calls[0][0];
      expect(countSql).toContain('s.form_flow_id = $1::uuid');
      expect(mockPrisma.$queryRawUnsafe.mock.calls[0][1]).toBe(FORM_FLOW_ID);
    });

    it('should filter by status', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ count: BigInt(1) }]);
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([makeSubmissionRow({ status: 'failed' })]);

      const result = await service.listSubmissions(TENANT_ID, { status: 'failed' });

      const countSql: string = mockPrisma.$queryRawUnsafe.mock.calls[0][0];
      expect(countSql).toContain('s.status = $1');
      expect(result.submissions[0].decision).toBe('denied'); // failed -> denied
    });
  });

  // =========================================================================
  // getSubmission
  // =========================================================================

  describe('getSubmission', () => {
    it('should return a submission with form flow details', async () => {
      const row = {
        ...makeSubmissionRow(),
        formFlowConfig: {
          sections: [{ id: 's1', name: 'Step 1' }],
        },
      };
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([row]);

      const result = await service.getSubmission(TENANT_ID, 'sub-1');

      expect(result.id).toBe('sub-1');
      expect(result.formFlowName).toBe('KYB Flow');
      expect(result.sections).toEqual([{ id: 's1', name: 'Step 1' }]);
      expect(result.decision).toBe('verified');
    });

    it('should throw NotFoundException when submission is not found', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([]);

      await expect(service.getSubmission(TENANT_ID, 'nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // getDecisionFromStatus (private)
  // =========================================================================

  describe('getDecisionFromStatus', () => {
    it('should return "verified" for "completed" status', () => {
      expect((service as any).getDecisionFromStatus('completed')).toBe('verified');
    });

    it('should return "denied" for "failed" status', () => {
      expect((service as any).getDecisionFromStatus('failed')).toBe('denied');
    });

    it('should return "review" for "pending_review" status', () => {
      expect((service as any).getDecisionFromStatus('pending_review')).toBe('review');
    });

    it('should return null for any other status', () => {
      expect((service as any).getDecisionFromStatus('in_progress')).toBeNull();
      expect((service as any).getDecisionFromStatus('unknown')).toBeNull();
      expect((service as any).getDecisionFromStatus('')).toBeNull();
    });
  });
});
