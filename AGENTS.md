<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Requisitos atuais do proprietário (dez/2026)

Esta seção registra o escopo vigente e tem prioridade sobre descrições históricas abaixo quando houver conflito. O produto continua sendo um gateway Nexus, mas agora também deve permitir ao administrador criar, testar e entregar agentes e sistemas AI OS para clientes.

- **Meta de acesso da Nexus:** 1 administrador proprietário e até 5 usuários convidados. O administrador controla o acesso a cada recurso. Cada conta, conversas, agentes, projetos, arquivos e credenciais precisam permanecer isolados. Não trate o desenho de convites administrativos existente como implementação completa desse modelo.
- **Agentes (área independente, integração opcional com AI OS):** reproduzir o fluxo funcional de um construtor como GPT Maker: configurar agente, modelo, treinamento/conhecimento, intenções/ferramentas, testar, conectar conta/canal, ativar/desativar, acompanhar conversas e consumo e passar para atendimento humano quando existir integração. Criar e executar automações nativamente na Nexus por gatilhos, condições, ações, conectores e chamadas HTTP/API configuráveis; testar antes de ativar e registrar cada execução. Não instalar nem depender de n8n. A hospedagem de agentes de clientes pela própria Nexus é requisito: endpoints/webhooks da Nexus executam cada agente sob demanda, com estado persistido e isolamento por cliente, dentro dos limites do backend existente. WhatsApp e outros canais são integrações deste produto. Agentes podem ser vendidos/hospedados/utilizados por conta própria e vinculados opcionalmente a um AI OS; não exija AI OS para criar ou usar um agente.
- **Paridade de agentes que ainda precisa ser fechada:** GPTMaker publica operações para criar/listar/configurar agentes, treinamento, intenções, canais, conversas/mensagens, alternância humano/IA e uso/créditos. A Nexus atual tem draft/teste/salvar e chat interno; esses itens externos não estão concluídos só por haver `AgentsPanel`.
- **AI OS para clientes:** a Nexus deve poder criar vários AI OS, separados por cliente. Cada projeto pode incluir regras de negócio, mapa de processo, dados e conectores configurados, modelo escolhido, testes e automações. Para executar a IA do AI OS, oferecer três escolhas: usar só o modelo selecionado; vincular um agente existente; ou criar um agente novo alinhado às regras/dados/processos daquele projeto. A aba Agentes continua autônoma. A entrega pretendida tem dois modos: serviço hospedado pela Nexus ou pacote baixável para instalação no computador do cliente. Uma prévia temporária de build não é hospedagem persistente.
- **Biblioteca:** evoluir de busca de documentos e exemplos para conhecimento verificável de execução: intenção, passos, ferramentas/modelo, resultado, verificações e correção. Só promover lições de execução depois de verificação ou aprovação. Nunca armazenar segredos, dados financeiros identificáveis ou conteúdo de um cliente em contexto de outro.
- **Aprendizado por modelos fortes:** usar as respostas e correções de modelos fortes para formar playbooks e testes reaproveitáveis; não alegar que a Nexus treinou ou clonou um modelo quando apenas recuperou exemplos via RAG. A arquitetura deve permitir um modelo próprio pelo gateway compatível sem amarrar o produto a um provedor.
- **Execução e interface:** a Nexus deve mostrar etapas reais durante conversa, pesquisa, criação, verificação e reparo; não inventar progresso. Trabalhos devem terminar com resultado validado ou falha explícita. As telas precisam ser responsivas em celular, tablet e desktop.
- **Preservação:** fazer correções pequenas no fluxo que contém o defeito; consultar callers, RLS, APIs públicas e testes antes de alterar contratos. Não retirar recursos funcionais nem introduzir dependências para evitar poucas linhas de código.
- **Banco e deploy:** qualquer nova tabela precisa de migração, RLS e tipos sincronizados. Não executar migration contra o banco remoto sem pedido explícito. Guardar credenciais em secret store; nunca em `meta`, prompt, arquivo exportado ou log. Pacotes baixáveis devem incluir `.env.example`, documentação e instruções de teste, nunca chaves reais.
- **Hospedagem sem custo externo:** não exigir VPS, n8n Cloud ou outro hosting pago. Priorizar backend e armazenamento já ligados à Lovable; projetar execução por requisição/webhook e estado em banco, não daemon contínuo. Não prometer disponibilidade além dos limites observados do serviço.
- **Verificação:** executar o teste mais específico disponível, checar build e analisar o diff. Se ferramentas ou credenciais não estiverem disponíveis, dizer exatamente o que ficou sem verificar; não declarar o recurso concluído com base apenas em compilação.

### Alvos de documentação para outras IAs

- `AGENTS.md` é a fonte de contexto do repositório para agentes de código.
- `CLAUDE.md` resume a mesma arquitetura e manda preservar a fonte acima; mantenha os dois coerentes quando mudar contratos, segurança ou deploy.

Designer creation cascades through unpaid providers from the Providers tab and then local vector composition, never paid Lovable AI; the SVG layer typesets literal client copy and shrinks to fit, because a job must not depend on a paid or exhausted engine.

Catalog and menu composition uses instruction-first editorial grids with contiguous item pagination and an isolated supporting image panel; never route listings through poster overlays, because readable catalogs require a real page hierarchy rather than background photography.
Explicit price-table requests use deterministic art-directed table compositions (reference-derived variants, embedded open fonts, niche icons) before image generation, with contiguous rows and literal amount columns; tables must not become posters, loose service lists or bare spreadsheets.
Designer delivery status is determined by saved assets, never by mandatory human quality approval; inspection notes stay diagnostic and explicit direction interception is preserved, because n8n must receive generated artwork in the calling response. Catalog/menu composition rejects missing listing data rather than producing blank pages or inventing services.

n8n calls to Executor and Designer wait and return the final result in the same HTTP response by default (async/callback optional), because n8n reads the result from the calling node.

Executor matches the requested service to the site's real option names with a deterministic discovery pass, because scheduling must not depend on AI tokens.

Every Executor, Designer and media attempt is written to request_logs with its queue and caller, because the Logs tab must show which queue served each call.

Designer analysis responses must stay compact and bounded so free-tier Nexus providers can return complete JSON without truncation.

Designer reference research runs through the shared external Nexus Chromium Runner; only verified screenshot pixels may guide multimodal analysis and generation, because search-page text is not visual evidence.

Executor: interactive browser tasks use the shared external Nexus Chromium Runner batch API; never launch or bundle a local Chromium binary.

Executor and Designer reuse the same external Nexus Chromium Runner; browser work stays within one atomic batch and only verified evidence is persisted.

Designer image pages: the Nexus main gateway directs the art, the media queue's unpaid Pollinations gpt-image-2 (Providers-tab key) creates the full artwork from verified reference screenshots sent as images, a vision reviewer (Gemini, then Pollinations vision) inspects it and the brain turns defects into edit instructions on the previous version (bounded attempts); the deterministic composer is the fallback; paid models are never used, because the user forbids paid models.

Executor dates are parsed once by src/lib/executor/date.ts (pt-BR, local timezone) before insert and calendar selection, because the database date column would otherwise read DD/MM as MM/DD.
- Executor and Designer answer in the caller's language (pt-BR/en/es) via src/lib/nexus/language.ts — explicit language field wins, else detected from the request text; the trilingual panel must not get mismatched replies.
- Executor service matching maps customer phrasing (synonyms in pt/en/es, generic asks prefer the base variant over combos) to the site's real option names, because callers rarely type the exact label.
- Designer and Executor both auto-register an unknown company identifier on first call, because many companies call through n8n without pre-registration.

- Server-side WebAssembly (resvg SVG to PNG) is imported as `pkg/x.wasm?module` and kept external in the Vite SSR build (vite.config.ts) so Nitro's unwasm bundles it, because Workers cannot compile wasm from fetched bytes.

OpenAI function-tool requests retain the original tools, tool_choice and ordered message objects through both Nexus queues; structured tool responses bypass code-continuation validation, and capability rejection never disables text providers. Gemini tool turns use its OpenAI compatibility surface so function-call signatures survive round trips.

## Nexus v2 (dez/2026)
- Security: every admin server function goes through `requireAdmin` (src/lib/nexus/security.server.ts) — admin role + 2FA (aal2) once the admin enrolled TOTP, and POST calls are written to admin_audit_log; signup is closed by the `nexus_block_uninvited_signup` trigger (invites live in nexus_allowed_emails), because the panel is single-owner.
- Public API routes call `rateLimit` before auth; limit is NEXUS_RATE_LIMIT_PER_MIN (default 600/min per key+IP).
- `stream: true` without tools uses real upstream SSE (`runGatewayStream`); failover only happens before the first byte. Tool calling keeps the validated buffered path.
- `/api/public/v1/messages` is the Claude-format (Anthropic Messages) endpoint over the same queue; `claude-*` model names mean nexus-auto.
- Skills (table nexus_skills) only ADD instructions. In the API they apply only when the caller sends `nexus_skills: "auto"` or header `x-nexus-skills: auto`, so existing apps are unchanged.
- Designer: the free image model generates a text-free image from a short English prompt (src/lib/nexus/design/skills.ts playbooks + prompt-writer); all client text is typeset by the composer. AI-drawn text is off unless DESIGN_TEXT_BY_AI=1.
- Voice clone: panel samples are converted to clean mono WAV in the browser; panel clones never silently fall back to a generic voice (strictClone); free Hugging Face Spaces (Chatterbox Multilingual, F5-TTS) are tried when the clone queue fails.
- Providers marked no_credit are retried after NEXUS_NO_CREDIT_RETRY_MIN (default 60) instead of being excluded forever.
- 3D: each generate call has a time budget (MESH3D_CALL_BUDGET_MS) and returns `retryable`; the panel queues automatic retries. Meshy/Tripo are optional fallbacks, off unless MESH3D_EXTRA_ENGINE + key are set.
- Web browsing (src/lib/nexus/web): free search chain Tavily/Brave/Jina (only if their free keys exist) → DuckDuckGo HTML → Wikipedia; pages read directly, then via r.jina.ai for JS sites. `isPublicUrl` must guard every fetched URL. Chat browses automatically when `needsWeb` matches or the "Pesquisar" tool is used, and answers cite [n] sources.
- Agents (table nexus_agents, src/lib/nexus/agents): Nexus drafts niche agents (research → JSON spec → skills linked/searched/written → 3 simulated tests → rule fixes). Drafts are only saved when the admin taps "Salvar agente"; skills found or written for an agent stay disabled unless approved. Agents are used only inside the Nexus chat — they are not exposed in the public API.

### UI v2.1
- `/nexus` = chat full-screen (`NexusChatPanel`), app principal. Admin redireciona para lá após login.
- `/admin#<id>` = páginas de funções; lista única em `src/components/nexus/functions-nav.ts`.
- Kit visual: `src/components/nexus/ui-kit.tsx` (StatTile, Panel, Tilt, Meter, Ring, StatusDot). Fundo: `NexusBackdrop` + `NexusCore3D` (three.js lazy; toggle `localStorage["nexus:fx"]`).
- Mascote: `NexoMascot` (lobo cibernético, estados idle/thinking/working/error).
- Visão geral: `adminOverview` (admin.functions.ts) + agregação pura `lib/nexus/overview.ts` (testada).

### v3 — IA e Security Lab (somente modelos gratuitos)
- `src/lib/nexus/ai/`: `specialties.ts` (lista + classificação do chat), `capabilities.ts` (catálogo,
  `isFreeModel` — regra de só-grátis), `omniroute.ts`, `routes.server.ts` (ordem por especialidade, aditiva),
  `discovery.server.ts` (/models + testes reais + despertador), `usage.ts`.
- `runGateway(admin, req, { specialty })` / `runGatewayStream(..., { specialty })`: sem rota = comportamento antigo.
- Mídia: `routeMedia` usa a especialidade do tipo (image/video/tts/voice_clone) como `forceKey`.
- Security Lab: `src/lib/nexus/security-lab/` (scanner puro, IA, regras do Strix), `security-lab.functions.ts`,
  rota do runner `src/routes/api/public/security/runner.ts`, runner em `tools/strix-runner/`.
- SQL: `supabase/migrations/20261216210000_nexus_ai_center_security_lab.sql`.
- NUNCA adicionar provedor/modelo pago ao gateway: o dono quer só gratuitos.

## v3.1
- Textos visíveis na interface NÃO mencionam "grátis/gratuito/IA gratuita" (pedido do dono). A regra só-gratuitos continua no código (`isFreeModel`, `assertFreeTextModel`).
- Modelo fixo por agente (`AgentSpec.model`) e por skill (`nexus_skill_bindings`) entram como `targets` no `runGateway`, antes das especialidades; sem eles nada muda.
- Motor de desenvolvimento: `src/lib/nexus/dev-engine*`, painel `DevEnginePanel.tsx`. Não executa código do usuário.

