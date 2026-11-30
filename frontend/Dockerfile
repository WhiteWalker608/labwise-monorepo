# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app/frontend
ENV CI=1 \
    EXPO_NO_TELEMETRY=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app.json tsconfig.json App.tsx index.ts ./
COPY src/ ./src/
COPY scripts/pwa.mjs ./scripts/pwa.mjs
# Includes the pre-generated public/demo-audio AAC files; never reads a key or runs TTS.
COPY public/ ./public/
# Compose supplies the backend-contract source context. Type-only imports need
# this monorepo-relative path; no backend runtime enters the final web image.
COPY --from=backend-contract /contracts.ts /householdContracts.ts /app/backend/src/
ARG EXPO_PUBLIC_API_URL=""
ENV EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL}
RUN npm run build && test -f dist/demo-audio/manifest.json

FROM nginx:alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Print the app URL in `docker compose up` logs before Nginx starts.
COPY --chmod=755 docker-entrypoint.d/ /docker-entrypoint.d/
COPY --from=build /app/frontend/dist/ /usr/share/nginx/html/
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
