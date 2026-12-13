FROM node:24-slim AS base

FROM base AS dependencies

WORKDIR /usr/app

COPY package.json package-lock.json ./

RUN npm ci

FROM dependencies AS builder

COPY tsconfig.json ./
COPY src ./src

RUN npm run build
RUN npm prune --omit=dev

FROM base AS runner

ENV NODE_ENV=production
WORKDIR /usr/app

COPY --from=builder /usr/app/dist ./dist
COPY --from=builder /usr/app/node_modules ./node_modules
COPY --from=builder /usr/app/package.json ./package.json

USER node

CMD ["node", "dist/Bot.js"]