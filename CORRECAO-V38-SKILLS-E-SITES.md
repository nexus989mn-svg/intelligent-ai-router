# Nexus IA V38 — skills por área, estudar site pelo link e conserto da construção

## Puter quando ativo
- Construção e correção usam primeiro o Claude/Codex do Puter quando ele está conectado, ligado e sem "sem crédito";
  se não, seguem só com os modelos gratuitos (nada de modelo pago).

## Conserto urgente
- src/routes/api/public/film/job.ts usava `isWeakModel` sem importar: toda resposta de IA numa construção
  quebrava a rota (ReferenceError) e o "Criar site ou sistema" parava. Import adicionado.
- build-quality.ts: a regex tinha `\\.` (procurava barra invertida), então o Gemini 2.5 Flash era marcado
  como "modelo fraco" por engano. Corrigido. A lista de modelos gratuitos do Codex foi mantida.

## Skills do Matt Pocock (MIT) — já cadastradas na Nexus (tabela nexus_skills), e agora ligadas nas etapas
- Plano de sistema: mp-design-de-codigo (módulos profundos).
- Construção de sistema: mp-tdd (testes pela interface) + mp-design-de-codigo (testabilidade).
- Correção de erro (fixLoop): mp-diagnosticar-bugs (reproduzir, hipóteses, uma mudança por vez).
- Revisão: mp-code-review (Spec × Padrões + lista de "cheiros" de código); sistema também com design-de-código.
- Chat: todas pelas palavras-gatilho (ex.: "não entendi", "me ensina", "questionário", "debug").
- Agentes CODFAX: ligadas às áreas engineering, systems-dev, web-dev, web-cinematic e automation.

## Biblioteca → Estudos: estudar um site no ar
- Campo novo "link de um site no ar". A Nexus abre a página, baixa CSS e JS (e o código original quando o site
  publica source map), detecta as bibliotecas (GSAP, ScrollTrigger, Three.js, Lenis…), estuda a técnica e guarda
  como referência (com a trava contra cópia). Só endereços públicos (bloqueia localhost/rede interna).
- No chat do projeto: colar o link de um site com "estuda/referência/inspira…" também estuda.

Nada funcional foi removido.

Testes: vitest site-study.test.ts (5) e v35.test.ts (4) ok; teste das skills por etapa com os textos reais ok;
tsc ok; vite build ok; node --check do runner ok.
