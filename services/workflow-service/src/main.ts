import './config/env.validation'; // Fail-fast env validation — must run before anything else
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ensureConnected, disconnect } from '@salis/database';
import { WorkflowModule } from './workflow.module';
import { GlobalExceptionFilter, ResponseTransformInterceptor } from './common';

async function bootstrap() {
  const logger = new Logger('WorkflowService');

  logger.log('Connecting to database...');
  try {
    await ensureConnected();
    logger.log('Database connected');
  } catch (error) {
    logger.error('Database connection failed. Exiting.', error);
    process.exit(1);
  }

  const app = await NestFactory.create(WorkflowModule);

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new ResponseTransformInterceptor());
  // CORS is handled centrally by the API gateway — no enableCors() here
  app.setGlobalPrefix('api/v1');

  const port = process.env.WORKFLOW_SERVICE_PORT || 3002;
  await app.listen(port);
  app.enableShutdownHooks();
  logger.log(`Workflow Service running on port ${port}`);
}

bootstrap();
