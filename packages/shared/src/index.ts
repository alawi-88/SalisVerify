export * from './types';
export * from './constants';
export * from './utils';

/**
 * INTENTIONAL DUPLICATION — NestJS utilities.
 *
 * `GlobalExceptionFilter` and `ResponseTransformInterceptor` live in
 * `packages/shared/src/nestjs/` but are NOT re-exported from this barrel.
 * Each backend service keeps a local copy in its own `src/common/` directory.
 *
 * Reason: `@salis/shared` is consumed by both Next.js apps (ESM) and NestJS
 * services (CJS). Re-exporting NestJS-specific decorators (`@Catch`, etc.)
 * from the shared barrel causes ESM/CJS resolution failures in the Next.js
 * build. Keeping local copies avoids that conflict while the monorepo
 * toolchain only supports a single module format per package.
 *
 * Affected services (5): identity-service, workflow-service,
 * orchestrator-engine, form-flow-service, provider-gateway.
 *
 * Canonical source: `packages/shared/src/nestjs/`.
 */
