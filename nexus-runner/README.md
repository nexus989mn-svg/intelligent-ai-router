# Nexus Runner

Executor seguro do módulo **Nexus Bolt**. Recebe ações estruturadas emitidas pela Nexus IA através do backend Lovable e executa: shell, git, npm/pnpm, build, testes, preview, deploy. **Não contém lógica de IA** — apenas executa.

## Arquitetura

```
Nexus IA (cérebro)
      │  gera ação estruturada
      ▼
Lovable Backend (Cloudflare Worker)
      │  POST /actions/dispatch  (Bearer NEXUS_RUNNER_TOKEN)
      ▼
Nexus Runner (esta VPS)  ── workspace por projeto ── shell/git/build/deploy
      │  stream logs de volta via POST /actions/:id/log
      ▼
Supabase (bolt_action_logs)
```

## Instalação em 1 comando (Ubuntu/Oracle Linux)

```bash
curl -fsSL https://raw.githubusercontent.com/<seu-fork>/nexus-runner/main/install.sh | sudo bash
```

Ou, dentro do repositório clonado:

```bash
sudo bash nexus-runner/install.sh
```

O script:
1. Detecta SO (Ubuntu/Debian/Oracle Linux/RHEL) e instala Docker + Compose se ausentes.
2. Copia `docker-compose.yml` para `/opt/nexus-runner/`.
3. Cria `/opt/nexus-runner/.env` a partir do template (você preenche `NEXUS_RUNNER_TOKEN` e `LOVABLE_CALLBACK_URL`).
4. Sobe o serviço com `docker compose up -d` e registra restart automático.
5. Faz healthcheck em `http://localhost:8787/healthz`.

## Variáveis obrigatórias (`.env`)

| Nome                    | Descrição                                                              |
|-------------------------|------------------------------------------------------------------------|
| `NEXUS_RUNNER_TOKEN`    | Token compartilhado; **mesmo valor** cadastrado no secret da Nexus.    |
| `LOVABLE_CALLBACK_URL`  | `https://intelligent-ai-router.lovable.app` (base do backend Nexus). O Executor usa esta conexão de saída para heartbeat, fila e callbacks; `NEXUS_RUNNER_URL` não é obrigatório no site. |
| `RUNNER_PORT`           | Porta local (default `8787`).                                          |
| `WORKSPACES_DIR`        | Diretório onde ficam os projetos (default `/var/lib/nexus-runner`).    |

## Expor via Cloudflare Tunnel

Como você já tem o tunnel `nexus900.duckdns.org` no ar, adicione um hostname:

```
runner.nexus900.duckdns.org  →  http://localhost:8787
```

Depois cadastre a URL no painel **Nexus Bolt → Runners** da Nexus.

## Endpoints

| Método | Caminho              | Descrição                                       |
|--------|----------------------|-------------------------------------------------|
| GET    | `/healthz`           | Healthcheck público                             |
| GET    | `/version`           | Versão + capacidades                            |
| POST   | `/actions/dispatch`  | Executa ação (autenticado)                      |
| POST   | `/designer/research` | Coleta referências visuais reais com Chromium  |
| GET    | `/actions/:id`       | Status + resultado                              |
| WS     | `/terminal`          | PTY interativo por projeto (autenticado)        |

Todas as rotas exceto `/healthz` e `/version` exigem header `Authorization: Bearer <NEXUS_RUNNER_TOKEN>`.

## Atualização

```bash
cd /opt/nexus-runner && sudo bash update.sh
```

Pull da imagem, `docker compose up -d`, sem perder workspaces.

## Segurança

- Cada projeto tem workspace isolado dentro de `WORKSPACES_DIR/<project-id>`.
- Comandos são executados como usuário `runner` (uid 10001), não root.
- Timeout de 15 min por comando; sinal SIGTERM depois SIGKILL.
- Todo output vai stream ao backend Nexus, que grava em `bolt_action_logs`.
