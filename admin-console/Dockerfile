FROM node:22-bookworm-slim AS compile
WORKDIR /app/admin-console
COPY admin-console/package.json admin-console/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY admin-console/login ./login
RUN npm run build:login

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app/admin-console
COPY admin-console/package.json admin-console/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && node -e "require('firebase-admin/app')"
COPY --chown=node:node admin-console/*.cjs ./
COPY --chown=node:node admin-console/public ./public
COPY --from=compile --chown=node:node /app/admin-console/public/admin-login.bundle.js ./public/admin-login.bundle.js
COPY --chown=node:node firebase/notifications-server.cjs firebase/notifications-receipts.cjs firebase/workspace-server.cjs /app/firebase/
USER node
EXPOSE 8080
CMD ["node","local.cjs"]
