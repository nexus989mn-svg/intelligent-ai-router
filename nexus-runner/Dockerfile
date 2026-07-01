# Nexus Runner — imagem de produção
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates curl python3 build-essential \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd -g 10001 runner && useradd -u 10001 -g runner -m -s /bin/bash runner

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY src ./src

RUN mkdir -p /var/lib/nexus-runner && chown -R runner:runner /var/lib/nexus-runner /app
USER runner

ENV RUNNER_PORT=8787 \
    WORKSPACES_DIR=/var/lib/nexus-runner

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD curl -fsS http://localhost:8787/healthz || exit 1

CMD ["node", "src/server.js"]
