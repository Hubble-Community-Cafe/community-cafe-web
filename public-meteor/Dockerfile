# Build context is the repo ROOT (npm workspaces), not this folder:
#   docker build -f public-meteor/Dockerfile -t public-meteor .

# Build stage
FROM node:26-alpine AS build

# Security patches
RUN apk upgrade --no-cache

WORKDIR /app

# Copy every workspace manifest first (npm ci validates the whole workspace tree
# against the lockfile), for better layer caching.
COPY package.json package-lock.json ./
COPY shared-web/package.json ./shared-web/
COPY public-hubble/package.json ./public-hubble/
COPY public-meteor/package.json ./public-meteor/
COPY admin/package.json ./admin/
RUN npm ci --include=optional

# Copy the sources this app needs (the shared package + the app itself).
COPY shared-web/ ./shared-web/
COPY public-meteor/ ./public-meteor/

# Build (SENTRY_AUTH_TOKEN + SENTRY_ORG enable source map upload when both present).
ARG SENTRY_ORG
# Release version (the release PR title, passed by CI); empty falls back to the root package.json
# 0.0.0. Declared after npm ci, so a new version does not invalidate the dependency layer.
ARG APP_VERSION=
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN \
    SENTRY_AUTH_TOKEN=$(cat /run/secrets/SENTRY_AUTH_TOKEN 2>/dev/null) \
    SENTRY_ORG=${SENTRY_ORG} \
    APP_VERSION="$APP_VERSION" \
    npm run build --workspace @cafe/public-meteor

# Production stage
FROM nginx:alpine

RUN apk upgrade --no-cache

COPY public-meteor/nginx.conf /etc/nginx/conf.d/default.conf
COPY public-meteor/nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/public-meteor/dist /usr/share/nginx/html

# Runtime config injection: rewrite config.js from env at container startup.
RUN echo '#!/bin/sh' > /docker-entrypoint.d/40-inject-config.sh && \
    echo 'cat > /usr/share/nginx/html/config.js << EOF' >> /docker-entrypoint.d/40-inject-config.sh && \
    echo 'window.__RUNTIME_CONFIG__ = {' >> /docker-entrypoint.d/40-inject-config.sh && \
    echo '  API_URL: "${API_URL:-}",' >> /docker-entrypoint.d/40-inject-config.sh && \
    echo '  SENTRY_DSN: "${SENTRY_DSN:-}",' >> /docker-entrypoint.d/40-inject-config.sh && \
    echo '};' >> /docker-entrypoint.d/40-inject-config.sh && \
    echo 'EOF' >> /docker-entrypoint.d/40-inject-config.sh && \
    chmod +x /docker-entrypoint.d/40-inject-config.sh

# Substitute the API origin (from API_URL) into the CSP's __API_ORIGIN__ placeholder at startup,
# so connect-src/img-src match the environment (localhost, test, or the live apex).
RUN echo '#!/bin/sh' > /docker-entrypoint.d/41-inject-csp.sh && \
    echo 'O="${API_URL:-}"; O="${O%/}"' >> /docker-entrypoint.d/41-inject-csp.sh && \
    echo 'sed -i "s#__API_ORIGIN__#${O}#g" /etc/nginx/conf.d/default.conf' >> /docker-entrypoint.d/41-inject-csp.sh && \
    chmod +x /docker-entrypoint.d/41-inject-csp.sh

RUN chown -R nginx:nginx /usr/share/nginx/html && \
    chown -R nginx:nginx /etc/nginx/conf.d && \
    chown -R nginx:nginx /var/cache/nginx && \
    touch /var/run/nginx.pid && \
    chown -R nginx:nginx /var/run/nginx.pid

EXPOSE 80
USER nginx
CMD ["nginx", "-g", "daemon off;"]
