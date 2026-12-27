# API image. The web app is a static site (Netlify) and is not part of it.
# Build from the repository root:  docker build -t rfq-api .

FROM node:22-alpine AS deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# The Prisma client is generated from the schema during `npm ci` (postinstall).
COPY server/prisma ./prisma
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=deps /app/server/node_modules ./node_modules
COPY server/ ./
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "scripts/healthcheck.js"]
# Migrations are applied by the server at start-up (RUN_MIGRATIONS, default on).
CMD ["node", "src/index.js"]
