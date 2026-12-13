FROM node:26.13.1-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./

RUN npm ci --omit=dev --no-audit --no-fund

COPY --chown=node:node . .

USER node

EXPOSE 5000

CMD ["node", "server.js"]
