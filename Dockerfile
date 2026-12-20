# Sushra AI web app. Normally started through docker-compose.yml: `docker compose up`
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /app /data && chown node:node /app /data
WORKDIR /app
USER node

COPY --chown=node:node package.json package-lock.json prisma.config.ts ./
COPY --chown=node:node prisma ./prisma
RUN npm ci --no-audit --no-fund

COPY --chown=node:node . .
# Build-time placeholders only: real values are created when the container starts.
RUN DATABASE_URL=postgresql://build@localhost:5432/build SESSION_SECRET=build-time-only-not-a-secret npx next build

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["node", "docker/entrypoint.mjs"]
