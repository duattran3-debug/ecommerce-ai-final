# syntax=docker/dockerfile:1
# node:22-slim (Debian, glibc): Prisma + bcrypt prebuilt binaries work; alpine/musl would need extra care.
ARG NODE_IMAGE=node:22-slim

# ---------------------------------------------------------------- build: all deps, compile API + seed
FROM ${NODE_IMAGE} AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build
# the seed is TypeScript: compile it once so the runtime image does not need ts-node
RUN npx tsc -p prisma/tsconfig.seed.json --noEmit false --outDir dist-seed

# ---------------------------------------------------------------- runtime: production deps only, non-root
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    PORT=3000
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
# Production dependencies, plus the Prisma CLI (a devDependency) pinned to the SAME version:
# the container runs `prisma migrate deploy` at start-up.
RUN npm ci --omit=dev --no-audit --no-fund \
    && PRISMA_V="$(node -p "require('./package.json').devDependencies.prisma.replace(/[^0-9.]/g, '')")" \
    && npm install --no-save --no-audit --no-fund "prisma@${PRISMA_V}"
COPY prisma ./prisma
RUN npx prisma generate
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-seed ./dist-seed
COPY docker ./docker
# strip CR (Windows checkouts) and hand the tree to the unprivileged user
RUN sed -i 's/\r$//' docker/entrypoint.sh && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# `sh` + script path: works even if the exec bit was lost in a Windows checkout
ENTRYPOINT ["sh", "docker/entrypoint.sh"]
