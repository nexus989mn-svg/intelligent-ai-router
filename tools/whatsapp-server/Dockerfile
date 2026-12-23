# Servidor de WhatsApp Web da Nexus (Render). Sem disco: a sessão fica no banco da Nexus.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY *.mjs ./
ENV NODE_ENV=production
EXPOSE 10000
CMD ["node", "server.mjs"]
