# Frontend-ul de producție (doar pe ramura `production`). Construit în CI din RĂDĂCINA repo-ului,
# pentru linux/arm64. Regulile de ignorare: deploy/frontend.Dockerfile.dockerignore.
#
# Diferența față de frontend/Dockerfile: nginx NON-ROOT pe portul 8080 (cerut de server, cu
# read_only) și fără proxy /api, pe care îl face Caddy direct către backend.
FROM node:24-alpine AS build
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
USER 101
EXPOSE 8080
