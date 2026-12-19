# Image of the sharing service. Build from the root of the repository:
#   docker build -f apps/partage/Dockerfile -t steami-partage .
# Node 26.15.0 on Alpine (same version as the CI), by digest of the multi-arch index.
# The digest is written in both FROM lines so that Dependabot can update them.

# The production dependency (aws4fetch), at the version and with the integrity of
# package-lock.json. Nothing of this stage but node_modules reaches the image.
FROM node:26.15.0-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3 AS dependances
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/editor/package.json apps/editor/
COPY apps/partage/package.json apps/partage/
COPY packages/board-connection/package.json packages/board-connection/
RUN npm ci --omit=dev --ignore-scripts --workspace apps/partage --include-workspace-root=false \
  && rm -rf node_modules/@steamicc

FROM node:26.15.0-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3
ARG VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/steamicc/micropython-steami-editor" \
      org.opencontainers.image.description="Keeps encrypted copies of shared projects (partage.steami.cc)" \
      org.opencontainers.image.licenses="GPL-3.0-or-later" \
      org.opencontainers.image.version="${VERSION}"
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependances /app/node_modules ./node_modules
COPY apps/partage/package.json ./package.json
COPY apps/partage/src ./src
# Not root. The service writes nothing on the disk.
USER node
EXPOSE 8080
# No shell, so that SIGTERM reaches node itself (clean stop).
CMD ["node", "src/principal.mjs"]
