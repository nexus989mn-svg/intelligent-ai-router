# Nexus IA — V61.2 · Cópia fiel da foto

- **Gerador 3D → aba Personagem → "Enviar foto e copiar"** (e o fluxo normal de Criar também):
  1. a IA de visão identifica o que é (personagem/pessoa, criatura, objeto), o estilo da foto e até 8 itens que não podem faltar;
  2. personagem vira corpo inteiro em **pose T**, mesmo rosto, cabelo, roupa, cores e marcas, mesmo estilo, sem aura nem cenário
     (monstro: corpo inteiro em pose neutra; objeto: foto de estúdio como antes);
  3. a conferência da imagem cobra cada item; o 3D é gerado; o conferente final compara com a foto, cobra cada item e refaz se ficar diferente;
  4. personagem sai pronto para "Esqueleto + movimentos".
- O catálogo VRoid virou opção ("Montar por peças"), não decide mais a aparência.
- Novidades: entrada V61.2.

Arquivos: `src/lib/nexus/mesh3d/prepare.server.ts`, `src/lib/nexus/mesh3d.functions.ts`, `src/components/nexus/Mesh3DPanel.tsx`,
`src/components/nexus/CharacterCreator.tsx`, `src/components/nexus/NovidadesPanel.tsx`, teste `src/lib/nexus/mesh3d/prepare-prompt.test.ts`.

Conferido: app 245/245, motor 58/58, TypeScript sem erros, vite build ok; no navegador: aba Personagem (Cópia fiel recebe a foto) e Novidades.
Não testado aqui (rede bloqueada): IA de visão, IA de imagem e filas 3D do Hugging Face — o primeiro teste real é a sua foto.
