import { FieldsService } from './fields.service';
import { prisma } from '@salis/database';

const mockedPrisma = prisma as jest.Mocked<typeof prisma>;

describe('FieldsService', () => {
  let service: FieldsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FieldsService();
  });

  // ---------------------------------------------------------------------------
  // getAvailableFields
  // ---------------------------------------------------------------------------
  describe('getAvailableFields', () => {
    it('should return provider fields combined with subject, metadata, and computed fields', async () => {
      const checkTypeRows = [
        {
          provider_code: 'equifax',
          provider_name: 'Equifax',
          check_type_code: 'credit_report',
          check_type_name: 'Credit Report',
          ruleFields: [
            { path: 'creditScore', label: 'Credit Score', type: 'number', description: 'FICO score' },
          ],
        },
      ];
      mockedPrisma.$queryRaw.mockResolvedValue(checkTypeRows);

      const fields = await service.getAvailableFields();

      // Should have provider field
      const creditField = fields.find(f => f.path === 'checks.equifax_credit_report.data.creditScore');
      expect(creditField).toBeDefined();
      expect(creditField!.type).toBe('number');
      expect(creditField!.provider).toBe('equifax');

      // Should have subject fields
      const subjectType = fields.find(f => f.path === 'subject.type');
      expect(subjectType).toBeDefined();

      // Should have computed fields
      const riskScore = fields.find(f => f.path === 'riskScore');
      expect(riskScore).toBeDefined();
      expect(riskScore!.type).toBe('number');
    });

    it('should handle ruleFields as string (JSON parse)', async () => {
      const checkTypeRows = [
        {
          provider_code: 'ofac',
          provider_name: 'OFAC',
          check_type_code: 'aml_screening',
          check_type_name: 'AML Screening',
          ruleFields: JSON.stringify([
            { path: 'watchlistMatch', label: 'Watchlist Match', type: 'boolean' },
          ]),
        },
      ];
      mockedPrisma.$queryRaw.mockResolvedValue(checkTypeRows);

      const fields = await service.getAvailableFields();

      const watchlistField = fields.find(f => f.path.includes('watchlistMatch'));
      expect(watchlistField).toBeDefined();
    });
  });

  // ---------------------------------------------------------------------------
  // getFieldsGroupedByProvider
  // ---------------------------------------------------------------------------
  describe('getFieldsGroupedByProvider', () => {
    it('should group fields by provider key', async () => {
      mockedPrisma.$queryRaw.mockResolvedValue([
        {
          provider_code: 'equifax',
          provider_name: 'Equifax',
          check_type_code: 'credit_report',
          check_type_name: 'Credit Report',
          ruleFields: [{ path: 'creditScore', label: 'Credit Score', type: 'number' }],
        },
      ]);

      const grouped = await service.getFieldsGroupedByProvider();

      expect(grouped).toHaveProperty('equifax');
      expect(grouped).toHaveProperty('system');
      expect(grouped['equifax'].length).toBeGreaterThan(0);
    });
  });

  // ---------------------------------------------------------------------------
  // getOperatorsForType
  // ---------------------------------------------------------------------------
  describe('getOperatorsForType', () => {
    it('should return numeric operators for number type', () => {
      const ops = service.getOperatorsForType('number');

      const opValues = ops.map(o => o.value);
      expect(opValues).toContain('equals');
      expect(opValues).toContain('greater_than');
      expect(opValues).toContain('less_than');
    });

    it('should return string operators for string type', () => {
      const ops = service.getOperatorsForType('string');

      const opValues = ops.map(o => o.value);
      expect(opValues).toContain('contains');
      expect(opValues).toContain('in_list');
      expect(opValues).toContain('regex');
    });

    it('should return boolean operators for boolean type', () => {
      const ops = service.getOperatorsForType('boolean');

      const opValues = ops.map(o => o.value);
      expect(opValues).toContain('is_true');
      expect(opValues).toContain('is_false');
    });

    it('should return array operators for array type', () => {
      const ops = service.getOperatorsForType('array');

      const opValues = ops.map(o => o.value);
      expect(opValues).toContain('contains');
      expect(opValues).toContain('not_contains');
      expect(opValues).toContain('is_null');
      expect(opValues).not.toContain('equals');
    });

    it('should return common operators for unknown type', () => {
      const ops = service.getOperatorsForType('unknown');

      const opValues = ops.map(o => o.value);
      expect(opValues).toContain('equals');
      expect(opValues).toContain('not_equals');
      expect(opValues).not.toContain('greater_than');
    });
  });
});
