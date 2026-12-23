# Nexus V47 — OmniRoute fora, AI OS completo, contrato com aprovação do advogado

## SQL (Supabase, depois dos da V42, V44 e V46)
`supabase/migrations/20261223030000_nexus_v47_contrato_modelo.sql`

## O que mudou
- OmniRoute saiu: menu, painel, despertador, backup e a pasta tools/omniroute-render.
  O serviço "nexus-omniroute" no Render ficou suspenso (dá para apagar lá quando quiser).
- AI OS: liga agentes já prontos ("Agentes ligados a este AI OS") e consulta cada um quando o assunto é dele.
- "Para o PC do cliente": baixa uma página de atendimento que roda no computador do cliente
  (node servidor.mjs). As respostas continuam vindo da Nexus.
- Contrato: o modelo fica em Agentes → Empresa. Baixe, mande para o advogado, inclua as cláusulas que ele pedir
  e clique em "Aprovado pelo advogado". Antes disso, os contratos ficam em rascunho (sem link);
  depois, em Clientes → Contrato → "Liberar contrato".

## WhatsApp no Render
1. Render → Account Settings → API Keys → crie uma chave.
2. Lovable → Cloud → Secrets: nome RENDER_API_KEY, cole a chave.
3. Nexus → Agentes → WhatsApp → "Servidor de teste (grátis)" ou "Servidor de clientes (pago, 24h)".

## Lentidão e travamento
- Chat: as mensagens antigas não são redesenhadas a cada letra digitada (antes, cada tecla redesenhava a conversa inteira).
- Fundo animado: para enquanto você digita, toca ou rola a tela. No celular ele fica parado (uma imagem),
  a não ser que você ligue os efeitos de propósito.
- Painéis: os dados não recarregam toda vez que você volta para a aba; o que foi buscado há menos de 20 s é reaproveitado.
