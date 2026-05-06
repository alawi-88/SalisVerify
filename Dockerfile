# =============================================================================
# Salis Platform — Unified All-Services Dockerfile
# =============================================================================
# Bundles all 8 application services (api-gateway, identity-service,
# workflow-service, orchestrator-engine, decision-engine, form-flow-service,
# provider-gateway, mock-providers) into a single image.
#
# Services are launched together by PM2 in cluster mode. Note: this is a
# convenience image for demo / single-host deployments. The architecture is
# designed for independent service deployment (Railway), so for production
# prefer per-service images.
#
# Build:   docker build -t salisverify:latest .
# Run:     docker run -p 3000:3000 -p 3001:3001 -p 3002:3002 -p 3003:3003 \
#                     -p 3004:3004 -p 3005:3005 -p 3006:3006 -p 3010:3010 \
#                     -p 3011:3011 -p 3020:3020 \
#                     --env-file .env salisverify:latest
# =============================================================================

# -----------------------------------------------------------------------------
# Stage 1: builder — install deps and build all workspaces
# -----------------------------------------------------------------------------
FROM node:20-alpine AS builder

# openssl is required for Prisma client generation on Alpine
RUN apk add --no-cache openssl libc6-compat

RUN corepack enable && corepack prepare pnpm@8.12.0 --activate

WORKDIR /app

# Copy workspace manifests first for better layer caching
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml turbo.json ./
COPY packages/database/package.json ./packages/database/
COPY packages/embed-sdk/package.json ./packages/embed-sdk/
COPY packages/shared/package.json ./packages/shared/
COPY apps/api-gateway/package.json ./apps/api-gateway/
COPY apps/admin-dashboard/package.json ./apps/admin-dashboard/
COPY apps/customer-dashboard/package.json ./apps/customer-dashboard/
COPY apps/mock-providers/package.json ./apps/mock-providers/
COPY services/decision-engine/package.json ./services/decision-engine/
COPY services/form-flow-service/package.json ./services/form-flow-service/
COPY services/identity-service/package.json ./services/identity-service/
COPY services/orchestrator-engine/package.json ./services/orchestrator-engine/
COPY services/provider-gateway/package.json ./services/provider-gateway/
COPY services/workflow-service/package.json ./services/workflow-service/

# Install dependencies (--frozen-lockfile if available)
RUN pnpm install --no-frozen-lockfile

# Copy the rest of the source
COPY . .

# Generate Prisma client + build all workspaces
RUN pnpm exec turbo run build --no-daemon || pnpm run build

# -----------------------------------------------------------------------------
# Stage 2: runtime — production image
# -----------------------------------------------------------------------------
FROM node:20-alpine AS runtime

RUN apk add --no-cache openssl libc6-compat tini curl

RUN corepack enable && corepack prepare pnpm@8.12.0 --activate

# PM2 to manage the multiple Node processes
RUN npm install -g pm2@5.3.0

WORKDIR /app

# Copy built artifacts and node_modules from builder
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder /app/turbo.json ./turbo.json
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services ./services
COPY --from=builder /app/apps ./apps
COPY --from=builder /app/infrastructure ./infrastructure

# PM2 ecosystem definition
COPY ecosystem.config.js ./ecosystem.config.js

# Expose all service ports
# api-gateway          3000
# customer-dashboard   3001
# workflow-service     3002
# orchestrator-engine  3003
# decision-engine      3004
# identity-service     3005
# form-flow-service    3006
# admin-dashboard      3010
# provider-gateway     3011
# mock-providers       3020
EXPOSE 3000 3001 3002 3003 3004 3005 3006 3010 3011 3020

ENV NODE_ENV=production

# Healthcheck against the api-gateway
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD curl -fsS http://localhost:3000/api/v1/health || exit 1

# tini handles PID 1 / signal forwarding so PM2 shuts down cleanly
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["pm2-runtime", "start", "ecosystem.config.js"]
