import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ensureConnected, disconnect } from '@salis/database';
import { GlobalExceptionFilter, ResponseTransformInterceptor } from './common';
import { IdentityModule } from './identity.module';

async function bootstrap() {
  const logger = new Logger('IdentityService');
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

  const app = await NestFactory.create(IdentityModule);

  // Global configuration
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new ResponseTransformInterceptor());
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

  const port = process.env.IDENTITY_SERVICE_PORT || 3005;
  await app.listen(port);

  const startupTime = ((Date.now() - startTime) / 1000).toFixed(2);
  logger.log(`Identity Service running on port ${port} (started in ${startupTime}s)`);
}

bootstrap().catch((error) => {
  Logger.error('Failed to start Identity Service:', error, 'Bootstrap');
  process.exit(1);
});
