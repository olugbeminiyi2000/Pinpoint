# syntax=docker/dockerfile:1
# The sample shop for the live demo (M6 step 5, D-208): a review build (pinpoint-build next build),
# pointed at the demo's Pinpoint server, run by Next's own small server.
#
# The build context is a clean clone of one commit of Pinpoint, with its .git folder: a review
# build records the commit it was made from, so comments made on it find their files and lines.
#
#   docker build -f deploy/sample.Dockerfile --build-arg PINPOINT_SERVER=https://... -t pinpoint-shop .

# The same Node.js build as the server's image.
ARG NODE_IMAGE=node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202

# 1. The review build. Its manifest stays in this stage, in apps/sample/.pinpoint/build/, for
#    `pinpoint upload-build` to send to the server.
FROM ${NODE_IMAGE} AS build
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY . .
RUN git rev-parse --verify HEAD && test -z "$(git status --porcelain -- apps/sample)"
RUN npm ci --no-audit --no-fund
ARG PINPOINT_SERVER
RUN test -n "$PINPOINT_SERVER" || (echo "Give --build-arg PINPOINT_SERVER=<the demo server's address>" && exit 1)
ENV NEXT_PUBLIC_PINPOINT_SERVER=$PINPOINT_SERVER \
    PINPOINT_ENVIRONMENT=demo \
    SAMPLE_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build:pinpoint -w @pinpointjs/sample

# 2. The image: Next's standalone server with only the files it runs, and the page's static files.
FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /src/apps/sample/.next/standalone ./
COPY --from=build --chown=node:node /src/apps/sample/.next/static ./apps/sample/.next/static
USER node
# Next's server listens on PORT, which Cloud Run passes (8080), else 3000.
CMD ["node", "apps/sample/server.js"]
