import { Module } from '@nestjs/common';
import { OrchestratorController } from './controllers/orchestrator.controller';
import { WebhookController } from './controllers/webhook.controller';
import { OrchestratorService } from './services/orchestrator.service';
import { ProviderExecutorService } from './services/provider-executor.service';
import { VerificationService } from './services/verification.service';
import { PiiEncryptionService } from './services/pii-encryption.service';
import { WebhookService } from './services/webhook.service';
import { WebhookDeliveryService } from './services/webhook-delivery.service';
import { DistributedLockService } from './services/distributed-lock.service';
import { HealthController } from './health.controller';

@Module({
  controllers: [OrchestratorController, WebhookController, HealthController],
  providers: [
    OrchestratorService,
    ProviderExecutorService,
    VerificationService,
    PiiEncryptionService,
    WebhookService,
    WebhookDeliveryService,
    DistributedLockService,
  ],
  exports: [OrchestratorService],
})
export class OrchestratorModule {}
