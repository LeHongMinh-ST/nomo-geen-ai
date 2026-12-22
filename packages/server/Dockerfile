# Production API image for NomoGreen AI (NestJS + Fastify + Prisma).
# Migrations, seeds and RAG scripts also run from this image through `docker
# compose run --rm --no-deps api ...` (see make/prod.mk).

FROM node:24-bookworm-slim AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl libgomp1 \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@12.15.0

WORKDIR /app

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build

COPY . .
RUN pnpm exec prisma generate && pnpm run build

FROM base AS runtime

ENV NODE_ENV=production
# Migrations/seeds run as the non-root node user against the baked node_modules.
ENV PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false

WORKDIR /app

# Keep the full node_modules from the build stage so Prisma CLI, tsx seed
# scripts and the generated Prisma client all exist in the runtime image.
COPY --from=build /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json ./tsconfig.json

RUN mkdir -p /app/storage/media && chown -R node:node /app/storage
USER node

EXPOSE 8005

CMD ["node", "dist/main.js"]
