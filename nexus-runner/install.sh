#!/usr/bin/env bash
# Nexus Runner — instalador automático (Ubuntu/Debian/Oracle Linux/RHEL)
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "[nexus-runner] execute como root: sudo bash install.sh"; exit 1
fi

TARGET="/opt/nexus-runner"
mkdir -p "$TARGET"

detect_os() {
  if [[ -f /etc/os-release ]]; then
    . /etc/os-release; echo "${ID_LIKE:-$ID}"
  else echo unknown; fi
}

install_docker() {
  if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then
    echo "[nexus-runner] Docker já instalado."; return
  fi
  echo "[nexus-runner] Instalando Docker…"
  local os; os="$(detect_os)"
  case "$os" in
    *debian*|*ubuntu*)
      apt-get update
      apt-get install -y ca-certificates curl gnupg
      install -m 0755 -d /etc/apt/keyrings
      curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
      chmod a+r /etc/apt/keyrings/docker.gpg
      echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
        > /etc/apt/sources.list.d/docker.list
      apt-get update
      apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
      ;;
    *rhel*|*fedora*|*ol*|*oracle*|*centos*)
      dnf -y install dnf-plugins-core || yum -y install yum-utils
      (dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo 2>/dev/null) \
        || yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
      (dnf -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin) \
        || yum -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
      ;;
    *) echo "[nexus-runner] SO não reconhecido ($os). Instale Docker manualmente."; exit 1;;
  esac
  systemctl enable --now docker
}

install_docker

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cp -r "$SCRIPT_DIR"/{Dockerfile,docker-compose.yml,package.json,src,update.sh} "$TARGET"/
[[ -f "$TARGET/.env" ]] || cp "$SCRIPT_DIR/.env.example" "$TARGET/.env"

echo "[nexus-runner] Edite $TARGET/.env e defina NEXUS_RUNNER_TOKEN."
read -r -p "Pressione ENTER quando terminar…" _

cd "$TARGET"
docker compose build
docker compose up -d

sleep 3
if curl -fsS http://localhost:8787/healthz >/dev/null; then
  echo "[nexus-runner] OK — rodando em http://localhost:8787"
  echo "[nexus-runner] Exponha via Cloudflare Tunnel e cadastre no painel Nexus Bolt → Runners."
else
  echo "[nexus-runner] Falhou o healthcheck. Veja: docker compose -f $TARGET/docker-compose.yml logs"
  exit 1
fi
