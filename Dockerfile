# syntax=docker/dockerfile:1

# --- deps: install the whole workspace (API + shared + web) + Prisma client ---
FROM node:22-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# npm ci resolves the workspaces, so every workspace manifest must be present.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY web/package.json ./web/
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate

# --- build: compile the API + the SPA, then prune to production deps ---
FROM deps AS build
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
COPY shared ./shared
COPY web ./web
RUN npm run build
# The SPA compiles to web/dist; the runtime serves it as static files (D12, §11).
RUN npm run build -w web
RUN npm prune --omit=dev
RUN npx prisma generate

# --- dev: full toolchain, hot reload (source is bind-mounted in compose) ---
FROM node:22-slim AS dev
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=development
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# --- runtime: production image, migrates then serves ---
FROM node:22-slim AS runtime
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The SPA ships as static files only (no web toolchain at runtime); ServeStatic
# reads web/dist relative to the working directory (/app/web/dist).
COPY --from=build /app/web/dist ./web/dist
COPY prisma ./prisma
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main"]
