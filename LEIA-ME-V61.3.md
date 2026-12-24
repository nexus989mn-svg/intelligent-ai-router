# Nexus IA — V61.3

Correções depois do teste com a foto do Asta (saiu uma "folha"):
- **Barreira contra modelo achatado**: 3D sem volume não é aceito; gera de novo com outra semente (até 3 vezes) e avisa se não der.
- **Filtro da IA de imagem**: quando o Kontext recusa a foto ("content filter"), para na hora (não espera nas outras chaves),
  tenta um pedido neutro e depois a imagem do Gemini (com a chave da aba Provedores). Personagem continua em pose T.
- **Aviso claro** nas notas do preparo dizendo qual etapa recusou e por quê.
- Novidades: entrada V61.3.

Arquivos: `src/lib/nexus/mesh3d/prepare.server.ts`, `src/lib/nexus/mesh3d.functions.ts`, `src/components/nexus/Mesh3DPanel.tsx`,
`src/components/nexus/NovidadesPanel.tsx`, `src/lib/nexus/mesh3d/prepare-prompt.test.ts`.
Conferido: app 247/247, TypeScript sem erros, vite build ok. Não testado aqui: Kontext, Gemini imagem e filas 3D (rede bloqueada).
