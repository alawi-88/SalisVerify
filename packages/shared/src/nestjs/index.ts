/**
 * Canonical NestJS utilities — GlobalExceptionFilter & ResponseTransformInterceptor.
 *
 * NOT re-exported from the top-level `@salis/shared` barrel (see index.ts).
 * Five services maintain local copies in their `src/common/` directories
 * to avoid ESM/CJS conflicts. When updating these files, propagate changes
 * to every local copy:
 *   - services/identity-service/src/common/
 *   - services/workflow-service/src/common/
 *   - services/orchestrator-engine/src/common/
 *   - services/form-flow-service/src/common/
 *   - services/provider-gateway/src/common/
 */
export * from './global-exception.filter';
export * from './response-transform.interceptor';
export * from './health.controller';
export * from './correlation-id.interceptor';
