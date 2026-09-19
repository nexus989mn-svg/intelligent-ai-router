# Nexus Executor — API de agendamentos

O Executor recebe pedidos de agendamento, abre um Chromium real na VPS
(visível no viewer noVNC da aba **Executor**) e só declara sucesso quando o
site do assinante confirma explicitamente. CAPTCHA, login ou MFA param a
execução com segurança (`needs_intervention`).

## Autenticação

| Chamador | Header |
|---|---|
| n8n / integrações | `Authorization: Bearer $EXECUTOR_API_KEY` (ou `x-api-key`) |
| Runner da VPS | `Authorization: Bearer $NEXUS_RUNNER_TOKEN` |

Base canônica: `https://intelligent-ai-router.lovable.app/api/executor`
Espelho público (para chamadores externos): `.../api/public/executor`

## Endpoints

| Método | Caminho | Quem chama | Descrição |
|---|---|---|---|
| GET | `/health` | ambos | Status do runner |
| GET | `/companies` | cliente | Lista UUID, nome e slug válidos para configurar o n8n |
| POST | `/tasks` | cliente | Cria tarefa e entra na fila |
| GET | `/tasks?company_id=&status=&limit=` | cliente | Lista tarefas |
| GET | `/tasks/:id` | cliente | Tarefa + logs + screenshots assinados |
| POST | `/tasks/:id/cancel` | cliente | Cancela |
| POST | `/tasks/:id/retry` | cliente | Recoloca na fila |
| POST | `/claim` | runner | Puxa próximas tarefas (modelo pull) |
| POST | `/tasks/:id/callback` | runner | Atualiza status/evidência |
| POST | `/tasks/:id/logs` | runner | Envia log |
| POST | `/tasks/:id/screenshot` | runner | Envia PNG em base64 |

## Criar tarefa

```bash
curl -X POST https://intelligent-ai-router.lovable.app/api/public/executor/tasks \
  -H "Authorization: Bearer $EXECUTOR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "company_id": "slug-ou-uuid-da-empresa-cadastrada",
    "action": "book",
    "service": "Corte masculino",
    "date": "2026-09-10",
    "time": "14:30",
    "customer": { "name": "João Silva", "phone": "+5511999998888" },
    "conversation_id": "wa-5511999998888",
    "callback_url": "https://seu-n8n/webhook/executor"
  }'
```

A URL do site **nunca** vem do pedido: é lida de `executor_websites` a partir
de `company_id` (+ `website_id` opcional). `company_id` aceita UUID, slug ou
nome exato cadastrado. Consulte `GET /companies` com o mesmo Bearer antes de
configurar o nó. Também são aceitos os aliases `companyId`, `company_slug`,
`tenant_id`, `websiteId`, `callbackUrl` e `conversationId`. Empresa desabilitada ou site
inexistente retorna `company_disabled` / `website_not_found`.

Resposta: `201 { "task_id": "...", "status": "queued" }`.
Se faltar dado do cliente, o status vem `needs_customer` com
`evidence.missingFields`.

## Ações

`book` (agendar), `availability` (consultar horários), `cancel`,
`reschedule`, `link` (retornar link direto).

## Estados

`queued → starting → running → (waiting) → completed | failed | cancelled |
needs_customer | needs_intervention | needs_confirmation`

- `completed`: confirmação real encontrada na página (texto e/ou protocolo).
- `needs_confirmation`: fluxo terminou sem confirmação explícita — nunca é sucesso.
- `needs_intervention`: CAPTCHA, login ou MFA detectados; screenshot anexado.

## Callback para o cliente (n8n)

```json
{
  "task_id": "...", "company_id": "...", "conversation_id": "wa-...",
  "action": "book", "status": "completed",
  "evidence": { "url": "...", "confirmationCode": "AB12CD", "stepsCompleted": 7 },
  "result": { "confirmationCode": "AB12CD" }
}
```

## Fluxo n8n sugerido

1. **HTTP Request** → `POST /api/public/executor/tasks` com os dados do cliente.
2. **Webhook** recebendo o `callback_url` acima → ramifique por `status`.
3. Em `needs_customer`, pergunte o campo faltante e chame `POST /tasks` novamente.
4. Em `needs_intervention`, avise o operador; a aba Executor mostra a tela ao vivo.

## Runner na VPS

Variáveis no `/opt/nexus-runner/.env`:

```
NEXUS_RUNNER_TOKEN=...            # igual ao secret no Nexus
LOVABLE_CALLBACK_URL=https://intelligent-ai-router.lovable.app
EXECUTOR_MAX_BROWSERS=3
EXECUTOR_HEADLESS=false           # false = visível no VNC
EXECUTOR_LIVE_URL=https://nexus900.duckdns.org/vnc_lite.html?autoconnect=true
DISPLAY=:99
```

O runner aceita push (`POST /executor/tasks`) e também faz pull a cada 5s
(`POST /claim`), então tarefas nunca ficam presas se o push falhar.
Limite global de 3 navegadores simultâneos por empresa.
