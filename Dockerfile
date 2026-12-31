# Stage 1: Build React + Vite frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /build/frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Minimal Python runtime (Home Assistant OS add-on + standalone Docker)
FROM python:3.12-alpine
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VAULT_DIR=/data/vault \
    STATIC_DIR=/app/static

RUN apk add --no-cache bash

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

COPY backend/app ./app
COPY sample_vault ./sample_vault
COPY --from=frontend-builder /build/frontend/dist ./static

COPY bashio_stub.sh /usr/local/lib/bashio_stub.sh
COPY with-contenv /usr/bin/with-contenv
COPY run.sh /run.sh
RUN sed -i 's/\r$//' /usr/local/lib/bashio_stub.sh /usr/bin/with-contenv /run.sh && \
    chmod +x /usr/local/lib/bashio_stub.sh /usr/bin/with-contenv /run.sh

RUN mkdir -p /data/vault /share/rhyolite

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8090/api/health')" || exit 1

CMD ["/run.sh"]
