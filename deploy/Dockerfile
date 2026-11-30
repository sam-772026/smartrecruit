# CareMatch app image. Build from the repo root: docker compose -f deploy/docker-compose.yml build
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx prisma generate && npm run build

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl curl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 VIDEO_DIR=/data/videos
COPY --from=build /app /app
RUN useradd --system --uid 1001 app && mkdir -p /data/videos && chown -R app /data /app/.next
USER app
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
