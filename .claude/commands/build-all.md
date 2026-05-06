# Build All Services

Build all Salis Platform services and apps for production.

## Steps

1. Build all services using Turbo (recommended - handles dependencies):
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform && pnpm build
```

If the Turbo build fails or you need to build individual services, use the steps below:

## Individual Service Builds

### Apps

2. Build API Gateway:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/apps/api-gateway && npm run build
```

3. Build Customer Dashboard:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/apps/customer-dashboard && npm run build
```

4. Build Admin Dashboard:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/apps/admin-dashboard && npm run build
```

### Services

5. Build Workflow Service:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/workflow-service && npm run build
```

6. Build Orchestrator Engine:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/orchestrator-engine && npm run build
```

7. Build Provider Gateway:
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/provider-gateway && npm run build
```

8. Build Decision Engine (if exists):
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/decision-engine && npm run build 2>/dev/null || echo "Decision engine not configured"
```

9. Build Identity Service (if exists):
```bash
cd /Users/abdulzaid/Desktop/Claude-code-projects/salis-platform/services/identity-service && npm run build 2>/dev/null || echo "Identity service not configured"
```

## Report Results

Report build status for each service. If any build fails, show the error and suggest fixes.

## Service Architecture

| Component | Type | Location |
|-----------|------|----------|
| API Gateway | App | apps/api-gateway |
| Customer Dashboard | App (Next.js) | apps/customer-dashboard |
| Admin Dashboard | App (Next.js) | apps/admin-dashboard |
| Workflow Service | Service (NestJS) | services/workflow-service |
| Orchestrator Engine | Service (NestJS) | services/orchestrator-engine |
| Provider Gateway | Service (NestJS) | services/provider-gateway |
| Decision Engine | Service (NestJS) | services/decision-engine |
| Identity Service | Service (NestJS) | services/identity-service |
