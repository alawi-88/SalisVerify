# Single-stage build (pnpm symlinks break multi-stage COPY)
FROM node:20-alpine
RUN apk add --no-cache openssl curl
RUN addgroup -S app && adduser -S app -G app
RUN corepack enable && corepack prepare pnpm@8.12.0 --activate
WORKDIR /app

# Install all deps including devDeps for build
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY services/form-flow-service/package.json services/form-flow-service/
RUN pnpm install --frozen-lockfile

# Copy source
COPY packages/database/ packages/database/
COPY packages/shared/ packages/shared/
COPY services/form-flow-service/ services/form-flow-service/

# Build
RUN cd packages/database && pnpm exec prisma generate
RUN cd packages/database && pnpm exec tsc || true
RUN cd packages/shared && pnpm exec tsc || true
RUN cd services/form-flow-service && pnpm exec nest build

ENV NODE_ENV=production
USER app
EXPOSE 3006
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3006/api/v1/health || exit 1
CMD ["node", "services/form-flow-service/dist/main.js"]
