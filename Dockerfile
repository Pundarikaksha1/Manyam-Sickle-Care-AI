# Stage 1: Build unified frontend static bundle (discard node_modules afterward)
FROM node:22-alpine AS frontend-builder
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY server ./server
COPY src ./src
RUN npx vite build --outDir /build/backend_static --emptyOutDir

# Stage 2: Minimal Python CPU runtime serving both static UI and FastAPI AI backend
FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MALLOC_ARENA_MAX=2 \
    TF_CPP_MIN_LOG_LEVEL=2 \
    TF_ENABLE_ONEDNN_OPTS=0 \
    CUDA_VISIBLE_DEVICES=-1 \
    MANYAM_SERVE_STATIC=true \
    PORT=10000

RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend

COPY backend/requirements-render.txt ./requirements.txt
RUN pip install --no-cache-dir --root-user-action=ignore -r requirements.txt

COPY backend/ ./
COPY --from=frontend-builder /build/backend_static ./static

RUN mkdir -p /app/backend/generated_reports && chmod -R 777 /app/backend

EXPOSE 10000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-10000}"]
