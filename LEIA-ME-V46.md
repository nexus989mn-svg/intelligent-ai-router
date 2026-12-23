# Nexus V46 — Agentes de atendimento, Clientes, Contrato e WhatsApp

Este pacote já traz a V44 e a V45 junto (é só subir este).

## 1. Rodar o SQL no banco (nesta ordem, no SQL Editor do Supabase)
1. `supabase/migrations/20261222210000_nexus_v42_membros.sql` (se ainda não rodou)
2. `supabase/migrations/20261222230000_nexus_v44_painel_membro.sql`
3. `supabase/migrations/20261223010000_nexus_v46_agentes_clientes.sql`

## 2. Primeiro uso
- Admin → **Agentes → Empresa**: preencha razão social, CNPJ, endereço e quem assina (vai em todo contrato).
- **Agentes → Teste**: crie o agente, preencha regras, horários, serviços e base de conhecimento, converse,
  rode o **teste de segurança**, escolha o **modelo pago** e clique em **Liberar para o cliente**.
- O cliente aparece em **Clientes** com o link de assinatura (assina com o dedo) e o PDF completo.
- O texto do contrato é um modelo: peça para um advogado revisar uma vez.

## 3. WhatsApp (sem Evolution e sem n8n)
- **WhatsApp Web (QR)**: precisa de um servidor (pasta `tools/whatsapp-server`).
  - Pelo botão da Nexus: cole a chave do Render nos segredos da Nexus com o nome `RENDER_API_KEY`
    (Render → Account Settings → API Keys). A Nexus mostra o plano e o preço e só cria depois que você confirma.
  - Servidor grátis (teste) dorme: no cron-job.org chame `https://SEU-SERVIDOR.onrender.com/health` a cada 10 min.
  - Servidor de clientes: plano pago do Render (não dorme). O valor sai do cartão da sua conta Render.
- **API oficial da Meta**: no agente → WhatsApp → API oficial; cole o Phone number ID e o token,
  e coloque a URL e o verify token que a Nexus mostrar no webhook do app da Meta (campo "messages").

## 4. Automações (sem n8n)
No agente → Automações: avisar a equipe no WhatsApp, mensagem ao cliente, lembrete antes do horário e webhook.
Lembretes saem a cada sinal do servidor de WhatsApp (5 min). Opcional: cron-job.org em
`https://SEU-DOMINIO/api/public/bot/tick` com o cabeçalho `x-nexus-token` = seu `NEXUS_GATEWAY_TOKEN`.

## 5. Membros
Em Membros, as caixinhas **Agentes** e **AI OS** liberam a função; cada membro só vê os agentes e clientes dele.
