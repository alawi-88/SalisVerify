import { Controller, Post, Body, Headers, HttpCode, HttpStatus } from '@nestjs/common';
import { DecisionService, DecisionContext } from '../services/decision.service';
import { ConditionGroup } from '../services/rule-evaluator.service';

class EvaluateDecisionDto {
  verificationId: string;
  workflowId: string;
  subject: Record<string, unknown>;
  checks: Record<string, {
    providerCode: string;
    checkType: string;
    status: string;
    data: Record<string, unknown>;
  }>;
  metadata?: Record<string, unknown>;
}

class TestRuleDto {
  conditions: ConditionGroup;
  sampleContext: Record<string, unknown>;
}

@Controller('decisions')
export class DecisionController {
  constructor(private readonly decisionService: DecisionService) {}

  /**
   * Evaluate decision rules against verification context
   * This is called by the orchestrator after all checks complete
   */
  @Post('evaluate')
  @HttpCode(HttpStatus.OK)
  async evaluate(
    @Body() dto: EvaluateDecisionDto,
    @Headers('x-tenant-id') tenantId: string
  ) {
    return this.decisionService.evaluate(dto, tenantId);
  }

  /**
   * Test a rule against sample data (for rule builder UI)
   */
  @Post('test-rule')
  @HttpCode(HttpStatus.OK)
  async testRule(@Body() dto: TestRuleDto) {
    return this.decisionService.testRule(dto.conditions, dto.sampleContext);
  }
}
