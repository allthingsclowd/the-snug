# syntax=docker/dockerfile:1
# The Snug in one container: the server and the built app. docs/kubernetes/tutorial.md says how to build and run it.
# Both stages use the same image, fixed by digest: the index covers arm64 (a Raspberry Pi, a Mac) and amd64.

# ---- Build the app. Only its output leaves this stage, so no build tools end up in what runs.
# BUILDPLATFORM: the app is plain JavaScript, the same for every processor, so build it at this machine's full speed.
FROM --platform=$BUILDPLATFORM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /src
# The lists of packages first: Docker then only fetches them again when one of these files changes.
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/engine/package.json packages/engine/
COPY packages/dealer/package.json packages/dealer/
COPY packages/messages/package.json packages/messages/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
# What the server needs and nothing else, as scripts/deploy.sh packs it. The test panel stays behind.
RUN set -eu; mkdir -p /out/apps/server /out/apps/web/voice /out/packages /out/scripts /out/node_modules/@snug; \
    cp package.json /out/; \
    cp -R apps/server/package.json apps/server/src /out/apps/server/; rm /out/apps/server/src/local/test-panel.ts; \
    cp -R apps/web/dist /out/apps/web/; \
    if [ -d apps/web/voice ]; then cp -R apps/web/voice /out/apps/web/; fi; \
    for p in engine dealer messages; do \
      mkdir -p /out/packages/$p; cp -R packages/$p/package.json packages/$p/src /out/packages/$p/; \
      ln -s ../../packages/$p /out/node_modules/@snug/$p; \
    done; \
    cp -R node_modules/ws /out/node_modules/; \
    cp scripts/serve.ts scripts/backup.ts /out/scripts/; \
    chmod -R u=rwX,go=rX /out

# ---- What runs.
FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ENV NODE_ENV=production SNUG_DATA=/data SNUG_LISTEN=0.0.0.0 PORT=8080
WORKDIR /app
COPY --from=build /out ./
# npm and yarn stay out: nothing here needs them, and they bring known holes of their own. Then the latest fixes.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && apk upgrade --no-cache
# A user of its own, with no name and no rights: nothing in here runs as root.
RUN install -d -o 10001 -g 10001 -m 0700 /data
USER 10001:10001
VOLUME /data
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "--max-old-space-size=384", "scripts/serve.ts"]
