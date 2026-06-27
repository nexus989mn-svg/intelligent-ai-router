## Upgrade NEXUS — 100% aditivo

Nada existente será alterado. Tudo abaixo é novo código em arquivos novos, exposto apenas internamente.

### Princípios
- Zero alteração em: `src/lib/nexus/{gateway,adapters,validator,public.functions,admin.functions,audit}.ts`, `ExecutorPanel.tsx`, rotas atuais (`/api/v1/...`, `/auth`, `/index`, `_authenticated/*`), schema das tabelas atuais (`providers`, `models`, `logs`, `user_roles`, etc.), webhooks, integração n8n, identidade visual.
- Novos módulos são serviços puros em `src/lib/nexus/engines/` e novas tabelas com prefixo `nexus_*` para não colidir.
- Nenhum novo endpoint público obrigatório. Um endpoint interno opcional `/api/v1/missions` (novo, não substitui nada) fica disponível para o n8n quando quiser usar — opt-in.

### Novos arquivos (somente criação)

```text
src/lib/nexus/engines/
  mission-engine.ts        // interpreta objetivo → plano de etapas
  decision-engine.ts       // escolhe ferramenta/navegador via histórico
  recovery-engine.ts       // retry/fallback entre ferramentas
  browser-manager.ts       // registry Chrome/Chromium/Firefox + preferências
  session-manager.ts       // ciclo de vida de sessões/perfis persistentes
  tool-engine.ts           // registry de ferramentas (Canva, Figma, Photopea...)
  reference-engine.ts      // busca refs (Pinterest/Behance/Dribbble/Google)
  knowledge-engine.ts      // leitura/escrita na Memória Central existente
  learning-engine.ts       // registra desempenho e alimenta Decision
  quality-checker.ts       // valida saída antes de finalizar
  plugin-manager.ts        // carrega ferramentas como plugins
  cache-manager.ts         // cache em memória + tabela nexus_cache
  download-manager.ts      // fila de downloads (metadados)
  upload-manager.ts        // fila de uploads (metadados)
  vision3.ts               // classificador de estado de página + confiança
  state-machine.ts         // FSM genérica das missões
  export-manager.ts        // empacota resultados (json/zip metadata)
  types.ts                 // tipos compartilhados
  index.ts                 // barrel
```

Opcional (apenas se aprovado depois): `src/routes/api/v1/missions.ts` (novo endpoint, não toca nos existentes).

### Novas tabelas (migration aditiva)
Prefixo `nexus_` para isolamento total. Todas com RLS + GRANTs corretos (admin lê/escreve via service_role; `authenticated` apenas leitura quando fizer sentido).

- `nexus_missions` — id, objetivo, status, plano (jsonb), resultado (jsonb), criado_por, timestamps.
- `nexus_mission_steps` — mission_id, ordem, tipo, ferramenta, status, input, output, erro.
- `nexus_tools` — nome, categoria, navegador_pref, ativo, config (jsonb), plugin_id.
- `nexus_browsers` — nome, engine, user_agent, ativo.
- `nexus_sessions` — tool, perfil, cookies (jsonb), expira_em, status.
- `nexus_references` — mission_id, fonte, url, metadata.
- `nexus_learning` — tool, missao_tipo, sucesso, duracao_ms, qualidade, criado_em.
- `nexus_plugins` — nome, versao, manifest (jsonb), ativo.
- `nexus_cache` — chave, valor (jsonb), expira_em.
- `nexus_downloads` / `nexus_uploads` — fila + status + url.
- `nexus_vision_observations` — mission_id, classe, confianca, screenshot_url.

Tabelas existentes (`providers`, `models`, `logs`, `user_roles`, etc.) **não** são alteradas.

### UI
Sem mudanças. Nenhum componente é renomeado, movido ou removido. Mesma identidade (preto + Amarelo Nexus #FFD700), mesmos ícones, mesmo Executor visível.

### Verificação
- Build limpo.
- Rotas atuais e endpoint público existente continuam respondendo igual.
- Executor abre na mesma URL do noVNC, sem mudanças visuais.

### O que NÃO vou fazer
- Não toco em `gateway.ts`, `validator.ts`, adapters, `ExecutorPanel.tsx`, schema antigo, webhooks, fluxos do n8n.
- Não removo nem renomeio nada.
- Não adiciono UI nova obrigatória (módulos ficam disponíveis para uso futuro).
