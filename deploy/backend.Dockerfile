# Backend-ul de producție (doar pe ramura `production`). Construit în CI din RĂDĂCINA repo-ului,
# pentru linux/arm64 (serverul e ARM). Regulile de ignorare: deploy/backend.Dockerfile.dockerignore.
#
# Spre deosebire de backend/Dockerfile, imaginea păstrează Prisma CLI și tsx, fiindcă la fiecare
# pornire rulează migrările, seed-ul (datele demo) și, dacă harta e goală, importul locurilor din
# OpenStreetMap. Seed-ul și importul sunt idempotente (upsert), deci pot rula de câte ori vrem.
FROM node:24-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci && npm cache clean --force
COPY backend/ ./
# Clientul Prisma (nu se urcă în repo), apoi compilarea TypeScript-ului
RUN npx prisma generate && npm run build

ENV NODE_ENV=production \
    PORT=3000 \
    UPLOAD_DIR=/app/uploads \
    PATH=/app/node_modules/.bin:$PATH
# Folderul imaginilor încărcate (în compose e volumul `uploads`); trebuie să fie al utilizatorului node.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3000
# `exec` ca Node să primească direct SIGTERM de la Docker (oprire curată).
CMD ["sh", "-c", "prisma migrate deploy && prisma db seed && tsx src/scripts/import-osm-places.ts --if-empty && exec node dist/server.js"]
