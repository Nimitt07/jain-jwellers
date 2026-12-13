# The API, for Google Cloud Run. The website is hosted separately, see firebase.json.
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin/package.json apps/admin/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
COPY services/api/package.json services/api/
RUN npm ci --omit=dev --workspace services/api --no-audit --no-fund && npm cache clean --force
COPY packages/shared packages/shared
COPY services/api services/api
USER node
WORKDIR /app/services/api
CMD ["node", "--import", "tsx", "src/server.ts"]
