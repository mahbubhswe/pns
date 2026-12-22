# PNS — production image for our own server (VPS).
# Build:  docker compose -p pns build
# See docs/DEPLOY-VPS.md.

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# --- dependencies (postinstall runs `prisma generate`, so the schema comes first)
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# --- database migrations: `docker compose -p pns run --rm migrate`
# Only the Prisma CLI (same version as package-lock), not the whole app.
FROM base AS migrate
WORKDIR /migrate
RUN npm init -y >/dev/null && npm install --no-audit --no-fund --omit=dev prisma@6.19.1 && npm cache clean --force
COPY prisma ./prisma
CMD ["npx", "prisma", "migrate", "deploy"]

# --- build
FROM deps AS builder
COPY . .
ENV NEXT_OUTPUT=standalone
RUN npm run build

# --- runtime: only the standalone server, static files and the Prisma client
FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 pns && useradd --system --uid 1001 --gid pns pns
COPY --from=builder --chown=pns:pns /app/.next/standalone ./
COPY --from=builder --chown=pns:pns /app/.next/static ./.next/static
COPY --from=builder --chown=pns:pns /app/public ./public
COPY --from=builder --chown=pns:pns /app/lib/generated/prisma ./lib/generated/prisma
# Uploads live in volumes (see docker-compose.yml); create the mount points so
# the non-root user owns them.
RUN mkdir -p public/uploads storage/private && chown -R pns:pns public/uploads storage
USER pns
EXPOSE 3000
CMD ["node", "server.js"]
