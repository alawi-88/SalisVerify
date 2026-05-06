import './config/env.validation'; // Fail-fast env validation — must run before anything else
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ensureConnected, disconnect } from '@salis/database';
import { GlobalExceptionFilter } from './common/global-exception.filter';
import { ResponseTransformInterceptor } from './common/response-transform.interceptor';
import { DecisionModule } from './decision.module';

async function bootstrap() {
  const logger = new Logger('DecisionEngine');
  const startTime = Date.now();

  // Wait for database to be ready before accepting requests
  logger.log('Connecting to database...');
  try {
    await ensureConnected();
    logger.log('Database connected');
  } catch (error) {
    logger.error('Database connection failed. Exiting.', error);
    process.exit(1);
  }

  const app = await NestFactory.create(DecisionModule);

  // Global configuration
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new ResponseTransformInterceptor());
  // Note: Using transform only to preserve undecorated properties for decision rules
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  // CORS is handled centrally by the API gateway — no enableCors() here
  app.setGlobalPrefix('api/v1');

  // Graceful shutdown handlers
  const gracefulShutdown = async (signal: string) => {
    logger.log(`Received ${signal}. Initiating graceful shutdown...`);
    try {
      await app.close();
      await disconnect();
      logger.log('Shutdown complete. Goodbye!');
      process.exit(0);
    } catch (error) {
      logger.error('Error during shutdown:', error);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  const port = process.env.DECISION_ENGINE_PORT || 3004;
  await app.listen(port);

  const startupTime = ((Date.now() - startTime) / 1000).toFixed(2);
  logger.log(`Decision Engine running on port ${port} (started in ${startupTime}s)`);
}

bootstrap().catch((error) => {
  console.error('Failed to start Decision Engine:', error);
  process.exit(1);
});
