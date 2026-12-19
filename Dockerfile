# Vestment — self-hosted Ghost theme editor.  Build:  docker build -t ghost-editor .   Run: see docker-compose.yml and docs/DEPLOY.md
FROM node:25-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:web

FROM node:25-slim
ENV NODE_ENV=production VESTMENT_DATA=/data PORT=4747 HOST=0.0.0.0 VESTMENT_WEB=/app/apps/web/dist
WORKDIR /app
COPY --from=build --chown=node:node /app /app
# Which commit this image was built from, shown in Administration → Updates (docker-compose.yml passes GB_COMMIT; deploy/updater.sh sets it).
ARG GB_COMMIT=unknown
ARG GB_BUILT=
# The weekly release tag (vYYYY.WW) when this image is a release; empty for a source build.
ARG GB_RELEASE=
ENV VESTMENT_RELEASE=$GB_RELEASE VESTMENT_COMMIT=$GB_COMMIT VESTMENT_BUILT=$GB_BUILT VESTMENT_UPDATE_DIR=/update
RUN mkdir -p /data /update && chown node:node /data /update
USER node
VOLUME /data
EXPOSE 4747
# The one definition of "the editor is up": Compose uses it (depends_on, up --wait), as do install.sh and deploy/updater.sh.
# Plain HTTP inside the container: put a TLS reverse proxy in front (docs/DEPLOY.md) and set VESTMENT_SECURE_COOKIES=1.
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4747)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "tsx", "apps/server/src/main.ts"]
