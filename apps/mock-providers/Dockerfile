# ---- Stage 1: Dependencies ----
FROM node:20-alpine AS deps
RUN corepack enable && corepack prepare pnpm@8.12.0 --activate
WORKDIR /app

# Copy workspace config
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./

# Copy service package.json
COPY apps/mock-providers/package.json apps/mock-providers/

# Install dependencies
RUN pnpm install --frozen-lockfile --prod=false

# ---- Stage 2: Build ----
FROM node:20-alpine AS build
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/mock-providers/node_modules ./apps/mock-providers/node_modules

# Copy service source
COPY apps/mock-providers/ apps/mock-providers/

# Build (plain tsc, not NestJS)
RUN cd apps/mock-providers && npx tsc

# ---- Stage 3: Runtime ----
FROM node:20-alpine AS runtime
RUN apk add --no-cache curl
RUN corepack enable && corepack prepare pnpm@8.12.0 --activate
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app

ENV NODE_ENV=production

# Copy workspace config for pnpm
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/mock-providers/package.json apps/mock-providers/

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Copy built artifacts
COPY --from=build /app/apps/mock-providers/dist ./apps/mock-providers/dist

USER app
EXPOSE 3020
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3020/health || exit 1
CMD ["node", "apps/mock-providers/dist/index.js"]
