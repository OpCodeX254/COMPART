# COMPART backend: NestJS API + Python ranking scripts.
FROM node:20-bookworm-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate \
 && apt-get update && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm run build && pnpm prune --prod

FROM node:20-bookworm-slim
WORKDIR /app
# openssl for Prisma; python3 + numpy for the ranking algorithms.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl python3 python3-numpy \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    PYTHON_BIN=python3
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY ranking ./ranking
USER node
EXPOSE 3000
# Create/update the MongoDB collections and indexes, then start the API.
CMD ["sh", "-c", "node_modules/.bin/prisma db push --skip-generate && exec node dist/main"]
