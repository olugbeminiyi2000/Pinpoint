# syntax=docker/dockerfile:1
# Pinpoint's server in one image (M3 step 16, D-140): the server, the widget it hands to apps and
# the inbox it serves, on Node.js 24 (the AWS SDK needs 22 or later). Settings come from outside
# (docs/running.md); with none, it runs in team mode with SQLite and pictures in /data.
#
#   docker build -t pinpoint .
#   docker run -p 3475:3475 -v pinpoint-data:/data pinpoint

# Node.js 24 LTS, pinned to one build so every image is made from the same base.
ARG NODE_IMAGE=node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202

# 1. Build the widget and the inbox. Only their packages, the server's and the tools at the root
#    are installed, not the sample app's.
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY . .
RUN npm ci --include-workspace-root -w @pinpointjs/widget -w @pinpointjs/inbox -w @pinpointjs/server --no-audit --no-fund
RUN npm run build -w @pinpointjs/widget && npm run build -w @pinpointjs/inbox

# 2. What the server needs to run, and nothing it needs only to be built or tested.
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY . .
RUN npm ci --omit=dev -w @pinpointjs/server --no-audit --no-fund

# 3. The image: the server and its shapes as source (run by tsx), the built widget and inbox.
FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    PINPOINT_MODE=team \
    PINPOINT_HOST=0.0.0.0 \
    PINPOINT_DATABASE_URL=sqlite:/data/pinpoint.db \
    PINPOINT_PICTURE_DIR=/data/pictures \
    PINPOINT_SAMPLE_PROJECT=off
WORKDIR /app
COPY --from=deps /app/package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/shared ./packages/shared
COPY --from=deps /app/packages/server ./packages/server
COPY --from=build /app/packages/widget/dist ./packages/widget/dist
COPY --from=build /app/packages/inbox/dist ./packages/inbox/dist
# /data holds the SQLite file and the pictures when no other database or store is named. It belongs
# to the "node" user the server runs as, never root.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3475
# Asked every 30 s whether the server answers; three missed answers in a row mark it unhealthy. The
# port is the server's own: PINPOINT_PORT, or the PORT a hosting service passes, or 3475 (D-143).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PINPOINT_PORT || process.env.PORT || 3475) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
WORKDIR /app/packages/server
ENTRYPOINT ["node", "--import", "tsx", "src/main.ts"]
