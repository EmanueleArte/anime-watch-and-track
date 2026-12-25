# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY . .
# The build loads the DB module: keep it in memory so no file ends up in the image.
RUN BUILD_STANDALONE=1 DATABASE_PATH=:memory: pnpm build

# Alpine: musl gives the memory used by the image optimizer (sharp) back to the system, glibc keeps it.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/app/data/anime-watch.db
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# Read from disk at startup, so they are not part of the traced output.
COPY --from=build --chown=node:node /app/src/lib/db/migrations ./src/lib/db/migrations
RUN mkdir -p data && chown node:node data
USER node
VOLUME /app/data
EXPOSE 3000
# wget from BusyBox: a `node -e` check would start a second Node process every 30 seconds.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/anime-watch" || exit 1
# Small young generation: V8 collects more often instead of letting the heap grow between requests.
CMD ["node", "--max-semi-space-size=1", "server.js"]
