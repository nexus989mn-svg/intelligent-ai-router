#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
docker compose pull || true
docker compose build --pull
docker compose up -d
echo "[nexus-runner] Atualizado."
