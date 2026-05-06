import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { prisma, withTenantContext } from '@salis/database';
import axios from 'axios';
import { OrchestratorService } from './orchestrator.service';
import { ProviderExecutorService } from './provider-executor.service';
import { VerificationService } from './verification.service';

jest.mock('axios');

const mockAxios = axios as jest.Mocked<typeof axios>;
const mockPrisma = prisma as jest.Mocked<typeof prisma>;

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

function makeSubject(overrides: Record<string, unknown> = {}) {
  return {
    type: 'individual' as const,
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    ssn: '123-45-6789',
    dateOfBirth: '1990-01-15',
    ...overrides,
  };
}

function makeDto(overrides: Record<string, unknown> = {}) {
  return {
    workflowId: 'wf-001',
    subject: makeSubject(),
    metadata: { source: 'test' },
    ...overrides,
  };
}

function makeVerificationRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ver-001',
    workflowId: 'wf-001',
    status: 'pending',
    subjectType: 'individual',
    decisionReasons: [],
    metadata: {},
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCheckRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'chk-001',
    verificationId: 'ver-001',
    stepId: 'step-1',
    providerCode: 'equifax',
    checkType: 'credit_check',
    status: 'completed',
    resultCode: 'CREDIT_REPORT_RETRIEVED',
    resultData: { creditScore: 720 },
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeStep(overrides: Record<string, unknown> = {}) {
  return {
    id: 'step-1',
    name: 'Credit Check',
    providerCode: 'equifax',
    checkType: 'credit_check',
    required: true,
    timeout: 30,
    ...overrides,
  };
}

function makeStepV2(overrides: Record<string, unknown> = {}) {
  return {
    ...makeStep(),
    rules: [],
    ...overrides,
  };
}

function makeStepRule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rule-1',
    name: 'Low Credit Score',
    priority: 10,
    conditions: {
      logic: 'AND' as const,
      conditions: [
        { field: 'step.data.creditScore', operator: 'less_than', value: 600 },
      ],
    },
    action: {
      decision: 'deny' as const,
      reason: 'Credit score too low',
      riskScoreModifier: 30,
    },
    ...overrides,
  };
}

const TENANT_ID = 'tenant-001';

// ---------------------------------------------------------------------------
// Mock services
// ---------------------------------------------------------------------------

const mockProviderExecutor = {
  executeCheck: jest.fn(),
};

const mockVerificationService = {
  create: jest.fn(),
  updateStatus: jest.fn(),
  createCheck: jest.fn(),
  updateCheck: jest.fn(),
  getChecks: jest.fn(),
  findById: jest.fn(),
  findByIdWithDetails: jest.fn(),
  list: jest.fn(),
};

describe('OrchestratorService', () => {
  let service: OrchestratorService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrchestratorService,
        { provide: ProviderExecutorService, useValue: mockProviderExecutor },
        { provide: VerificationService, useValue: mockVerificationService },
      ],
    }).compile();

    service = module.get<OrchestratorService>(OrchestratorService);
  });

  // ==========================================================================
  // execute() — V1
  // ==========================================================================

  describe('execute()', () => {
    const workflowDef = {
      steps: [makeStep()],
      settings: { executeParallel: false, stopOnFirstFailure: false },
    };

    beforeEach(() => {
      // Workflow lookup returns the definition
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflowDef }]);
      // Tenant provider config lookup
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);

      mockVerificationService.create.mockResolvedValue(makeVerificationRecord());
      mockVerificationService.updateStatus.mockResolvedValue(makeVerificationRecord({ status: 'in_progress' }));
      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      mockVerificationService.updateCheck.mockResolvedValue(makeCheckRecord());
      mockProviderExecutor.executeCheck.mockResolvedValue({
        status: 'success',
        resultCode: 'CREDIT_REPORT_RETRIEVED',
        data: { creditScore: 720 },
        latencyMs: 150,
      });
      // Decision engine response
      mockAxios.post.mockResolvedValue({
        data: { decision: 'approved', reasons: ['All checks passed'], riskScore: 15, riskLevel: 'low' },
      });
    });

    it('should fetch workflow definition and create verification', async () => {
      const result = await service.execute(makeDto() as any, TENANT_ID);

      expect(mockPrisma.$queryRaw).toHaveBeenCalled();
      expect(mockVerificationService.create).toHaveBeenCalledWith(expect.objectContaining({ workflowId: 'wf-001' }), TENANT_ID);
      expect(result.verification).toBeDefined();
    });

    it('should throw BadRequestException when workflow not found', async () => {
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([]); // no workflow found

      await expect(service.execute(makeDto() as any, TENANT_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('should update verification status to in_progress', async () => {
      await service.execute(makeDto() as any, TENANT_ID);

      expect(mockVerificationService.updateStatus).toHaveBeenCalledWith(
        'ver-001', TENANT_ID, 'in_progress',
      );
    });

    it('should execute steps sequentially by default', async () => {
      const twoStepDef = {
        steps: [makeStep({ id: 'step-1' }), makeStep({ id: 'step-2', providerCode: 'veriff', checkType: 'identity_check' })],
        settings: { executeParallel: false },
      };
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: twoStepDef }]);

      mockVerificationService.createCheck
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-1', stepId: 'step-1', status: 'pending' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-2', stepId: 'step-2', status: 'pending' }));

      mockVerificationService.updateCheck
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-1', status: 'running' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-1', status: 'completed' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-2', status: 'running' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-2', status: 'completed' }));

      await service.execute(makeDto() as any, TENANT_ID);

      expect(mockProviderExecutor.executeCheck).toHaveBeenCalledTimes(2);
    });

    it('should execute steps in parallel when executeParallel is true', async () => {
      const parallelDef = {
        steps: [makeStep({ id: 's1' }), makeStep({ id: 's2' })],
        settings: { executeParallel: true },
      };
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: parallelDef }]);

      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      mockVerificationService.updateCheck.mockResolvedValue(makeCheckRecord());

      await service.execute(makeDto() as any, TENANT_ID);

      // Both steps should be initiated (parallel via Promise.all)
      expect(mockProviderExecutor.executeCheck).toHaveBeenCalledTimes(2);
    });

    it('should call decision engine with correct context', async () => {
      await service.execute(makeDto() as any, TENANT_ID);

      expect(mockAxios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/decisions/evaluate'),
        expect.objectContaining({
          verificationId: 'ver-001',
          workflowId: 'wf-001',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-tenant-id': TENANT_ID }),
        }),
      );
    });

    it('should update verification with decision result', async () => {
      const result = await service.execute(makeDto() as any, TENANT_ID);

      // The last updateStatus call should include the decision
      const updateCalls = mockVerificationService.updateStatus.mock.calls;
      const lastCall = updateCalls[updateCalls.length - 1];
      expect(lastCall[2]).toBe('completed'); // status
      expect(lastCall[3]).toEqual(expect.objectContaining({
        finalDecision: 'approved',
        riskScore: 15,
      }));
      expect(result.decision).toBeDefined();
    });

    it('should mark verification as failed and re-throw on execution error', async () => {
      mockProviderExecutor.executeCheck.mockRejectedValue(new Error('Provider timeout'));
      // createCheck still resolves so that executeStep gets into the try
      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      // updateCheck for "running" succeeds, but the provider fails
      mockVerificationService.updateCheck.mockRejectedValue(new Error('Provider timeout'));

      await expect(service.execute(makeDto() as any, TENANT_ID)).rejects.toThrow('Provider timeout');
      expect(mockVerificationService.updateStatus).toHaveBeenCalledWith('ver-001', TENANT_ID, 'failed');
    });

    it('should stop on first failure when stopOnFirstFailure is set', async () => {
      const stopDef = {
        steps: [makeStep({ id: 's1', required: true }), makeStep({ id: 's2' })],
        settings: { stopOnFirstFailure: true },
      };
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: stopDef }]);

      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      // First step fails
      mockProviderExecutor.executeCheck.mockResolvedValueOnce({
        status: 'error',
        resultCode: 'PROVIDER_ERROR',
        data: {},
        latencyMs: 100,
      });
      mockVerificationService.updateCheck.mockResolvedValue(makeCheckRecord({ status: 'failed' }));

      await service.execute(makeDto() as any, TENANT_ID);

      // Should only execute 1 step because it stops on first failure
      expect(mockProviderExecutor.executeCheck).toHaveBeenCalledTimes(1);
    });
  });

  // ==========================================================================
  // executeV2()
  // ==========================================================================

  describe('executeV2()', () => {
    const makeV2Workflow = (overrides: Record<string, unknown> = {}) => ({
      version: 2,
      steps: [makeStepV2()],
      settings: { defaultDecision: 'approved' },
      ...overrides,
    });

    beforeEach(() => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: makeV2Workflow() }]);
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
      mockPrisma.$executeRaw.mockResolvedValue(1); // persistStepExecution

      mockVerificationService.create.mockResolvedValue(makeVerificationRecord());
      mockVerificationService.updateStatus.mockResolvedValue(makeVerificationRecord({ status: 'completed' }));
      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      mockVerificationService.updateCheck.mockResolvedValue(makeCheckRecord({ resultData: { creditScore: 720 } }));
      mockProviderExecutor.executeCheck.mockResolvedValue({
        status: 'success',
        resultCode: 'CREDIT_REPORT_RETRIEVED',
        data: { creditScore: 720 },
        latencyMs: 100,
      });
    });

    it('should throw BadRequestException when V2 workflow not found', async () => {
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([]);

      await expect(service.executeV2(makeDto() as any, TENANT_ID))
        .rejects.toThrow(BadRequestException);
    });

    it('should create verification and update status to in_progress', async () => {
      await service.executeV2(makeDto() as any, TENANT_ID);

      expect(mockVerificationService.create).toHaveBeenCalled();
      expect(mockVerificationService.updateStatus).toHaveBeenCalledWith(
        'ver-001', TENANT_ID, 'in_progress',
      );
    });

    it('should execute steps sequentially and persist step execution', async () => {
      await service.executeV2(makeDto() as any, TENANT_ID);

      expect(mockProviderExecutor.executeCheck).toHaveBeenCalledTimes(1);
      expect(mockPrisma.$executeRaw).toHaveBeenCalled(); // persistStepExecution
    });

    it('should short-circuit on deny step rule', async () => {
      const denyRule = makeStepRule({
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'deny', reason: 'Credit score insufficient', riskScoreModifier: 40 },
      });

      const workflow = makeV2Workflow({
        steps: [
          makeStepV2({ id: 'step-1', rules: [denyRule] }),
          makeStepV2({ id: 'step-2', providerCode: 'veriff' }),
        ],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      const result = await service.executeV2(makeDto() as any, TENANT_ID);

      // Step 2 should NOT execute because step 1 denied
      expect(mockProviderExecutor.executeCheck).toHaveBeenCalledTimes(1);
      expect(result.decision!.decision).toBe('denied');
    });

    it('should continue on review and execute remaining steps', async () => {
      const reviewRule = makeStepRule({
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'review', reason: 'Needs manual review', riskScoreModifier: 15 },
      });

      const workflow = makeV2Workflow({
        steps: [
          makeStepV2({ id: 'step-1', rules: [reviewRule] }),
          makeStepV2({ id: 'step-2', providerCode: 'veriff', checkType: 'identity_check' }),
        ],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      mockVerificationService.createCheck
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-1', stepId: 'step-1', status: 'pending' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-2', stepId: 'step-2', status: 'pending' }));
      mockVerificationService.updateCheck
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-1', status: 'running' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-1', status: 'completed', resultData: { creditScore: 720 } }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-2', status: 'running' }))
        .mockResolvedValueOnce(makeCheckRecord({ id: 'chk-2', status: 'completed', resultData: { verified: true } }));

      const result = await service.executeV2(makeDto() as any, TENANT_ID);

      // Both steps should execute
      expect(mockProviderExecutor.executeCheck).toHaveBeenCalledTimes(2);
      // Final decision should be review (not approved)
      expect(result.decision!.decision).toBe('review');
    });

    it('should accumulate risk score across steps', async () => {
      const rule1 = makeStepRule({
        id: 'r1',
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'continue', reason: 'Minor risk', riskScoreModifier: 20 },
      });
      const rule2 = makeStepRule({
        id: 'r2',
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'continue', reason: 'Additional risk', riskScoreModifier: 25 },
      });

      const workflow = makeV2Workflow({
        steps: [
          makeStepV2({ id: 'step-1', rules: [rule1] }),
          makeStepV2({ id: 'step-2', rules: [rule2] }),
        ],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      mockVerificationService.updateCheck.mockResolvedValue(makeCheckRecord({ resultData: { creditScore: 720 } }));

      const result = await service.executeV2(makeDto() as any, TENANT_ID);

      // 20 + 25 = 45
      expect(result.decision!.riskScore).toBe(45);
    });

    it('should clamp risk score to 0-100', async () => {
      const bigRiskRule = makeStepRule({
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'continue', reason: 'Extreme risk', riskScoreModifier: 200 },
      });

      const workflow = makeV2Workflow({
        steps: [makeStepV2({ id: 'step-1', rules: [bigRiskRule] })],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      const result = await service.executeV2(makeDto() as any, TENANT_ID);

      expect(result.decision!.riskScore).toBeLessThanOrEqual(100);
    });

    it('should apply final rules when all steps pass', async () => {
      const finalDenyRule = makeStepRule({
        id: 'final-r1',
        name: 'Final Deny',
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'steps.step-1.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'deny', reason: 'Final rule denied' },
      });

      const workflow = makeV2Workflow({
        steps: [makeStepV2({ id: 'step-1', rules: [] })],
        finalRules: [finalDenyRule],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      // The step result data is stored in stepResults, used in buildFinalContext
      // The check result has creditScore: 720 which is < 800, so final rule should match
      mockVerificationService.updateCheck.mockResolvedValue(
        makeCheckRecord({ resultData: { creditScore: 720 } }),
      );

      const result = await service.executeV2(makeDto() as any, TENANT_ID);

      // Final rules path (line 567) casts decision directly without deny→denied mapping
      expect(result.decision!.decision).toBe('deny');
      expect(result.decision!.reasons).toContain('Final rule denied');
    });

    it('should default to approved when no rules match', async () => {
      const workflow = makeV2Workflow({
        steps: [makeStepV2({ id: 'step-1', rules: [] })],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      const result = await service.executeV2(makeDto() as any, TENANT_ID);

      expect(result.decision!.decision).toBe('approved');
    });

    it('should mark verification as failed and re-throw on error', async () => {
      mockProviderExecutor.executeCheck.mockRejectedValue(new Error('Network failure'));
      mockVerificationService.createCheck.mockResolvedValue(makeCheckRecord({ status: 'pending' }));
      mockVerificationService.updateCheck.mockRejectedValue(new Error('Network failure'));

      await expect(service.executeV2(makeDto() as any, TENANT_ID)).rejects.toThrow('Network failure');
      expect(mockVerificationService.updateStatus).toHaveBeenCalledWith('ver-001', TENANT_ID, 'failed');
    });

    it('should set status to review_required when final decision is review', async () => {
      const reviewRule = makeStepRule({
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'review', reason: 'Manual review needed' },
      });
      const workflow = makeV2Workflow({
        steps: [makeStepV2({ id: 'step-1', rules: [reviewRule] })],
      });
      mockPrisma.$queryRaw.mockReset();
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: workflow }]);

      await service.executeV2(makeDto() as any, TENANT_ID);

      // The final updateStatus should use 'review_required'
      const calls = mockVerificationService.updateStatus.mock.calls;
      const finalCall = calls[calls.length - 1];
      expect(finalCall[2]).toBe('review_required');
    });
  });

  // ==========================================================================
  // evaluateStepRules (private)
  // ==========================================================================

  describe('evaluateStepRules()', () => {
    const evaluate = (rules: any[], context: Record<string, unknown>) =>
      (service as any).evaluateStepRules(rules, context);

    it('should return continue with evaluated=false when no rules provided', () => {
      const result = evaluate([], {});

      expect(result.evaluated).toBe(false);
      expect(result.decision).toBe('continue');
    });

    it('should evaluate rules in priority order (highest first)', () => {
      const lowPriority = makeStepRule({
        id: 'low',
        priority: 1,
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'review', reason: 'Low priority' },
      });
      const highPriority = makeStepRule({
        id: 'high',
        priority: 100,
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 800 }],
        },
        action: { decision: 'deny', reason: 'High priority' },
      });

      // Intentionally pass low first to verify sorting
      const result = evaluate(
        [lowPriority, highPriority],
        { step: { data: { creditScore: 650 } } },
      );

      expect(result.matchedRule!.id).toBe('high');
      expect(result.decision).toBe('deny');
    });

    it('should return first matching rule', () => {
      const rule1 = makeStepRule({
        id: 'r1',
        priority: 10,
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 500 }],
        },
        action: { decision: 'deny', reason: 'Very low score' },
      });
      const rule2 = makeStepRule({
        id: 'r2',
        priority: 5,
        conditions: {
          logic: 'AND',
          conditions: [{ field: 'step.data.creditScore', operator: 'less_than', value: 700 }],
        },
        action: { decision: 'review', reason: 'Moderate score' },
      });

      // creditScore=650 matches rule2 (< 700) but not rule1 (< 500)
      const result = evaluate(
        [rule1, rule2],
        { step: { data: { creditScore: 650 } } },
      );

      expect(result.matchedRule!.id).toBe('r2');
      expect(result.decision).toBe('review');
    });

    it('should handle nested condition groups (OR within AND)', () => {
      const nestedRule = makeStepRule({
        id: 'nested',
        priority: 10,
        conditions: {
          logic: 'AND',
          conditions: [
            { field: 'step.data.creditScore', operator: 'less_than', value: 800 },
            {
              logic: 'OR',
              conditions: [
                { field: 'step.data.watchlistMatch', operator: 'equals', value: true },
                { field: 'step.data.fraudAlert', operator: 'equals', value: true },
              ],
            },
          ],
        },
        action: { decision: 'deny', reason: 'Nested condition matched' },
      });

      const result = evaluate(
        [nestedRule],
        { step: { data: { creditScore: 650, watchlistMatch: false, fraudAlert: true } } },
      );

      expect(result.decision).toBe('deny');
      expect(result.matchedRule!.id).toBe('nested');
    });
  });

  // ==========================================================================
  // getWorkflowDefinition (private)
  // ==========================================================================

  describe('getWorkflowDefinition()', () => {
    const getWorkflow = (workflowId: string, tenantId: string) =>
      (service as any).getWorkflowDefinition(workflowId, tenantId);

    it('should return parsed workflow when found', async () => {
      const def = { steps: [makeStep()], settings: {} };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: def }]);

      const result = await getWorkflow('wf-001', TENANT_ID);

      expect(result).toEqual(def);
    });

    it('should return null when workflow not found', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([]);

      const result = await getWorkflow('wf-missing', TENANT_ID);

      expect(result).toBeNull();
    });

    it('should parse string definition to JSON', async () => {
      const def = { steps: [makeStep()], settings: {} };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ definition: JSON.stringify(def) }]);

      const result = await getWorkflow('wf-001', TENANT_ID);

      expect(result).toEqual(def);
    });
  });

  // ==========================================================================
  // callDecisionEngine (private)
  // ==========================================================================

  describe('callDecisionEngine()', () => {
    const callDecision = (context: any, tenantId: string) =>
      (service as any).callDecisionEngine(context, tenantId);

    it('should return decision engine response on success', async () => {
      const response = { decision: 'approved', reasons: ['Pass'], riskScore: 10, riskLevel: 'low' };
      mockAxios.post.mockResolvedValue({ data: response });

      const result = await callDecision({ verificationId: 'v1' }, TENANT_ID);

      expect(result).toEqual(response);
      expect(mockAxios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/decisions/evaluate'),
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-tenant-id': TENANT_ID }),
          timeout: 5000,
        }),
      );
    });

    it('should default to review when decision engine fails', async () => {
      mockAxios.post.mockRejectedValue(new Error('Connection refused'));

      const result = await callDecision({ verificationId: 'v1' }, TENANT_ID);

      expect(result.decision).toBe('review');
      expect(result.riskScore).toBe(50);
      expect(result.riskLevel).toBe('medium');
    });
  });

  // ==========================================================================
  // buildProviderInput (private)
  // ==========================================================================

  describe('buildProviderInput()', () => {
    const buildInput = (step: any, subject: any) =>
      (service as any).buildProviderInput(step, subject);

    it('should map subject fields and include step config overrides', () => {
      const subject = makeSubject({ crNumber: 'CR-12345' });
      const step = makeStep({ config: { extraField: 'extra' } });

      const result = buildInput(step, subject);

      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Doe');
      expect(result.ssn).toBe('123-45-6789');
      expect(result.crNumber).toBe('CR-12345');
      expect(result.extraField).toBe('extra');
      expect(result.id).toBe('CR-12345'); // crNumber fallback to id
    });
  });

  // ==========================================================================
  // calculateRiskLevel (private)
  // ==========================================================================

  describe('calculateRiskLevel()', () => {
    const calcRisk = (score: number) => (service as any).calculateRiskLevel(score);

    it('should return critical for scores >= 70', () => {
      expect(calcRisk(70)).toBe('critical');
      expect(calcRisk(100)).toBe('critical');
    });

    it('should return high for scores >= 50 and < 70', () => {
      expect(calcRisk(50)).toBe('high');
      expect(calcRisk(69)).toBe('high');
    });

    it('should return medium for scores >= 30 and < 50', () => {
      expect(calcRisk(30)).toBe('medium');
      expect(calcRisk(49)).toBe('medium');
    });

    it('should return low for scores < 30', () => {
      expect(calcRisk(0)).toBe('low');
      expect(calcRisk(29)).toBe('low');
    });
  });
});
