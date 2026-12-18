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

## v3 — Modelos e especialidades, OmniRoute e Security Lab (só gratuitos)

**Antes de tudo:** rode no editor SQL do Lovable o arquivo
`supabase/migrations/20261216210000_nexus_ai_center_security_lab.sql` (só cria tabelas novas e cadastra
o OmniRoute desligado; pode rodar mais de uma vez).

- **Funções → Modelos e especialidades**
  - *Especialidades*: escolha o modelo gratuito de cada tarefa (Conversa, Programação, Raciocínio,
    Visão, Pesquisa, Segurança, Imagem, Vídeo, Narração, Transcrição, Clonagem de voz), com até 2
    alternativas. Sem escolha, tudo segue a fila normal.
  - *Modelos*: busca a lista de modelos de cada provedor ligado, mostra capacidades (✓ testado,
    dourado = informado pelo provedor, ? = estimado) e tem testes reais (chat, código, ferramentas, visão).
    Modelos pagos ficam escondidos e não podem ser escolhidos.
  - *OmniRoute*: passo a passo e botões de acordar/testar e buscar modelos.
  - *Consumo*: chamadas, falhas por motivo e estado de cada provedor.
- **OmniRoute** (gateway self-hosted): secrets `NEXUS_AI_BASE_URL` (endereço público, não localhost),
  `NEXUS_AI_API_KEY` e, opcional, `NEXUS_AI_DEFAULT_MODEL` (um modelo free, ex.: `auto/coding:free`).
  É só mais um provedor da fila: desligado/dormindo, a Nexus usa o próximo. Ao abrir o chat a Nexus
  manda um sinal para acordá-lo. Nunca usa "auto" puro (pode cair em pago).
- **Funções → Security Lab** (só projetos seus):
  - *Auditar projeto*: ZIP ou link do GitHub (privado precisa de `GITHUB_TOKEN`). O ZIP é aberto no
    aparelho; procura chaves expostas, configurações perigosas e tabelas sem RLS; checa dependências na
    base pública OSV; a IA gratuita revisa até 8 arquivos sensíveis. Relatório com gravidade, correção e
    comparação com a auditoria anterior.
  - *Pentest (Strix)*: precisa de Docker numa máquina sua. Rode `tools/strix-runner/runner.mjs`
    (veja `tools/strix-runner/LEIA-ME.md`) com o secret `NEXUS_RUNNER_TOKEN`.
- **Executor / Smart Routing** passam a respeitar a especialidade *Programação*.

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

## v3.1 (16/dez)

- **OmniRoute em mídia**: em "Modelos e especialidades", Imagem e Narração podem usar modelos do OmniRoute (`/images/generations`, `/audio/speech`). Transcrição (agentes de voz) pode usar OmniRoute ou Groq. Vídeo continua na fila de mídia (o OmniRoute não gera vídeo).
- **Modelo por agente**: Agentes → editar → "Modelo deste agente". Vazio = automático.
- **Skills ligadas a modelo e ferramentas**: Skills → "Modelo e ferramentas" em cada card (especialidade, modelo preferido, ferramentas, requisitos, limitações). Tabela nova `nexus_skill_bindings` (migração `20261216230000_nexus_skill_bindings.sql`, rodar no SQL do Lovable).
- **Motor de desenvolvimento** (Automação): ZIP ou GitHub → Arquitetura, Revisão, Corrigir bug (diff + ZIP das correções + pull request se veio do GitHub e houver `GITHUB_TOKEN`), Testes, Documentação, Dependências (npm + OSV). Nenhum código do projeto é executado.
- Regra mantida: só modelos liberados (gratuitos) podem ser escolhidos — o servidor recusa os outros. Os textos da interface não falam em "grátis".
- **Painel do OmniRoute** (Gateway IA): botão que abre a interface do OmniRoute numa aba nova (endereço de `NEXUS_AI_BASE_URL` sem o `/v1`) e o acorda. A chave nunca vai para a tela.
- **OmniRoute acorda sozinho**: ao abrir a Nexus (chat ou painel) e a cada 5 min com a aba aberta; e, no servidor, a cada pedido que chega (no máximo a cada 4 min). Não precisa apertar nada.
- **Memória do OmniRoute** (V7): `tools/omniroute-render/` sobe o OmniRoute no Render grátis; os dados dele ficam salvos na Nexus (`/api/public/omniroute/backup`, Secret `OMNIROUTE_BACKUP_TOKEN`, bucket privado `omniroute-backup` criado sozinho). Ver `tools/omniroute-render/LEIA-ME.md`.
- V9: memória liga sozinha quando a Nexus passa a responder (sem reiniciar); Dockerfile do Render com ajustes de memória (Render não permite swap).

## V10 (17/dez)
- **Painel de recursos** (Modelos e especialidades → Painel): por área (Texto chinês, Áudio, Imagem, Vídeo, 3D) mostra o que funciona, o que travou, o motivo e o que fazer, a partir dos logs dos últimos 7 dias.
- **3D:** a fila aprende os limites do ZeroGPU grátis (últimas 24 h) e pula motor/conta que não cabe, sem gastar cota. Textura tenta Hunyuan 2.1 → 2.0 → TRELLIS.2. Sem GPU disponível, entra a **Textura pela foto** (projeção feita no aparelho; salva como modelo novo, o original fica).
- **Mídia:** removidos Pollinations "turbo" (não existe mais) e Gemini 2.0 Image (saiu do ar).
- **Security Lab:** especialidade Segurança com GLM grátis do OpenRouter (z-ai/glm-5.3:free, reserva ~z-ai/glm-latest:free).

## V15 — Filmes em código (Lemo-Opuscar)

Função **Criação → Filmes em código**: estilo + tema + duração → MP4 sem áudio. A IA da Nexus escreve o filme e uma máquina do GitHub Actions desenha quadro a quadro (`.github/workflows/nexus-film.yml` + `tools/nexus-film/agent.mjs`). Os pedidos ficam em `mq_jobs` com `kind = 'film'` (sem SQL novo).

Configuração (uma vez):
1. GitHub → Settings → Developer settings → Fine-grained tokens → novo token só para `intelligent-ai-router`, permissão **Actions: Read and write**. Cole na Nexus (Lovable → Secrets) como `GITHUB_FILM_TOKEN`.
No GitHub não precisa configurar segredo: a cada filme a Nexus manda um token que só vale para aquele pedido.
Opcionais na Nexus: `GITHUB_FILM_REPO` (padrão nexus989mn-svg/intelligent-ai-router) e `GITHUB_FILM_REF` (padrão main, depois master).

Cada filme leva uns 10 a 20 minutos e gasta bastante token da IA. Os guias de estilo do Lemo-Opuscar são CC BY-NC 4.0.

## V14 — Skills, Puter e provedores sem conta
- Aba Skills: botão "Instalar skills" (19 skills da Nexus, incluindo Ponytail) e checagem de segurança ao salvar.
- Chat → "+" → Claude no Puter: pedidos com skill vão primeiro para o Claude no Puter.
- Provedores com `secret_name = 'KEYLESS'` funcionam sem chave (Kilo, LLM7, OVH).

## V16 — A Nexus estuda
- **Biblioteca** (Inteligência → Biblioteca): suba arquivos, PDFs, Word ou ZIP de projetos; "Estudar skills e conversas" coloca tudo que já existe. Busca por significado com o modelo de embeddings grátis da Cloudflare (bge-m3).
- **Aprende com tudo**: toda resposta do chat vira exemplo; seguir a conversa +1, 👍 +2, refazer −1, 👎 −3. Pedidos parecidos recebem os exemplos aprovados. Nada com chave, senha ou cartão é guardado.
- **Placar de modelos**: o modelo que mais acerta em cada tipo de tarefa (30 dias, mínimo 3 respostas) vai primeiro.
- **Modo Turbo** (chat → "+"): planeja, faz em passos, outra IA confere, junta tudo; pedido curto = melhor de 3. Máximo 8 chamadas.
- **Ponytail** entra sozinha em todo pedido de código.
- SQL: `supabase/migrations/20261218030000_nexus_v16_estudo.sql` (colar no Lovable).
- **Voz em português (OmniVoice pt-BR)**: em Voz → Clonar, o botão "Gerar em português" roda o modelo `edwixx/omnivoice-brpt-v15` (Apache-2.0) numa máquina do GitHub (`.github/workflows/nexus-voice.yml` + `tools/nexus-voice/clone.py`). Usa o mesmo `GITHUB_FILM_TOKEN` dos filmes. A primeira vez demora mais (baixa o modelo; depois fica em cache).

## V18/V19 — Voz mais fiel e entrega direta no app
- Toda voz nova passa por uma conferência automática (máquina do GitHub): se a amostra tem música, ruído ou som de fundo (quase sem pausas), a voz é separada (Demucs), o volume é ajustado e a amostra limpa vira a da voz. Vale para todos os motores. Botão "Conferir e limpar todas as vozes" para as que já existem.
- OmniVoice com dois motores: Original (timbre mais fiel) e pt-BR (pronúncia). Escolhe sozinho o melhor trecho de 10 s de fala.
- API assíncrona: `POST /api/public/v1/audio/speech` com `voice_id`, `input` e `callback_url` (ex.: `{{$execution.resumeUrl}}` de um nó Wait do n8n). Responde 202 `{ id }` na hora; quando fica pronto, faz POST no callback com `{ id, status: "succeeded", audio_url, mime, voice_id, text }` (ou `status: "failed"`). Sem `callback_url`, continua igual (resposta na hora).

## V20 — Security Lab para contrato
- Achados iguais viram **um item só** com a lista de todos os locais (ex.: "5 tabela(s) sem RLS").
- RLS ligado em laço (`DO $$ … enable row level security`) é entendido; gravidade depende de o navegador falar direto com o banco.
- **Mapa de rotas** (Next, TanStack, Supabase functions, Express/Hono/Fastify, FastAPI/Flask, Django, Laravel, Go, Spring, Rails): login, validação, limite de tentativas, webhooks assinados, uploads, admin.
- **Barreiras de defesa**: 13 itens (cabeçalhos, rate limit, robôs, validação, senhas, cookies, webhooks, RLS, auditoria, segredos, lockfile, MFA, CSRF).
- Novas regras: hash fraco de senha, segredo de JWT fixo, segredo em NEXT_PUBLIC_/VITE_, stack de erro devolvida, open redirect, SSRF.
- IA atacante + **segunda IA confere**; o que ela derruba sai. Evidência precisa existir no arquivo.
- **Varredura profunda** (workflow `nexus-security.yml`, usa o mesmo GITHUB_FILM_TOKEN): gitleaks, semgrep, osv-scanner, trivy, Postgres de teste com as migrações (RLS real), teste do site publicado sem gravar nada, e Strix opcional usando a Nexus como IA. O ZIP é apagado no fim.
- **Baixar PDF**: capa com cliente e SHA-256 do ZIP, nota, problemas agrupados com locais e correção, superfície de ataque, barreiras, metodologia, limites e assinaturas.

## V21 — Criar projeto
- Nova área **Automação → Criar projeto**: landing page ou sistema com login e painel.
- Fluxo: pedido (+ logo e fotos) → plano → você aprova ou pede ajuste → máquina do GitHub (`nexus-build.yml`) constrói por etapas, instala, compila e testa (corrige até 6 vezes) → auditoria com o scanner do Security Lab (corrige o que for crítico/alto) → prints no computador e no celular → ZIP.
- Modelos base testados em `tools/nexus-build/templates` (cabeçalhos de segurança, RLS, login Supabase).
- **Aprendizado:** "Ficou bom" transforma o projeto em modelo; pedidos parecidos partem dele, sem o Claude. Cada erro corrigido vira lição para os próximos do mesmo tipo.
- O Claude (Puter) só entra no primeiro projeto de cada tipo ou quando as correções travam.
- "Pedir ajuste" refaz em cima do projeto entregue. A auditoria do projeto aparece no Security Lab com PDF.

## V22 — APIs em todo lugar, referências e Time do Puter
- **Aba API** (Gateway IA → API): todas as APIs num lugar, exemplos curl/JavaScript/n8n, "Testar agora", `GET /api/public/v1/openapi`. O token de sempre (`NEXUS_GATEWAY_TOKEN`) vale para todas.
- **APIs novas:** `/v1/security/audits` (+ `/{id}` e `?format=pdf`), `/v1/projects/plan|build|{id}|{id}/approve|{id}/adjust`, `/v1/dev/explain|review|fix|tests|docs|deps`, `/v1/3d/generations`, `/v1/films/generations`, `/v1/audio/transcriptions`, `/v1/embeddings`, `/v1/knowledge/search|documents`, `/v1/jobs/{id}`. Demoradas respondem 202 com id; `callback_url` recebe o resultado assinado (`X-Nexus-Signature`).
- **Chaves por sistema (opcional):** SQL em `supabase-v22-api-keys.sql`.
- **Criar projeto:** referências de código (a Nexus estuda a técnica, não copia), projetos aprovados viram estudo (não são mais ponto de partida), trava contra cópia, skills (grill-me no plano; premium, cinematográfica e Ponytail na construção), revisão de qualidade por outra IA.
- **Time do Puter** (Inteligência → Time do Puter): conectar a conta (login com e-mail), Claude no visual, Codex na lógica, Gemini na revisão e visão, reservas; troca de modelos, teste, cota do mês em %. O Puter só é usado quando chamado pelo nome (nunca na fila comum).
- **Puter na mídia:** imagem, vídeo e narração pelo Puter entram na fila de mídia; no 3D, o Gemini do Puter analisa e revisa quando não há chave do Google.
- **Referências de imagem, vídeo e 3D:** estudo de estilo aplicado nas gerações e aviso quando o resultado fica parecido demais com uma referência.

## V23 — Prévia ao vivo e Puter pela conta
- **Prévia:** cada projeto do "Criar projeto" é publicado dentro da Nexus (`/api/public/preview/<id>/<chave>/`), isolado (CSP sandbox) e mostrado na tela, no computador ou no celular. Também abre em nova aba.
- **Puter pela conta (login com e-mail):** o endpoint OpenAI do Puter recusa login de site ("only available to user sessions"); a Nexus passou a usar o mesmo caminho do puter.js (`drivers/call`) para conversa, modelos, visão, imagem, vídeo e narração.
- "Aprovar e construir" que falhar antes de chegar no GitHub agora aparece na lista com o motivo.

## V24 — Criar pelo chat
- **Chat → + → "Criar site ou sistema"** (ou só pedir "cria uma landing pra…"). A Nexus responde com o plano e os botões **Aprovar e construir** / **Ajustar**; perguntas em aberto vêm no texto.
- **Anexos:** cada foto tem o selo "referência" (guia o estilo e as mídias geradas) ou "usar no site" (toque para trocar). Link do GitHub vira referência de código; link do YouTube é incorporado no site (só incorporar, nunca baixar).
- **Criação ao vivo na conversa:** etapas, arquivos (com o código), testes, correções e a **prévia atualizando a cada etapa** (computador/celular). No fim: ZIP, segurança, "Ficou bom". Ajustes: é só continuar a conversa.
- **Ferramentas da Nexus no projeto:** até 6 mídias por projeto (imagem, até 2 vídeos, narração) geradas pela fila de mídia, guiadas pelas fotos de referência.
- **Estudos** (código, imagem, vídeo, 3D, lições) foram para **Inteligência → Biblioteca**. A aba "Criar projeto" saiu do menu.

## V25 — Correções
- Workflows do GitHub (projeto e segurança) avisam a Nexus quando falham no preparo, com o número da execução.
- Chat: aviso quando a máquina do GitHub não começa em 6 minutos.
- Time do Puter: "Conectar/Reconectar" sempre abre o login de novo (não reaproveita a conta temporária que o Puter cria sozinho) e avisa quando a conta conectada é temporária. Valores pequenos da cota com mais casas.

## V26 — Puter sem cota
- A Nexus lê a cota do Puter (a cada 30 min) e, sem saldo, tira o Puter do time sozinha (chat, criar projeto, mídia) até renovar.
- O aviso de "conta temporária" pelo nome saiu (contas do Google também têm nome automático); agora o aviso é pela cota.

## V27 — Máquina do GitHub
- Corrigido o preparo do "Criar projeto" e da varredura de segurança: as ferramentas da máquina (playwright-core, tsx) têm `tools/nexus-build/package.json` próprio. Antes o npm subia até o package.json da Nexus e falhava.
- Botão "Tentar de novo" na conversa quando a construção falha.

## V28 — Prévia que não fica em branco
- A prévia é publicada autossuficiente (JS e CSS dentro do index.html), com armazenamento em memória (o site roda isolado, sem localStorage) e um aviso vermelho na tela se o site der erro, em vez de ficar branco.
- Se a auditoria do projeto não rodar, a conversa mostra o motivo.
