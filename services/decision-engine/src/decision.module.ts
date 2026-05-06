import { Module } from '@nestjs/common';
import { DecisionController } from './controllers/decision.controller';
import { DecisionService } from './services/decision.service';
import { RuleEvaluatorService } from './services/rule-evaluator.service';
import { RiskCalculatorService } from './services/risk-calculator.service';

@Module({
  controllers: [DecisionController],
  providers: [DecisionService, RuleEvaluatorService, RiskCalculatorService],
  exports: [DecisionService],
})
export class DecisionModule {}
