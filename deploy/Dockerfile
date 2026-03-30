# ---- Stage 1: Build frontend ----
FROM node:22-alpine AS frontend-build

WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---- Stage 2: Production image ----
FROM python:3.12-slim

# Security: run as non-root
RUN groupadd -r app && useradd -r -g app -d /app -s /sbin/nologin app

WORKDIR /app

# Install uv for fast dependency management
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

# Install Python dependencies
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

# Copy application code
COPY server/ server/

# Copy built frontend
COPY --from=frontend-build /build/web/dist /app/web/dist

# Create logs directory owned by app user
RUN mkdir -p /app/server/logs/sessions && chown -R app:app /app

# Install nginx and curl (for healthcheck)
RUN apt-get update && apt-get install -y --no-install-recommends nginx curl && \
    rm -rf /var/lib/apt/lists/* && \
    chown -R app:app /var/log/nginx /var/lib/nginx /run

# Nginx config
COPY deploy/nginx.conf /etc/nginx/nginx.conf

USER app

EXPOSE 8080

# Start both nginx and uvicorn
CMD ["sh", "-c", "uv run uvicorn server.app.main:app --host 127.0.0.1 --port 8000 --workers 1 & nginx -g 'daemon off;'"]
