import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ExecutorService } from './executor.service';
import { FormFlowService } from './form-flow.service';
import { PipelineExecutorService, PipelineExecutionResult, PipelineAudit, DecisionRuleAuditEntry } from './pipeline-executor.service';
import { prisma } from '@salis/database';
import {
  FormFlow,
  FormSection,
  FormFlowSubmission,
  SubmitSectionDto,
  DataContext,
  EnrichmentPipeline,
  DecisionRule,
} from '../dto';

jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

const mockPrisma = prisma as jest.Mocked<typeof prisma>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const FORM_FLOW_ID = 'ff-1111';
const SUBMISSION_ID = 'sub-2222';

function makeSection(overrides: Partial<FormSection> = {}): FormSection {
  return {
    id: 'section-1',
    name: 'Basic Info',
    order: 1,
    sectionType: 'visible',
    trigger: { type: 'initial' },
    fields: [],
    ...overrides,
  };
}

function makeFormFlow(overrides: Partial<FormFlow> = {}): FormFlow {
  return {
    id: FORM_FLOW_ID,
    tenantId: TENANT_ID,
    name: 'Test Flow',
    slug: 'test-flow',
    sections: [makeSection()],
    settings: {},
    isPublished: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeSubmission(overrides: Partial<FormFlowSubmission> = {}): FormFlowSubmission {
  return {
    id: SUBMISSION_ID,
    formFlowId: FORM_FLOW_ID,
    tenantId: TENANT_ID,
    status: 'in_progress',
    currentSectionId: 'section-1',
    sectionStates: { 'section-1': { status: 'active' } },
    collectedData: {},
    verificationIds: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makePipeline(overrides: Partial<EnrichmentPipeline> = {}): EnrichmentPipeline {
  return {
    id: 'pipeline-1',
    name: 'KYB Pipeline',
    triggerAfterSections: ['section-1'],
    enrichments: [
      {
        id: 'enr-1',
        name: 'CR Lookup',
        provider: 'wathiq',
        checkType: 'cr_lookup',
        inputMapping: { crNumber: 'input.crNumber' },
        outputKey: 'wathiq',
      },
    ],
    onComplete: { type: 'evaluate_decision_rules' },
    ...overrides,
  };
}

function makeDecisionRule(overrides: Partial<DecisionRule> = {}): DecisionRule {
  return {
    id: 'rule-1',
    name: 'Auto Approve',
    priority: 1,
    conditions: { logic: 'AND', conditions: [{ field: 'wathiq.status', operator: 'equals', value: 'success' }] },
    action: { type: 'approve', message: 'Approved' },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Service under test
// ---------------------------------------------------------------------------

let service: ExecutorService;
let mockFormFlowService: jest.Mocked<Partial<FormFlowService>>;
let mockPipelineExecutor: jest.Mocked<Partial<PipelineExecutorService>>;

beforeEach(() => {
  jest.clearAllMocks();

  mockFormFlowService = {
    getFormFlow: jest.fn(),
    getPublicFormFlowBySlug: jest.fn(),
  };

  mockPipelineExecutor = {
    executePipeline: jest.fn(),
    evaluateDecisionRules: jest.fn(),
    evaluateDecisionRulesWithAudit: jest.fn(),
  };

  service = new ExecutorService(
    mockFormFlowService as any,
    mockPipelineExecutor as any,
  );
});

// ==========================================================================
// getTenantSchema (private, tested indirectly through DB call params)
// ==========================================================================

describe('ExecutorService', () => {

  describe('getTenantSchema (private)', () => {
    it('should replace hyphens with underscores and prepend tenant_', async () => {
      const formFlow = makeFormFlow();
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: 'new-id',
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: 'section-1',
        sectionStates: { 'section-1': { status: 'active' } },
        collectedData: {},
        verificationIds: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }]);

      await service.startSubmission(TENANT_ID, FORM_FLOW_ID);

      const insertCall = mockPrisma.$executeRawUnsafe.mock.calls[0][0] as string;
      expect(insertCall).toContain('tenant_00000000_0000_0000_0000_000000000001');
    });

    it('should handle tenant IDs without hyphens', async () => {
      const tenantId = 'simpletenant';
      const formFlow = makeFormFlow({ tenantId });
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: 'new-id',
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: 'section-1',
        sectionStates: {},
        collectedData: {},
        verificationIds: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }]);

      await service.startSubmission(tenantId, FORM_FLOW_ID);

      const insertCall = mockPrisma.$executeRawUnsafe.mock.calls[0][0] as string;
      expect(insertCall).toContain('tenant_simpletenant');
    });
  });

  // ========================================================================
  // startSubmission
  // ========================================================================

  describe('startSubmission', () => {
    it('should set initial section to active and others to pending', async () => {
      const section1 = makeSection({ id: 'sec-init', trigger: { type: 'initial' }, order: 1 });
      const section2 = makeSection({ id: 'sec-2', trigger: { type: 'on_workflow_result' }, order: 2 });
      const formFlow = makeFormFlow({ sections: [section1, section2] });

      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: 'new-id',
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: 'sec-init',
        sectionStates: { 'sec-init': { status: 'active' }, 'sec-2': { status: 'pending' } },
        collectedData: {},
        verificationIds: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }]);

      await service.startSubmission(TENANT_ID, FORM_FLOW_ID);

      // Verify the INSERT includes the correct section states
      const insertArgs = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const sectionStatesJson = insertArgs[4]; // 4th positional param = sectionStates JSON
      const parsed = JSON.parse(sectionStatesJson);
      expect(parsed['sec-init'].status).toBe('active');
      expect(parsed['sec-2'].status).toBe('pending');
    });

    it('should create submission via $executeRawUnsafe INSERT', async () => {
      const formFlow = makeFormFlow();
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: 'returned-id',
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: 'section-1',
        sectionStates: {},
        collectedData: {},
        verificationIds: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }]);

      const result = await service.startSubmission(TENANT_ID, FORM_FLOW_ID);

      expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalledTimes(1);
      const sql = mockPrisma.$executeRawUnsafe.mock.calls[0][0] as string;
      expect(sql).toContain('INSERT INTO');
      expect(sql).toContain('form_flow_submissions');
      expect(result.id).toBe('returned-id');
    });

    it('should throw BadRequestException when no initial section exists', async () => {
      const formFlow = makeFormFlow({
        sections: [makeSection({ id: 'sec-manual', trigger: { type: 'manual' } })],
      });
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);

      await expect(service.startSubmission(TENANT_ID, FORM_FLOW_ID))
        .rejects
        .toThrow(BadRequestException);
    });
  });

  // ========================================================================
  // getSubmission
  // ========================================================================

  describe('getSubmission', () => {
    it('should return a correctly mapped submission', async () => {
      const now = new Date();
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: SUBMISSION_ID,
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: 'section-1',
        sectionStates: { 'section-1': { status: 'active' } },
        collectedData: { name: 'John' },
        verificationIds: ['v-1'],
        createdAt: now,
        updatedAt: now,
      }]);

      const result = await service.getSubmission(TENANT_ID, SUBMISSION_ID);

      expect(result.id).toBe(SUBMISSION_ID);
      expect(result.tenantId).toBe(TENANT_ID);
      expect(result.formFlowId).toBe(FORM_FLOW_ID);
      expect(result.status).toBe('in_progress');
      expect(result.collectedData).toEqual({ name: 'John' });
      expect(result.verificationIds).toEqual(['v-1']);
    });

    it('should throw NotFoundException when not found', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(service.getSubmission(TENANT_ID, 'nonexistent'))
        .rejects
        .toThrow(NotFoundException);
    });

    it('should build correct SQL query with tenant schema', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: SUBMISSION_ID,
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: null,
        sectionStates: null,
        collectedData: null,
        verificationIds: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }]);

      await service.getSubmission(TENANT_ID, SUBMISSION_ID);

      const sql = mockPrisma.$queryRawUnsafe.mock.calls[0][0] as string;
      expect(sql).toContain('tenant_00000000_0000_0000_0000_000000000001');
      expect(sql).toContain('form_flow_submissions');
      expect(mockPrisma.$queryRawUnsafe.mock.calls[0][1]).toBe(SUBMISSION_ID);
    });

    it('should default null fields to empty objects/arrays', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: SUBMISSION_ID,
        formFlowId: FORM_FLOW_ID,
        status: 'in_progress',
        currentSectionId: null,
        sectionStates: null,
        collectedData: null,
        verificationIds: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }]);

      const result = await service.getSubmission(TENANT_ID, SUBMISSION_ID);

      expect(result.sectionStates).toEqual({});
      expect(result.collectedData).toEqual({});
      expect(result.verificationIds).toEqual([]);
    });
  });

  // ========================================================================
  // updateSubmission (private, tested indirectly)
  // ========================================================================

  describe('updateSubmission (private, via submitSection)', () => {
    // We'll verify updateSubmission behavior indirectly by checking $executeRawUnsafe calls
    // after submitSection runs (the second call is the UPDATE).

    function setupBasicSubmitSection(formFlow: FormFlow, submission: FormFlowSubmission) {
      // getSubmission is called first (SELECT)
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
    }

    it('should build SET clauses for all provided update fields', async () => {
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      // No onComplete, no pipelines => legacy path, no next section => default success
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({ currentSectionId: 'sec-1', sectionStates: { 'sec-1': { status: 'active' } } });
      setupBasicSubmitSection(formFlow, submission);

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: { name: 'Alice' },
      });

      // The updateSubmission call is $executeRawUnsafe
      expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalled();
      const updateCall = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const updateSql = updateCall[0] as string;
      expect(updateSql).toContain('UPDATE');
      expect(updateSql).toContain('status');
      expect(updateSql).toContain('section_states');
      expect(updateSql).toContain('collected_data');
      expect(updateSql).toContain('verification_ids');
    });

    it('should JSON.stringify jsonb fields (sectionStates, collectedData, verificationIds)', async () => {
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({ currentSectionId: 'sec-1', sectionStates: { 'sec-1': { status: 'active' } } });
      setupBasicSubmitSection(formFlow, submission);

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: { name: 'Bob' },
      });

      const updateCall = mockPrisma.$executeRawUnsafe.mock.calls[0];
      // The positional args after the SQL should include JSON strings for sectionStates, collectedData, verificationIds
      const args = updateCall.slice(1);
      // Find the JSON-serialized args (strings containing '{')
      const jsonArgs = args.filter((a: unknown) => typeof a === 'string' && (a as string).startsWith('{') || (a as string).startsWith('['));
      expect(jsonArgs.length).toBeGreaterThanOrEqual(1);
      // Each should be valid JSON
      for (const jsonArg of jsonArgs) {
        expect(() => JSON.parse(jsonArg as string)).not.toThrow();
      }
    });

    it('should handle partial updates correctly', async () => {
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({ currentSectionId: 'sec-1', sectionStates: { 'sec-1': { status: 'active' } } });
      setupBasicSubmitSection(formFlow, submission);

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalled();
      const updateSql = mockPrisma.$executeRawUnsafe.mock.calls[0][0] as string;
      expect(updateSql).toContain('updated_at = NOW()');
    });
  });

  // ========================================================================
  // submitSection
  // ========================================================================

  describe('submitSection', () => {

    function setupSubmitMocks(formFlow: FormFlow, submission: FormFlowSubmission) {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
    }

    // ------------------------------------------------------------------
    // Validation
    // ------------------------------------------------------------------

    it('should throw BadRequestException when section not found', async () => {
      const formFlow = makeFormFlow({ sections: [makeSection({ id: 'sec-1' })] });
      const submission = makeSubmission();
      setupSubmitMocks(formFlow, submission);

      await expect(service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'nonexistent-section',
        data: {},
      })).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when section is not active', async () => {
      const formFlow = makeFormFlow({ sections: [makeSection({ id: 'sec-1' })] });
      const submission = makeSubmission({
        sectionStates: { 'sec-1': { status: 'pending' } },
      });
      setupSubmitMocks(formFlow, submission);

      await expect(service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      })).rejects.toThrow(BadRequestException);
    });

    // ------------------------------------------------------------------
    // Collected data merging
    // ------------------------------------------------------------------

    it('should merge submitted data with existing collected data', async () => {
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
        collectedData: { existingField: 'old' },
      });
      setupSubmitMocks(formFlow, submission);

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: { newField: 'new' },
      });

      // The UPDATE call collectedData should contain both old and new
      const updateArgs = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const allArgs = updateArgs.slice(1);
      // Find the collectedData JSON arg — it's the one that contains both fields
      const collectedDataArg = allArgs.find((a: unknown) => {
        if (typeof a !== 'string') return false;
        try {
          const parsed = JSON.parse(a as string);
          return parsed.existingField !== undefined && parsed.newField !== undefined;
        } catch { return false; }
      });
      expect(collectedDataArg).toBeDefined();
      const parsed = JSON.parse(collectedDataArg as string);
      expect(parsed.existingField).toBe('old');
      expect(parsed.newField).toBe('new');
    });

    // ------------------------------------------------------------------
    // Legacy: trigger_workflow
    // ------------------------------------------------------------------

    it('should call executeWorkflow for onComplete type trigger_workflow', async () => {
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: {
          type: 'trigger_workflow',
          workflowId: 'wf-1',
          inputMappings: [{ source: 'crNumber', target: 'crNumber' }],
        },
      });
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
        collectedData: { crNumber: '12345' },
      });
      setupSubmitMocks(formFlow, submission);

      // Mock axios (used by executeWorkflow)
      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            verification: { id: 'ver-123' },
            decision: { decision: 'approved', riskScore: 10, reasons: [], riskLevel: 'low' },
            checks: [{ stepId: 'step1', resultData: { companyName: 'Acme' } }],
          },
        },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: { crNumber: '12345' },
      });

      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
      const axiosCallUrl = mockedAxios.post.mock.calls[0][0] as string;
      expect(axiosCallUrl).toContain('/api/v1/orchestrator/execute-v2');
    });

    // ------------------------------------------------------------------
    // run_pipeline
    // ------------------------------------------------------------------

    it('should call pipelineExecutor.executePipeline for onComplete type run_pipeline', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      const pipelineResult: PipelineExecutionResult = {
        context: { input: {} },
        action: { type: 'decision', decision: 'approve', message: 'OK' },
      };
      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue(pipelineResult);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: { crNumber: '12345' },
      });

      expect(mockPipelineExecutor.executePipeline).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
    });

    it('should throw BadRequestException when pipeline not found for run_pipeline', async () => {
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'nonexistent-pipe' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      await expect(service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      })).rejects.toThrow(BadRequestException);
    });

    it('should store _dataContext without input (avoids circular ref) for run_pipeline', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      const pipelineResult: PipelineExecutionResult = {
        context: { input: { crNumber: '12345' }, wathiq: { status: 'success', data: { name: 'Acme' } } },
        action: { type: 'decision', decision: 'approve', message: 'OK' },
      };
      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue(pipelineResult);

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: { crNumber: '12345' },
      });

      // Check the UPDATE call's collectedData arg
      const updateArgs = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const allArgs = updateArgs.slice(1);
      const collectedDataArg = allArgs.find((a: unknown) => {
        if (typeof a !== 'string') return false;
        try {
          const parsed = JSON.parse(a as string);
          return parsed._dataContext !== undefined;
        } catch { return false; }
      });
      expect(collectedDataArg).toBeDefined();
      const parsed = JSON.parse(collectedDataArg as string);
      // _dataContext should NOT contain 'input'
      expect(parsed._dataContext.input).toBeUndefined();
      // But should contain enrichment results
      expect(parsed._dataContext.wathiq).toBeDefined();
    });

    // ------------------------------------------------------------------
    // evaluate_rules
    // ------------------------------------------------------------------

    it('should call evaluateDecisionRules for onComplete type evaluate_rules', async () => {
      const rules: DecisionRule[] = [makeDecisionRule()];
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'evaluate_rules' },
      });
      const formFlow = makeFormFlow({ sections: [section], decisionRules: rules });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.evaluateDecisionRules as jest.Mock).mockReturnValue({
        type: 'approve',
        message: 'All good',
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(mockPipelineExecutor.evaluateDecisionRules).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
    });

    // ------------------------------------------------------------------
    // Auto-execute (no onComplete, pipelines exist)
    // ------------------------------------------------------------------

    it('should auto-execute all pipelines sequentially when no onComplete configured', async () => {
      const pipeline1 = makePipeline({ id: 'pipe-1', name: 'Pipeline 1' });
      const pipeline2 = makePipeline({ id: 'pipe-2', name: 'Pipeline 2' });
      const rules: DecisionRule[] = [makeDecisionRule()];
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      // No onComplete on section
      const formFlow = makeFormFlow({
        sections: [section],
        pipelines: [pipeline1, pipeline2],
        decisionRules: rules,
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock)
        .mockResolvedValueOnce({
          context: { input: {}, pipe1_result: { status: 'success' } },
          action: { type: 'evaluate_decision_rules' },
          audit: { pipelineId: 'pipe-1', pipelineName: 'Pipeline 1', startedAt: '', completedAt: '', enrichments: [] },
        })
        .mockResolvedValueOnce({
          context: { input: {}, pipe1_result: { status: 'success' }, pipe2_result: { status: 'success' } },
          action: { type: 'evaluate_decision_rules' },
          audit: { pipelineId: 'pipe-2', pipelineName: 'Pipeline 2', startedAt: '', completedAt: '', enrichments: [] },
        });

      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: { type: 'approve', message: 'Auto approved' },
        audit: [{ ruleId: 'rule-1', ruleName: 'Auto Approve', priority: 1, matched: true, action: { type: 'approve' }, logic: 'AND', conditionResults: [] }],
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(mockPipelineExecutor.executePipeline).toHaveBeenCalledTimes(2);
      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
    });

    it('should store _pipelineAudit with pipelines, decisionRules, finalDecision on auto-execute', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const rules: DecisionRule[] = [makeDecisionRule()];
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline], decisionRules: rules });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
        audit: { pipelineId: 'pipe-1', pipelineName: 'KYB Pipeline', startedAt: '', completedAt: '', enrichments: [] },
      });

      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: { type: 'deny', reason: 'High risk' },
        audit: [{ ruleId: 'rule-1', ruleName: 'Deny Rule', priority: 1, matched: true, action: { type: 'deny' }, logic: 'AND', conditionResults: [] }],
      });

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      // Find collectedData in the UPDATE call
      const updateArgs = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const allArgs = updateArgs.slice(1);
      const collectedDataArg = allArgs.find((a: unknown) => {
        if (typeof a !== 'string') return false;
        try {
          const parsed = JSON.parse(a as string);
          return parsed._pipelineAudit !== undefined;
        } catch { return false; }
      });
      expect(collectedDataArg).toBeDefined();
      const parsed = JSON.parse(collectedDataArg as string);
      expect(parsed._pipelineAudit.pipelines).toHaveLength(1);
      expect(parsed._pipelineAudit.decisionRules).toHaveLength(1);
      expect(parsed._pipelineAudit.finalDecision.type).toBe('deny');
      expect(parsed._pipelineAudit.executedAt).toBeDefined();
    });

    it('should stop auto-execute chain on non-optional enrichment error and deny', async () => {
      const pipeline = makePipeline({
        id: 'pipe-1',
        enrichments: [
          {
            id: 'enr-1',
            name: 'CR Lookup',
            provider: 'wathiq',
            checkType: 'cr_lookup',
            inputMapping: {},
            outputKey: 'wathiq',
            optional: false,
          },
        ],
      });
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
        audit: {
          pipelineId: 'pipe-1',
          pipelineName: 'KYB Pipeline',
          startedAt: '',
          completedAt: '',
          enrichments: [{ status: 'error', name: 'CR Lookup', error: 'Provider timeout' }],
        },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('failed');
      expect(result.result?.decision).toBe('denied');
    });

    // ------------------------------------------------------------------
    // Pipeline result: decision paths
    // ------------------------------------------------------------------

    it('should map pipeline decision approve to status completed and decision verified', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline], settings: { successMessage: 'You passed!' } });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'decision', decision: 'approve', message: 'Custom approve msg' },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
      expect(result.result?.message).toBe('Custom approve msg');
    });

    it('should map pipeline decision deny to status failed and decision denied', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'decision', decision: 'deny', message: 'Denied by pipeline' },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('failed');
      expect(result.result?.decision).toBe('denied');
      expect(result.result?.message).toBe('Denied by pipeline');
    });

    it('should map pipeline decision review to status pending_review', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'decision', decision: 'review', message: 'Needs review' },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('pending_review');
      expect(result.result?.decision).toBe('review');
    });

    // ------------------------------------------------------------------
    // Pipeline result: goto_section
    // ------------------------------------------------------------------

    it('should activate target section on goto_section pipeline action', async () => {
      const section1 = makeSection({ id: 'sec-1', trigger: { type: 'initial' }, order: 1 });
      const section2 = makeSection({ id: 'sec-2', trigger: { type: 'manual' }, order: 2, name: 'Additional Info' });
      const pipeline = makePipeline({ id: 'pipe-1' });
      const formFlow = makeFormFlow({ sections: [section1, section2], pipelines: [pipeline] });
      const section1WithOnComplete = {
        ...section1,
        onComplete: { type: 'run_pipeline' as const, pipelineId: 'pipe-1' },
      };
      formFlow.sections[0] = section1WithOnComplete;

      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' }, 'sec-2': { status: 'pending' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'goto_section', sectionId: 'sec-2' },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('in_progress');
      expect(result.currentSectionId).toBe('sec-2');
      expect(result.nextSection).toBeDefined();
      expect(result.nextSection?.id).toBe('sec-2');
      expect(result.nextSection?.name).toBe('Additional Info');
    });

    // ------------------------------------------------------------------
    // Pipeline result: run_pipeline (chaining)
    // ------------------------------------------------------------------

    it('should chain pipelines via run_pipeline action type', async () => {
      const pipeline1 = makePipeline({ id: 'pipe-1', name: 'Pipeline 1' });
      const pipeline2 = makePipeline({ id: 'pipe-2', name: 'Pipeline 2' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline1, pipeline2] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      // First pipeline returns run_pipeline
      (mockPipelineExecutor.executePipeline as jest.Mock)
        .mockResolvedValueOnce({
          context: { input: {} },
          action: { type: 'run_pipeline', pipelineId: 'pipe-2' },
          audit: { pipelineId: 'pipe-1', pipelineName: 'Pipeline 1', startedAt: '', completedAt: '', enrichments: [] },
        })
        // Second pipeline returns decision
        .mockResolvedValueOnce({
          context: { input: {} },
          action: { type: 'decision', decision: 'approve', message: 'Chain complete' },
          audit: { pipelineId: 'pipe-2', pipelineName: 'Pipeline 2', startedAt: '', completedAt: '', enrichments: [] },
        });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      // Two pipelines executed
      expect(mockPipelineExecutor.executePipeline).toHaveBeenCalledTimes(2);
      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
    });

    it('should respect max pipeline chain depth of 10', async () => {
      // Create 12 pipelines that all chain to the next
      const pipelines: EnrichmentPipeline[] = [];
      for (let i = 0; i < 12; i++) {
        pipelines.push(makePipeline({ id: `pipe-${i}`, name: `Pipeline ${i}` }));
      }

      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-0' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      // First call returns run_pipeline, then subsequent calls also return run_pipeline
      (mockPipelineExecutor.executePipeline as jest.Mock).mockImplementation(
        (_tenantId: string, pipeline: EnrichmentPipeline, _ctx: DataContext) => {
          const nextIndex = parseInt(pipeline.id.split('-')[1]) + 1;
          return Promise.resolve({
            context: { input: {} },
            action: { type: 'run_pipeline', pipelineId: `pipe-${nextIndex}` },
            audit: { pipelineId: pipeline.id, pipelineName: pipeline.name, startedAt: '', completedAt: '', enrichments: [] },
          });
        },
      );

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      // Should have been called: 1 (initial) + 10 (max chain depth) = 11
      expect(mockPipelineExecutor.executePipeline).toHaveBeenCalledTimes(11);
      // Status remains in_progress since no terminal action was reached
      expect(result.status).toBe('in_progress');
    });

    // ------------------------------------------------------------------
    // Default decision from formFlow.settings.defaultDecision
    // ------------------------------------------------------------------

    it('should use defaultDecision review when no decision rules match and no default set', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const rules: DecisionRule[] = [makeDecisionRule()];
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({
        sections: [section],
        pipelines: [pipeline],
        decisionRules: rules,
        settings: {}, // no defaultDecision
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
      });
      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: null, // No rules matched
        audit: [],
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('pending_review');
      expect(result.result?.decision).toBe('review');
    });

    it('should use defaultDecision approve from settings when no rules match', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const rules: DecisionRule[] = [makeDecisionRule()];
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({
        sections: [section],
        pipelines: [pipeline],
        decisionRules: rules,
        settings: { defaultDecision: 'approve', successMessage: 'All clear!' },
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
      });
      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: null,
        audit: [],
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
      expect(result.result?.message).toBe('All clear!');
    });

    it('should use defaultDecision deny from settings when no rules match', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const rules: DecisionRule[] = [makeDecisionRule()];
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({
        sections: [section],
        pipelines: [pipeline],
        decisionRules: rules,
        settings: { defaultDecision: 'deny', failureMessage: 'Denied by default' },
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
      });
      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: null,
        audit: [],
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('failed');
      expect(result.result?.decision).toBe('denied');
      expect(result.result?.message).toBe('Denied by default');
    });

    // ------------------------------------------------------------------
    // Verification IDs tracked
    // ------------------------------------------------------------------

    it('should track verification IDs from workflow execution', async () => {
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'trigger_workflow', workflowId: 'wf-1' },
      });
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
        verificationIds: ['existing-ver'],
      });
      setupSubmitMocks(formFlow, submission);

      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            verification: { id: 'ver-new-123' },
            decision: { decision: 'approved' },
            checks: [],
          },
        },
      });

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      // Verify the UPDATE includes both verification IDs
      const updateArgs = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const allArgs = updateArgs.slice(1);
      const verIdsArg = allArgs.find((a: unknown) => {
        if (typeof a !== 'string') return false;
        try {
          const parsed = JSON.parse(a as string);
          return Array.isArray(parsed) && parsed.includes('existing-ver');
        } catch { return false; }
      });
      expect(verIdsArg).toBeDefined();
      const parsedVer = JSON.parse(verIdsArg as string);
      expect(parsedVer).toContain('existing-ver');
      expect(parsedVer).toContain('ver-new-123');
    });

    // ------------------------------------------------------------------
    // Legacy: no pipeline result, branch navigation
    // ------------------------------------------------------------------

    it('should default to completed/success when no branches and no next section', async () => {
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' }, order: 99 });
      const formFlow = makeFormFlow({ sections: [section] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
    });

    // ------------------------------------------------------------------
    // Auto-execute: no decision rules, stores null finalDecision
    // ------------------------------------------------------------------

    it('should store null finalDecision in audit when auto-execute has no decision rules', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({ id: 'sec-1', trigger: { type: 'initial' } });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline] });
      // No decisionRules
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupSubmitMocks(formFlow, submission);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
        audit: { pipelineId: 'pipe-1', pipelineName: 'KYB Pipeline', startedAt: '', completedAt: '', enrichments: [] },
      });

      await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      const updateArgs = mockPrisma.$executeRawUnsafe.mock.calls[0];
      const allArgs = updateArgs.slice(1);
      const collectedDataArg = allArgs.find((a: unknown) => {
        if (typeof a !== 'string') return false;
        try {
          const parsed = JSON.parse(a as string);
          return parsed._pipelineAudit !== undefined;
        } catch { return false; }
      });
      expect(collectedDataArg).toBeDefined();
      const parsed = JSON.parse(collectedDataArg as string);
      expect(parsed._pipelineAudit.finalDecision).toBeNull();
      expect(parsed._pipelineAudit.decisionRules).toEqual([]);
    });
  });

  // ========================================================================
  // determineNextSection (private, tested via submitSection legacy path)
  // ========================================================================

  describe('determineNextSection (private)', () => {

    function setupLegacySubmitMocks(formFlow: FormFlow, submission: FormFlowSubmission) {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
    }

    it('should branch to onVerified section for verified workflow result', async () => {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'trigger_workflow', workflowId: 'wf-1' },
        branches: {
          onVerified: { type: 'section', sectionId: 'sec-success' },
          onDenied: { type: 'failure' },
        },
      });
      const sectionSuccess = makeSection({
        id: 'sec-success',
        name: 'Success Page',
        trigger: { type: 'on_workflow_result' },
        order: 2,
        sectionType: 'visible',
      });
      const formFlow = makeFormFlow({ sections: [section1, sectionSuccess] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' }, 'sec-success': { status: 'pending' } },
      });
      setupLegacySubmitMocks(formFlow, submission);

      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            verification: { id: 'ver-1' },
            decision: { decision: 'approved' },
            checks: [],
          },
        },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.currentSectionId).toBe('sec-success');
      expect(result.nextSection?.id).toBe('sec-success');
    });

    it('should branch to failure for denied workflow result', async () => {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'trigger_workflow', workflowId: 'wf-1' },
        branches: {
          onVerified: { type: 'success' },
          onDenied: { type: 'failure' },
        },
      });
      const formFlow = makeFormFlow({ sections: [section1] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupLegacySubmitMocks(formFlow, submission);

      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            verification: { id: 'ver-1' },
            decision: { decision: 'denied' },
            checks: [],
          },
        },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('failed');
      expect(result.result?.decision).toBe('denied');
    });

    it('should default to next section by order when no branches defined', async () => {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        // No branches, no onComplete
      });
      const section2 = makeSection({
        id: 'sec-2',
        name: 'Second Step',
        trigger: { type: 'manual' },
        order: 2,
      });
      const formFlow = makeFormFlow({ sections: [section1, section2] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' }, 'sec-2': { status: 'pending' } },
      });
      setupLegacySubmitMocks(formFlow, submission);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.currentSectionId).toBe('sec-2');
      expect(result.nextSection?.id).toBe('sec-2');
      expect(result.nextSection?.name).toBe('Second Step');
    });

    it('should default to success when no branches and no more sections by order', async () => {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 99,
        // No branches, highest order
      });
      const formFlow = makeFormFlow({ sections: [section1] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupLegacySubmitMocks(formFlow, submission);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('completed');
      expect(result.result?.decision).toBe('verified');
    });

    it('should branch to pending for review workflow result', async () => {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'trigger_workflow', workflowId: 'wf-1' },
        branches: {
          onVerified: { type: 'success' },
          onDenied: { type: 'failure' },
          onReview: { type: 'pending' },
        },
      });
      const formFlow = makeFormFlow({ sections: [section1] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupLegacySubmitMocks(formFlow, submission);

      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            verification: { id: 'ver-1' },
            decision: { decision: 'review' },
            checks: [],
          },
        },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('pending_review');
      expect(result.result?.decision).toBe('review');
    });

    it('should default to success when no matching branch for the result', async () => {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'trigger_workflow', workflowId: 'wf-1' },
        branches: {
          // onError not defined
          onVerified: { type: 'success' },
        },
      });
      const formFlow = makeFormFlow({ sections: [section1] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });
      setupLegacySubmitMocks(formFlow, submission);

      mockedAxios.post.mockResolvedValue({
        data: {
          data: {
            verification: {},
            decision: {},
            checks: [],
          },
        },
      });

      // Error response from workflow
      mockedAxios.post.mockRejectedValue(new Error('Network error'));

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      // executeWorkflow catches errors and returns decision='error'
      // With branches.onError undefined, it defaults to 'success'
      expect(result.status).toBe('completed');
    });
  });

  // ========================================================================
  // prepareFieldsForDisplay (private)
  // ========================================================================

  describe('prepareFieldsForDisplay (private, tested via submitSection)', () => {

    function setupWithGotoSection(
      targetSectionFields: FormFlow['sections'][0]['fields'],
      collectedData: Record<string, unknown> = {},
    ) {
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const section2 = makeSection({
        id: 'sec-2',
        name: 'Target Section',
        trigger: { type: 'manual' },
        order: 2,
        sectionType: 'visible',
        fields: targetSectionFields,
      });
      const pipeline = makePipeline({ id: 'pipe-1' });
      const formFlow = makeFormFlow({ sections: [section1, section2], pipelines: [pipeline] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' }, 'sec-2': { status: 'pending' } },
        collectedData,
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: collectedData },
        action: { type: 'goto_section', sectionId: 'sec-2' },
      });
    }

    it('should return only visible fields', async () => {
      setupWithGotoSection([
        { id: 'f1', name: 'visibleField', label: 'Visible', type: 'text', required: true, source: { type: 'user_input' }, visible: true },
        { id: 'f2', name: 'hiddenField', label: 'Hidden', type: 'text', required: false, source: { type: 'user_input' }, visible: false },
      ]);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.nextSection?.fields).toHaveLength(1);
      expect(result.nextSection?.fields[0].name).toBe('visibleField');
    });

    it('should auto-fill fields with workflow_response source defaultValue', async () => {
      const collectedData = {
        '_workflow_sec-1': {
          data: { companyName: 'Acme Corp' },
          'step.data.companyName': 'Acme Corp',
          companyName: 'Acme Corp',
        },
      };

      setupWithGotoSection(
        [
          {
            id: 'f1',
            name: 'companyName',
            label: 'Company Name',
            type: 'text',
            required: true,
            source: { type: 'workflow_response', sectionId: 'sec-1', fieldPath: 'companyName' },
            visible: true,
          },
        ],
        collectedData,
      );

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.nextSection?.fields).toHaveLength(1);
      expect((result.nextSection?.fields[0] as any).defaultValue).toBe('Acme Corp');
    });

    it('should handle missing field source gracefully', async () => {
      setupWithGotoSection([
        {
          id: 'f1',
          name: 'someField',
          label: 'Some Field',
          type: 'text',
          required: true,
          source: { type: 'workflow_response', sectionId: 'nonexistent', fieldPath: 'foo.bar' },
          visible: true,
        },
      ]);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.nextSection?.fields).toHaveLength(1);
      // Should not have defaultValue set
      expect((result.nextSection?.fields[0] as any).defaultValue).toBeUndefined();
    });

    it('should resolve static value fields', async () => {
      // Static values are handled in prepareAutoFilledData for silent sections,
      // but prepareFieldsForDisplay only does workflow_response. For visible fields,
      // static sources pass through without modification.
      setupWithGotoSection([
        {
          id: 'f1',
          name: 'country',
          label: 'Country',
          type: 'text',
          required: true,
          source: { type: 'static', staticValue: 'Saudi Arabia' },
          visible: true,
        },
      ]);

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      // Static fields pass through as-is in prepareFieldsForDisplay (visible)
      expect(result.nextSection?.fields).toHaveLength(1);
      expect(result.nextSection?.fields[0].name).toBe('country');
    });
  });

  // ========================================================================
  // autoCompleteSilentSections (private, tested directly)
  // ========================================================================

  describe('autoCompleteSilentSections (private)', () => {

    it('should auto-complete silent sections with trigger on_workflow_result', () => {
      const autoComplete = (service as any).autoCompleteSilentSections.bind(service);
      const silentSection = makeSection({
        id: 'sec-silent',
        name: 'Verification Results',
        trigger: { type: 'on_workflow_result' },
        order: 2,
        sectionType: 'silent',
        fields: [
          {
            id: 'f1',
            name: 'companyName',
            label: 'Company',
            type: 'text',
            required: false,
            source: { type: 'workflow_response', fieldPath: 'wathiq.data.name' },
            visible: false,
          },
        ],
      });
      const formFlow = makeFormFlow({ sections: [makeSection(), silentSection] });
      const sectionStates: Record<string, any> = {
        'section-1': { status: 'completed' },
        'sec-silent': { status: 'pending' },
      };
      const collectedData: Record<string, unknown> = {
        _dataContext: { wathiq: { status: 'success', data: { name: 'Acme Corp' } } },
      };

      autoComplete(formFlow, sectionStates, collectedData);

      expect(sectionStates['sec-silent'].status).toBe('completed');
      expect(sectionStates['sec-silent'].data.companyName).toBe('Acme Corp');
    });

    it('should auto-complete silent sections with trigger on_rule_action', () => {
      const autoComplete = (service as any).autoCompleteSilentSections.bind(service);
      const decisionSection = makeSection({
        id: 'sec-decision',
        name: 'Decision',
        trigger: { type: 'on_rule_action' },
        order: 3,
        sectionType: 'silent',
        fields: [],
      });
      const formFlow = makeFormFlow({ sections: [makeSection(), decisionSection] });
      const sectionStates: Record<string, any> = {
        'section-1': { status: 'completed' },
        'sec-decision': { status: 'pending' },
      };
      const collectedData: Record<string, unknown> = {
        _pipelineAudit: {
          finalDecision: { type: 'approve', message: 'All good', matchedRuleName: 'Auto Approve' },
        },
      };

      autoComplete(formFlow, sectionStates, collectedData);

      expect(sectionStates['sec-decision'].status).toBe('completed');
      expect(sectionStates['sec-decision'].data.decision).toBe('approve');
    });

    it('should skip sections that are already completed', () => {
      const autoComplete = (service as any).autoCompleteSilentSections.bind(service);
      const silentSection = makeSection({
        id: 'sec-silent',
        trigger: { type: 'on_workflow_result' },
        order: 2,
        sectionType: 'silent',
        fields: [],
      });
      const formFlow = makeFormFlow({ sections: [makeSection(), silentSection] });
      const sectionStates: Record<string, any> = {
        'section-1': { status: 'completed' },
        'sec-silent': { status: 'completed', data: { old: 'data' } },
      };
      const collectedData: Record<string, unknown> = {
        _dataContext: { wathiq: { status: 'success', data: { name: 'Updated' } } },
      };

      autoComplete(formFlow, sectionStates, collectedData);

      // Already-completed section should retain its old data
      expect(sectionStates['sec-silent'].status).toBe('completed');
      expect(sectionStates['sec-silent'].data.old).toBe('data');
    });

    it('should not auto-complete when no _dataContext and no _pipelineAudit', () => {
      const autoComplete = (service as any).autoCompleteSilentSections.bind(service);
      const silentSection = makeSection({
        id: 'sec-silent',
        trigger: { type: 'on_workflow_result' },
        order: 2,
        sectionType: 'silent',
        fields: [],
      });
      const formFlow = makeFormFlow({ sections: [makeSection(), silentSection] });
      const sectionStates: Record<string, any> = {
        'section-1': { status: 'completed' },
        'sec-silent': { status: 'pending' },
      };
      const collectedData: Record<string, unknown> = {};

      autoComplete(formFlow, sectionStates, collectedData);

      expect(sectionStates['sec-silent'].status).toBe('pending');
    });
  });

  // ========================================================================
  // Pipeline chaining: evaluate_decision_rules via chain
  // ========================================================================

  describe('submitSection - pipeline chain with evaluate_decision_rules', () => {

    it('should evaluate decision rules after pipeline chain reaches evaluate_decision_rules', async () => {
      const pipeline1 = makePipeline({ id: 'pipe-1', name: 'Pipeline 1' });
      const pipeline2 = makePipeline({ id: 'pipe-2', name: 'Pipeline 2' });
      const rules: DecisionRule[] = [makeDecisionRule({ id: 'rule-deny', action: { type: 'deny', reason: 'CR expired' } })];
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({
        sections: [section],
        pipelines: [pipeline1, pipeline2],
        decisionRules: rules,
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

      // Pipeline 1 chains to Pipeline 2
      (mockPipelineExecutor.executePipeline as jest.Mock)
        .mockResolvedValueOnce({
          context: { input: {} },
          action: { type: 'run_pipeline', pipelineId: 'pipe-2' },
          audit: { pipelineId: 'pipe-1', pipelineName: 'Pipeline 1', startedAt: '', completedAt: '', enrichments: [] },
        })
        // Pipeline 2 completes with evaluate_decision_rules
        .mockResolvedValueOnce({
          context: { input: {}, wathiq: { status: 'success' } },
          action: { type: 'evaluate_decision_rules' },
          audit: { pipelineId: 'pipe-2', pipelineName: 'Pipeline 2', startedAt: '', completedAt: '', enrichments: [] },
        });

      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: { type: 'deny', reason: 'CR expired' },
        audit: [{ ruleId: 'rule-deny', ruleName: 'Deny Rule', priority: 1, matched: true, action: { type: 'deny' }, logic: 'AND', conditionResults: [] }],
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('failed');
      expect(result.result?.decision).toBe('denied');
      expect(mockPipelineExecutor.evaluateDecisionRulesWithAudit).toHaveBeenCalledTimes(1);
    });
  });

  // ========================================================================
  // Pipeline chain: goto_section via chain
  // ========================================================================

  describe('submitSection - pipeline chain with goto_section', () => {

    it('should navigate to target section when chained pipeline returns goto_section', async () => {
      const pipeline1 = makePipeline({ id: 'pipe-1', name: 'Pipeline 1' });
      const pipeline2 = makePipeline({ id: 'pipe-2', name: 'Pipeline 2' });
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const section2 = makeSection({
        id: 'sec-target',
        name: 'Additional Docs',
        trigger: { type: 'manual' },
        order: 2,
        sectionType: 'visible',
        fields: [],
      });
      const formFlow = makeFormFlow({ sections: [section1, section2], pipelines: [pipeline1, pipeline2] });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' }, 'sec-target': { status: 'pending' } },
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

      (mockPipelineExecutor.executePipeline as jest.Mock)
        .mockResolvedValueOnce({
          context: { input: {} },
          action: { type: 'run_pipeline', pipelineId: 'pipe-2' },
          audit: { pipelineId: 'pipe-1', pipelineName: 'Pipeline 1', startedAt: '', completedAt: '', enrichments: [] },
        })
        .mockResolvedValueOnce({
          context: { input: {} },
          action: { type: 'goto_section', sectionId: 'sec-target' },
          audit: { pipelineId: 'pipe-2', pipelineName: 'Pipeline 2', startedAt: '', completedAt: '', enrichments: [] },
        });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.currentSectionId).toBe('sec-target');
      expect(result.nextSection?.id).toBe('sec-target');
      expect(result.nextSection?.name).toBe('Additional Docs');
    });
  });

  // ========================================================================
  // evaluate_decision_rules action type from pipeline (not auto-execute)
  // ========================================================================

  describe('submitSection - evaluate_decision_rules from pipeline action', () => {

    it('should evaluate rules and use defaultDecision when no rules defined', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      // No decisionRules defined
      const formFlow = makeFormFlow({
        sections: [section],
        pipelines: [pipeline],
        settings: { defaultDecision: 'deny', failureMessage: 'No rules found' },
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.status).toBe('failed');
      expect(result.result?.decision).toBe('denied');
      expect(result.result?.message).toBe('No rules found');
    });

    it('should handle goto_section decision rule action', async () => {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section1 = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        order: 1,
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const section2 = makeSection({
        id: 'sec-extra',
        name: 'Extra Verification',
        trigger: { type: 'manual' },
        order: 2,
        sectionType: 'visible',
        fields: [],
      });
      const rules: DecisionRule[] = [
        makeDecisionRule({ id: 'rule-goto', action: { type: 'goto_section', sectionId: 'sec-extra' } }),
      ];
      const formFlow = makeFormFlow({
        sections: [section1, section2],
        pipelines: [pipeline],
        decisionRules: rules,
      });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' }, 'sec-extra': { status: 'pending' } },
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'evaluate_decision_rules' },
      });

      (mockPipelineExecutor.evaluateDecisionRulesWithAudit as jest.Mock).mockReturnValue({
        action: { type: 'goto_section', sectionId: 'sec-extra' },
        audit: [{ ruleId: 'rule-goto', ruleName: 'Goto Rule', priority: 1, matched: true, action: { type: 'goto_section', sectionId: 'sec-extra' }, logic: 'AND', conditionResults: [] }],
      });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.currentSectionId).toBe('sec-extra');
      expect(result.nextSection?.id).toBe('sec-extra');
    });
  });

  // ========================================================================
  // Settings message fallbacks
  // ========================================================================

  describe('submitSection - settings message fallbacks', () => {

    function setupPipelineDecision(decision: 'approve' | 'deny' | 'review', settings: FormFlow['settings']) {
      const pipeline = makePipeline({ id: 'pipe-1' });
      const section = makeSection({
        id: 'sec-1',
        trigger: { type: 'initial' },
        onComplete: { type: 'run_pipeline', pipelineId: 'pipe-1' },
      });
      const formFlow = makeFormFlow({ sections: [section], pipelines: [pipeline], settings });
      const submission = makeSubmission({
        currentSectionId: 'sec-1',
        sectionStates: { 'sec-1': { status: 'active' } },
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValue([{
        id: submission.id,
        formFlowId: submission.formFlowId,
        status: submission.status,
        currentSectionId: submission.currentSectionId,
        sectionStates: submission.sectionStates,
        collectedData: submission.collectedData,
        verificationIds: submission.verificationIds,
        createdAt: submission.createdAt,
        updatedAt: submission.updatedAt,
      }]);
      (mockFormFlowService.getFormFlow as jest.Mock).mockResolvedValue(formFlow);
      mockPrisma.$executeRawUnsafe.mockResolvedValue(1);

      (mockPipelineExecutor.executePipeline as jest.Mock).mockResolvedValue({
        context: { input: {} },
        action: { type: 'decision', decision, message: undefined },
      });
    }

    it('should use settings.successMessage as fallback for approve', async () => {
      setupPipelineDecision('approve', { successMessage: 'Custom success!' });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.result?.message).toBe('Custom success!');
    });

    it('should use default successMessage when settings not provided', async () => {
      setupPipelineDecision('approve', {});

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.result?.message).toBe('Verification successful!');
    });

    it('should use settings.failureMessage as fallback for deny', async () => {
      setupPipelineDecision('deny', { failureMessage: 'Custom failure!' });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.result?.message).toBe('Custom failure!');
    });

    it('should use settings.pendingMessage as fallback for review', async () => {
      setupPipelineDecision('review', { pendingMessage: 'Custom pending!' });

      const result = await service.submitSection(TENANT_ID, {
        submissionId: SUBMISSION_ID,
        sectionId: 'sec-1',
        data: {},
      });

      expect(result.result?.message).toBe('Custom pending!');
    });
  });

});
