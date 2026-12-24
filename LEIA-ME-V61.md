# Nexus IA — V61

Suba os arquivos por cima (mesma estrutura de pastas) e publique no Lovable.

## O que entrou
1. **Personagem pela foto (por partes)** — Gerador 3D → aba **Personagem**. A IA só lê a foto
   (cabelo, olhos, roupa; Gemini ou Pollinations da aba Provedores). O personagem é montado com
   peças prontas do VRoid (CC0, uso comercial liberado), recolorido e com 43 movimentos.
   Sem a leitura da foto, dá para escolher peças e cores à mão.
2. **Esqueleto + movimentos** — Visualizador → botão **Esqueleto + movimentos** em qualquer modelo
   humanoide (melhor em pose T). Esqueleto humano padrão encaixado sozinho (sem IA) + 43 movimentos
   de captura real (Quaternius Universal Animation Library, CC0).
3. **Movimento no visualizador** — lista para escolher o movimento; **Salvar personagem** guarda
   o GLB (com todos os movimentos) em Meus modelos.
4. **Textura corrigida** — Visualizador → **Repintar textura**. Cada parte ganha seu espaço na
   textura (nada pinta por cima de nada); parte que nenhuma foto vê pega a cor da foto mais próxima.
5. **Novidades** — novo item no menu: o que cada versão trouxe, onde fica, botão Abrir e
   Copiar comando.
6. **Chat** — num projeto aparecem os botões Copiar pelo link, Gerar app Android e Copiar jogo pelo link.
7. **Motor** — aviso visível quando falta o segredo HF_TOKEN no GitHub (ele é só a reserva; as
   chaves principais do Hugging Face ficam em Provedores).

## Arquivos
- novos: `src/components/nexus/CharacterCreator.tsx`, `src/components/nexus/NovidadesPanel.tsx`,
  `src/lib/nexus/character.functions.ts`, `src/lib/nexus/mesh3d/{autorig,rig-three,character-parts,unwrap}.ts`
  (+ testes), `public/anim/movimentos-ual.glb`, `public/vroid/*.glb` (com licenças)
- alterados: `Mesh3DPanel.tsx`, `NexusChatPanel.tsx`, `functions-nav.ts`, `admin/index.tsx`,
  `multiview-bake.ts`, `tools/nexus-build/build.mjs`

## Conferido
- app: 242/242 testes; motor: 58/58; TypeScript sem erros; `vite build` ok
- no navegador (Chromium): personagem montado, exportado em GLB, reaberto e animado; esqueleto
  automático num modelo; aba Personagem (foto → peças → montar) e Novidades (Abrir)
- não deu para testar aqui: login real no painel e a leitura da foto pela IA (rede bloqueada)

## Limites atuais
- catálogo: 5 corpos/roupas e 5 cabelos, todos femininos; masculinos quando o pacote completo do
  VRoid for adicionado
- cabelo e saia ainda não balançam; boca ainda não mexe
