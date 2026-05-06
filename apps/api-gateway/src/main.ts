import './config/env.validation'; // Fail-fast env validation — must run before anything else
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter, ResponseTransformInterceptor } from './common';
import { CorrelationIdInterceptor } from './interceptors/correlation-id.interceptor';
import { ApiVersionInterceptor } from './interceptors/api-version.interceptor';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Check if an origin matches an allowed pattern.
 * Supports wildcard patterns like "https://*.vercel.app".
 */
function matchesOrigin(origin: string, pattern: string): boolean {
  if (pattern === origin) return true;
  if (!pattern.includes('*')) return false;
  const regex = new RegExp(
    '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+') + '$',
  );
  return regex.test(origin);
}

async function bootstrap() {
  const logger = new Logger('APIGateway');
  const app = await NestFactory.create(AppModule);

  // CORS — production uses explicit allowlist, development allows localhost subdomains
  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, or same-origin)
      if (!origin) {
        return callback(null, true);
      }

      if (isProduction) {
        // Production: only allow explicitly configured origins (supports wildcards)
        const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
          .split(',')
          .map(o => o.trim())
          .filter(Boolean);

        if (allowedOrigins.some(pattern => matchesOrigin(origin, pattern))) {
          callback(null, origin);
        } else {
          logger.warn(`CORS blocked origin: ${origin}`);
          callback(new Error('Not allowed by CORS'));
        }
      } else {
        // Development: allow localhost subdomains + configured origins
        const localhostPattern = /^http:\/\/([a-z0-9-]+\.)?(localhost|127\.0\.0\.1)(:\d+)?$/;
        const configuredOrigins = process.env.CORS_ORIGINS?.split(',') || [];
        const defaultOrigins = ['http://localhost:3001', 'http://localhost:3010', 'http://localhost:3000'];
        const allAllowedOrigins = [...configuredOrigins, ...defaultOrigins];

        if (localhostPattern.test(origin) || allAllowedOrigins.includes(origin)) {
          callback(null, origin);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id', 'x-api-key', 'x-correlation-id', 'x-user-id', 'x-user-name'],
  });

  // Helmet security headers — production enables stricter policies
  app.use(helmet({
    // CORP/COOP/COEP disabled for API gateway (they're for document isolation, not APIs)
    crossOriginResourcePolicy: false,
    crossOriginEmbedderPolicy: false,
    // Enable COOP in production (prevents cross-origin window references)
    crossOriginOpenerPolicy: isProduction ? { policy: 'same-origin' } : false,
    // Content-Security-Policy for API responses
    contentSecurityPolicy: isProduction ? {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    } : false,
  }));

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(
    new CorrelationIdInterceptor(),
    new ApiVersionInterceptor(),
    new ResponseTransformInterceptor(),
  );
  app.setGlobalPrefix('api/v1');

  app.enableShutdownHooks();

  const port = process.env.API_GATEWAY_PORT || 3000;
  await app.listen(port);
  logger.log(`API Gateway running on http://localhost:${port}`);
}
bootstrap();
