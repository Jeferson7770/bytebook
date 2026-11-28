FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# Copia só os manifests primeiro para aproveitar o cache de camadas
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node src ./src
COPY --chown=node:node public ./public

# Não roda como root
USER node

EXPOSE 3000

# Usa a rota /health da aplicação (verifica também a conexão com o banco)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "src/app.js"]
