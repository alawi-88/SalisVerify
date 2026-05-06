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
COPY services/provider-gateway/package.json services/provider-gateway/
RUN pnpm install --frozen-lockfile

# Copy source
COPY packages/database/ packages/database/
COPY packages/shared/ packages/shared/
COPY services/provider-gateway/ services/provider-gateway/

# Build
RUN cd packages/database && pnpm exec prisma generate
RUN cd packages/database && pnpm exec tsc || true
RUN cd packages/shared && pnpm exec tsc || true
RUN cd services/provider-gateway && pnpm exec nest build

ENV NODE_ENV=production
USER app
EXPOSE 3011
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:3011/api/v1/health || exit 1
CMD ["node", "services/provider-gateway/dist/main.js"]
