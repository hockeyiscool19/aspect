# The hosted Aspect (Cloud Run service `aspect`): the viewer, the audit API and real WebKit, Chromium and Firefox.
# The Playwright image matches the @playwright/test version in package-lock.json, so its browsers are the ones
# the runner expects. Bump both together.
FROM mcr.microsoft.com/playwright:v1.66.0-noble

ARG IMAGE_SOURCE=https://github.com/hockeyiscool19/aspect
ARG IMAGE_REVISION=unknown
ARG IMAGE_VERSION=0.0.0
ARG IMAGE_CREATED=unknown
LABEL org.opencontainers.image.source=$IMAGE_SOURCE \
      org.opencontainers.image.revision=$IMAGE_REVISION \
      org.opencontainers.image.version=$IMAGE_VERSION \
      org.opencontainers.image.created=$IMAGE_CREATED \
      org.opencontainers.image.title=aspect

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build -- --base /aspect/ && npm run build:server\
 && chown -R pwuser:pwuser /app

ENV NODE_ENV=production PORT=8080 ASPECT_BASE=/aspect
USER pwuser
EXPOSE 8080
CMD ["node", "server/dist/main.mjs"]
