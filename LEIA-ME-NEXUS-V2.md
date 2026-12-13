# Nexus IA v2 — o que mudou e como subir no Lovable

## Como subir
1. Envie este ZIP no Lovable (substitui o projeto atual).
2. O Lovable aplica sozinho a migração `supabase/migrations/20261213010000_nexus_v2_upgrade.sql`.
   Se ele perguntar, aprove a migração. Ela só ACRESCENTA tabelas e triggers.
3. Se o Lovable pedir uma instrução, cole:
   > Aplique a migração supabase/migrations/20261213010000_nexus_v2_upgrade.sql e publique.
   > Não altere as rotas /api/public/v1/* nem os formatos de resposta.

## Nada quebra para os apps que já usam a Nexus
- Rotas, formatos de resposta e tokens da API continuam iguais.
- Skills só entram na API quando o app pede (`"nexus_skills": "auto"`).

## Novidades
- **Segurança:** Teste rápido e chat só para admin; cadastro fechado (só convidados, aba Segurança);
  verificação em duas etapas (aba Segurança → Configurar agora); limite de chamadas por minuto;
  registro de alterações; logout automático após 30 min parado.
- **Streaming real** em `/api/public/v1/chat/completions` com `stream: true`.
- **API no formato do Claude:** `POST /api/public/v1/messages` (cabeçalho `x-api-key: SEU_TOKEN`).
- **Rotação:** provedores "sem crédito" voltam a ser testados após 60 min (antes ficavam fora para sempre).
- **Visual cinematográfico** com o mascote **Nexo**, e painel responsivo no computador (menu lateral).
- **Nexus central:** rota `/nexus` com chat completo (conversas salvas, anexos, imagem/voz/vídeo, skills).
- **Aba Skills:** suas skills (HortiGestor, ERP Segurança, Premium Business, Cinematic Web Studio, Grill Me)
  + 10 skills originais + 3 skills do Designer. Dá para criar, editar, importar SKILL.md e testar.
- **Designer:** a IA gratuita gera só a imagem (sem texto, prompt curto em inglês por nicho) e o
  compositor coloca todo o texto do cliente. Para voltar ao modo antigo: `DESIGN_TEXT_BY_AI=1`.
- **Clone de voz:** qualquer áudio (WhatsApp, m4a, mp3) vira WAV limpo antes de enviar; o painel nunca
  troca por voz genérica sem avisar; Spaces gratuitos do Hugging Face como reserva.
- **Gerador 3D:** fila que espera e tenta de novo sozinha, layout novo, ZIP sem travar,
  Meshy/Tripo preparados e desligados.

- **Navegação gratuita:** a Nexus pesquisa e lê páginas (DuckDuckGo, Wikipedia e leitor gratuito),
  sozinha quando a pergunta pede informação atual, ou pela ferramenta **Pesquisar** do chat. As respostas citam as fontes.
- **Criador de agentes:** no chat ("cria um agente de atendimento para pizzaria") ou na aba **Agentes**.
  A Nexus pesquisa o nicho, monta o agente, liga as skills que já existem, busca ou escreve as que faltam
  e testa com 3 conversas antes de mostrar. Você salva e conversa com ele no chat.
- **Skills da internet:** na aba Skills, "Buscar na internet", "Nexus escreve" ou importar por link de SKILL.md.

## Visual novo (v2.1)

- **O chat é o app.** Ao entrar você cai direto no chat (estilo ChatGPT/Claude), com histórico na lateral, "+" para anexar, criar imagem, vídeo, voz, pesquisar na web, criar agente e escolher skills. Botão de regenerar na última resposta.
- **Funções abrem como páginas de configuração** (botão "Funções" no chat ou ícone de grade): Dashboard, Monitoramento, Logs, Agentes, Skills, Provedores, Credenciais, Fila, Smart Routing, n8n, Executor, Missões, Bolt, Fluxos, Design Studio, Imagem & Vídeo, Voz, 3D, Segurança e Sistema. "Voltar ao chat" no topo.
- **Mascote novo:** lobo cibernético dourado (olhos ciano; vermelhos quando dá erro).
- **Fundo 3D real (three.js):** galáxia com núcleo, anéis e partículas no chat, nas funções e no Dashboard. Pausa fora da tela e respeita "reduzir movimento". Dá para desligar em "Efeitos 3D" na lateral do chat.
- **Dashboard / Monitoramento / Logs refeitos:** chamadas por hora, motivos de falha em português, saúde de cada provedor, disponibilidade e p95.
- **Provedores, Credenciais, Fila, n8n, Sistema, Missões:** cartões em grade, filtros, status claro e barra de sucesso.

## Variáveis opcionais (Secrets do Lovable)
| Nome | Padrão | Para quê |
|---|---|---|
| NEXUS_RATE_LIMIT_PER_MIN | 600 | chamadas por minuto por chave+IP na API |
| NEXUS_NO_CREDIT_RETRY_MIN | 60 | minutos até retestar provedor sem crédito |
| DESIGN_TEXT_BY_AI | (vazio) | `1` volta a pedir texto desenhado pela IA |
| MESH3D_EXTRA_ENGINE | (vazio) | `meshy` ou `tripo` liga o motor extra |
| MESHY_API_KEY / TRIPO_API_KEY | (vazio) | chave do motor extra |
| MESH3D_CALL_BUDGET_MS | 240000 | tempo máximo de cada tentativa 3D |
| TAVILY_API_KEY / BRAVE_SEARCH_API_KEY / JINA_API_KEY | (vazio) | buscas melhores (planos grátis); sem elas usa DuckDuckGo + Wikipedia |

## Ainda não testado ao vivo (sem acesso aos serviços daqui)
- Navegação a partir do servidor publicado (o DuckDuckGo pode limitar acessos de servidores; por isso as chaves grátis opcionais acima).
- Clonagem pelos Spaces do Hugging Face, Meshy/Tripo com chave real e streaming em cada provedor.
