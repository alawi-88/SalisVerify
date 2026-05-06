import { Module } from '@nestjs/common';
import { FormFlowController, ExecutorController } from './controllers';
import { FormFlowService, ExecutorService } from './services';
import { PipelineExecutorService } from './services/pipeline-executor.service';
import { HealthController } from './health.controller';

@Module({
  controllers: [FormFlowController, ExecutorController, HealthController],
  providers: [FormFlowService, ExecutorService, PipelineExecutorService],
  exports: [FormFlowService, ExecutorService, PipelineExecutorService],
})
export class FormFlowModule {}
