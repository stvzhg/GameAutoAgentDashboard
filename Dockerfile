# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY server/package.json server/package.json
COPY web/package.json web/package.json

RUN npm ci --no-audit --no-fund

# Copy source and build all workspaces
COPY packages/shared packages/shared
COPY server server
COPY web web

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/data

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY server/package.json server/package.json
COPY web/package.json web/package.json

RUN npm ci --omit=dev --no-audit --no-fund && \
    mkdir -p /data/logs /data/screenshots /data/themes/backgrounds /data/themes/fonts /data/themes/icons && \
    chown -R 1000:1000 /data

COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/server/dist server/dist
COPY --from=builder /app/web/dist web/dist

USER 1000:1000
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1

CMD ["node", "server/dist/index.js"]
