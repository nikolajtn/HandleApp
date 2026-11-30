# The Node container: server, web view and MCP App UI in one image.
# Build from the repo root: docker build -t madplan-server .

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/mcp-ui/package.json apps/mcp-ui/
COPY packages/ui/package.json packages/ui/
COPY packages/contracts/package.json packages/contracts/
# Uses the lockfile when it is committed (it should be, after the first npm install).
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
ARG WEB_BASE_URL=https://plan.vektor.social
ARG APP_ONLY_TOOLS=false
ENV VITE_WEB_BASE_URL=$WEB_BASE_URL VITE_APP_ONLY_TOOLS=$APP_ONLY_TOOLS
RUN npm test && npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    APP_ROOT=/app \
    MIGRATIONS_DIR=/app/db/migrations \
    PORT=8080
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server/package.json ./apps/server/
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/apps/mcp-ui/dist ./apps/mcp-ui/dist
COPY db ./db
USER node
EXPOSE 8080
CMD ["node", "apps/server/dist/main.js"]
