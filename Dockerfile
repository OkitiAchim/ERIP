FROM node:22-bookworm-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NODE_ENV=production \
    ERIP_DATA_DIR=/tmp/erip-runtime-data \
    ERIP_PYTHON=/opt/erip-venv/bin/python3

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/
RUN npm ci --prefix backend --omit=dev

COPY backend/requirements-api.txt ./backend/requirements-api.txt
RUN python3 -m venv /opt/erip-venv \
    && /opt/erip-venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/erip-venv/bin/pip install --no-cache-dir -r backend/requirements-api.txt

COPY backend ./backend

EXPOSE 10000
CMD ["node", "backend/start.mjs"]
