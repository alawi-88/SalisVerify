import { Module } from '@nestjs/common';
import { WorkflowsController } from './controllers/workflows.controller';
import { RulesController } from './controllers/rules.controller';
import { FieldsController } from './controllers/fields.controller';
import { FormsController } from './controllers/forms.controller';
import { TenantController } from './controllers/tenant.controller';
import { WorkflowsService } from './services/workflows.service';
import { RulesService } from './services/rules.service';
import { FieldsService } from './services/fields.service';
import { PresetsService } from './services/presets.service';
import { FormsService } from './services/forms.service';
import { TenantService } from './services/tenant.service';
import { HealthController } from './health.controller';

@Module({
  controllers: [WorkflowsController, RulesController, FieldsController, FormsController, TenantController, HealthController],
  providers: [WorkflowsService, RulesService, FieldsService, PresetsService, FormsService, TenantService],
  exports: [WorkflowsService, RulesService, FormsService, TenantService],
})
export class WorkflowModule {}
