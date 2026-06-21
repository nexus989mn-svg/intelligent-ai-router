# Nexus IA — Plano de Implementação

App web mobile-first que funciona como **gateway único de IA para o n8n**, com fila circular de 13 provedores, painel administrativo e endpoint compatível com OpenAI.

---

## Stack

- **Frontend:** TanStack Start (já configurado) — tema escuro, preto + amarelo, mobile-first.
- **Backend:** Lovable Cloud (Postgres + Auth + Edge Functions).
- **Gateway de IA:** Edge Function pública `/api/public/v1/chat/completions` (compatível OpenAI / n8n / HTTP Request).
- **Segurança das chaves:** todas as API keys dos provedores guardadas como **secrets** no Lovable Cloud (nunca no código). Você vai colá-las num formulário seguro — não vão para o repositório.

---

## Estrutura de telas (mobile-first)

### Público
- `/` — **Central operacional** (status geral, provedor em uso, nº de requisições, última atividade, indicador 🟢, campo de teste de IA).
- `/auth` — login (email/senha). Admin inicial: `nexus989mn@gmail.com`.

### Admin (`/_authenticated/admin/...`)
- `dashboard` — métricas gerais.
- `providers` — lista, ativar/desativar, editar, adicionar/remover, reordenar fila (drag).
- `queue` — fila circular atual, posição de cada provedor.
- `logs` — data/hora, provedor, modelo, tempo de resposta, erro, motivo da troca, tokens.
- `settings/general`, `settings/api`, `settings/auth`, `settings/schedule`, `settings/maintenance`.
- `setup` — **Configuração Inicial** com os 13 campos de API key; ao salvar, testa todos automaticamente.

---

## Banco de dados (Lovable Cloud)

- `profiles` (id → auth.users, email, created_at).
- `user_roles` (user_id, role enum `admin|user`) + função `has_role()` SECURITY DEFINER (padrão seguro, sem escalada).
- `providers` — id, slug, nome, secret_name, base_url, default_model, enabled, status (`active|no_credit|error|disabled|testing`), queue_position, last_used_at, last_error_at, last_error, avg_response_ms, request_count.
- `request_logs` — ts, provider_id, model, latency_ms, status, error, switch_reason, est_tokens.
- `settings` — chave/valor (maintenance_mode, etc).

Seed inicial: insere os 13 provedores desabilitados; viram `active` quando a key for validada.

---

## Gateway (Edge Function)

`POST /api/public/v1/chat/completions` — payload OpenAI:

```
n8n → Nexus IA → fila circular → primeiro provedor "active" →
  se 401/402/403/429/quota/insufficient/timeout/unavailable →
  marca status apropriado, move para o fim da fila, tenta o próximo →
  repete até obter resposta ou esgotar.
```

Cada tentativa grava `request_logs`. Nunca interrompe enquanto houver provedor funcional.

Endpoint auxiliar `POST /api/public/v1/test-provider` (interno, autenticado) para validar uma key recém-cadastrada.

### Adaptadores por provedor
Cada provedor tem um adapter que traduz o payload OpenAI para o formato nativo (Gemini, Cohere, Cloudflare AI etc.) e normaliza a resposta. Detecção de erros padronizada.

**Novita:** detecta automaticamente o voucher "Agent Sandbox" via endpoint de billing e prioriza seu uso.

---

## Status dos provedores
🟢 ATIVO · 🟡 SEM CRÉDITO · 🔴 ERRO · ⚫ DESABILITADO · 🔵 TESTANDO

---

## Design system
- `src/styles.css`: fundo `oklch(0.12 0 0)` (preto), foreground branco, **primary amarelo** `oklch(0.85 0.18 95)`, accents sutis.
- Tipografia: display tech (ex. Space Grotesk) + body (Inter).
- Componentes shadcn customizados com variantes `nexus` (botão amarelo, cards com borda fina, status pill).
- Ícone Nexus IA: símbolo minimalista amarelo/preto gerado.

---

## Detalhes técnicos

- **Secrets** (server-side, nunca expostos): `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `MISTRAL_API_KEY`, `DEEPINFRA_API_KEY`, `SAMBANOVA_API_KEY`, `NVIDIA_NIM_API_KEY`, `COHERE_API_KEY`, `FIREWORKS_API_KEY`, `GITHUB_MODELS_TOKEN`, `NOVITA_API_KEY`.
- Server functions com `requireSupabaseAuth` para painel admin; gateway público sob `/api/public/*` valida apenas o `Authorization: Bearer <NEXUS_API_TOKEN>` (token gerado pelo admin para o n8n consumir).
- RLS em todas as tabelas; logs/providers só leitura/escrita via `has_role(uid,'admin')`.

---

## Etapas de execução

1. Enable Lovable Cloud, migrations (profiles, user_roles, providers seed, logs, settings, NEXUS_API_TOKEN).
2. Auth + bootstrap do admin `nexus989mn@gmail.com`.
3. Design system (cores, fontes, ícone).
4. Tela principal pública + campo de teste.
5. Painel admin (dashboard, providers, queue, logs, settings, setup).
6. Adapters dos 13 provedores + edge function gateway com rotação circular.
7. Testes automáticos de keys + ativação.

---

## ⚠️ Sobre as chaves que você colou

Você colou as keys no chat. **Vou pedir que você as insira novamente num formulário seguro** (via tela de Configuração Inicial após o login de admin) — assim elas ficam criptografadas como secrets e não no histórico. Recomendo **rotacionar todas elas agora** no painel de cada provedor, já que ficaram expostas em texto plano.

Pode confirmar para eu começar a construir?