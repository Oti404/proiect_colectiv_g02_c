# Etapa 1: compilăm TypeScript-ul
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Generăm clientul Prisma (nu se urcă în repo), apoi compilăm
RUN npx prisma generate && npm run build

# Etapa 2: imaginea finală, doar cu ce trebuie la rulare
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Folderul imaginilor încărcate (în compose e un volum); trebuie să fie al utilizatorului node.
RUN mkdir -p uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]