# Nexus Runner — imagem de produção (inclui Chromium do Playwright)
FROM mcr.microsoft.com/playwright:v1.63.0-noble

RUN apt-get update && apt-get install -y --no-install-recommends \
    git ca-certificates curl python3 build-essential xvfb x11vnc \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY src ./src

RUN mkdir -p /var/lib/nexus-runner

ENV RUNNER_PORT=8787 \
    WORKSPACES_DIR=/var/lib/nexus-runner \
    EXECUTOR_MAX_BROWSERS=3 \
    EXECUTOR_HEADLESS=false \
    DISPLAY=:99

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD curl -fsS http://localhost:8787/healthz || exit 1

CMD ["sh", "-lc", "Xvfb :99 -screen 0 1280x800x24 >/dev/null 2>&1 & node src/server.js"]
