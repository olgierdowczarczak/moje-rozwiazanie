FROM node:26-alpine AS base
WORKDIR /app
# The Prisma CLI neither checks for updates nor reports usage.
ENV CHECKPOINT_DISABLE=1

FROM base AS build
# `npm ci` generates the Prisma client, which needs the schema and configuration.
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM base
ENV NODE_ENV=production
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# The client generated here is not used: the compiled one comes from the build.
RUN npm ci --omit=dev && npm cache clean --force && rm -rf src
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
# Pending migrations are applied first. `exec` passes stop signals to Node.js.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
