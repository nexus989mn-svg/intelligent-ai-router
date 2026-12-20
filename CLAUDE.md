# Orientação para Claude e outras IAs

Antes de mudar o projeto, leia [`AGENTS.md`](./AGENTS.md). Ele contém os requisitos atuais do proprietário e as regras de segurança; a seção “Requisitos atuais do proprietário” prevalece sobre notas históricas conflitantes.

## Visão técnica

- Aplicação: React, TypeScript, TanStack Start/Router, Tailwind e Supabase; hospedada no Lovable.
- Chat principal: `src/components/nexus/NexusChatPanel.tsx` e `src/lib/nexus/chat.functions.ts`.
- Roteamento de modelos: `src/lib/nexus/gateway.ts`, adapters em `src/lib/nexus/adapters.ts`, especialidades em `src/lib/nexus/ai/`.
- Agentes: UI em `src/components/nexus/AgentsPanel.tsx`; schema e runtime em `src/lib/nexus/agents/`; persistência e funções em `src/lib/nexus/agents.functions.ts`.
- Biblioteca e feedback: `src/components/nexus/KnowledgePanel.tsx`, `src/lib/nexus/knowledge.functions.ts` e `src/lib/nexus/study.server.ts`.
- Construção de projetos: `src/components/nexus/BuildPanel.tsx`, `src/lib/nexus/build.functions.ts`, `src/lib/nexus/build.server.ts`, `src/lib/nexus/build-chat.server.ts` e `tools/nexus-build/`.
- Navegação administrativa: `src/components/nexus/functions-nav.ts` e `src/routes/_authenticated/admin/index.tsx`.
- Esquema/RLS: migrações em `supabase/migrations/`; não aplicar migrations remotas sem autorização explícita.

## Regras para trabalhar com segurança

1. Leia os callers e o teste mais próximo antes de mudar uma função compartilhada.
2. Preserve os fluxos atuais de chat, API compatível com OpenAI/Anthropic, Puter, builders e conectores.
3. Mantenha isolamento por usuário/cliente em tabelas, storage, logs, cache e prompts. Não use só um filtro visual para separar dados.
4. Nunca coloque chaves de provedor em prompt, navegador, arquivo ZIP ou log. Use nomes de segredo e armazenamento no servidor.
5. Não diga que um agente, build ou AI OS está pronto sem executar os testes correspondentes e confirmar a entrega. Prévia não significa hospedagem permanente.
6. Não faça refatoração geral para corrigir um bug específico. Não instale nem atualize dependências sem necessidade autorizada.
7. Toda etapa mostrada ao usuário deve corresponder a trabalho que realmente começou ou terminou.
8. Não use provedores pagos por padrão; a regra atual do produto é restringir o roteamento a modelos gratuitos salvo decisão explícita do proprietário.

## Comandos úteis

- `npm run build` — build da aplicação.
- `npm run lint` — lint do repositório.
- `npm run test:preview` — testes Vitest de prévia.
- `node --test tools/nexus-build/repair.test.mjs tools/nexus-build/quality.test.mjs` — testes nativos de reparo/qualidade do builder.

Não instale dependências automaticamente quando esses comandos falharem por falta de `node_modules`; informe o bloqueio.

## Contratos de produto em construção

- A aba Agentes é independente e deve seguir um fluxo de criador/gestor como GPT Maker. A Nexus deve hospedar/executar agentes por cliente via requisição/webhook, com estado persistido e dados/conversas separados, e criar/testar/rodar automações nativamente por conectores ou HTTP/API. Não usar n8n. Um agente pode operar sozinho ou ser vinculado opcionalmente a um AI OS; não obrigue a criar AI OS para criar, hospedar ou usar um agente.
- O código atual de agentes cobre rascunho, simulação inicial, aprovação/salvamento e uso no chat da Nexus. Falta provar e implementar canais, API de execução de cada agente, contatos/conversas externas, roteamento humano/IA e consumo por agente antes de afirmar paridade. Referência pública das operações GPTMaker: https://apps.make.com/gpt-maker.
- O criador de AI OS deve aceitar múltiplos clientes e projetos isolados, montar automações e permitir três modos: modelo sozinho, agente existente ou agente novo com contexto específico do AI OS. O fluxo de agentes continua independente.
- O usuário escolhe um modelo disponível no gateway para direcionar a arquitetura e os testes.
- Cada entrega deve escolher hospedagem persistente pela Nexus ou pacote local para download; não rotule um preview de build como hospedagem.
- Playbooks da biblioteca devem guardar passos e evidência de testes, além de documentos e respostas.
- A integração de canais e agentes deve ser opcional por cliente; n8n é um conector possível, não pré-requisito.

