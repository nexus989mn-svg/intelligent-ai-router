# Nexus IA — V61.5

Correções depois do teste com a foto do Asta (saiu uma "folha"):
- **Barreira contra modelo achatado**: 3D sem volume não é aceito; gera de novo sozinha (até 5 vezes) e sempre entrega um modelo — o mais encorpado das tentativas.
- **Filtro da IA de imagem**: quando o Kontext recusa a foto ("content filter"), pula essa rota na hora e segue para a próxima:
  tenta um pedido neutro e depois a imagem do Gemini (com a chave da aba Provedores). Personagem continua em pose T.
- **Aviso claro** nas notas do preparo dizendo qual etapa recusou e por quê.
- Novidades: entrada V61.5.

Arquivos: `src/lib/nexus/mesh3d/prepare.server.ts`, `src/lib/nexus/mesh3d.functions.ts`, `src/components/nexus/Mesh3DPanel.tsx`,
`src/components/nexus/NovidadesPanel.tsx`, `src/lib/nexus/mesh3d/prepare-prompt.test.ts`.
Conferido: app 251/251 (inclui teste das reservas com IA simulada), TypeScript sem erros, vite build ok.
No navegador (Chromium, painel real com gerador simulado): Cópia fiel → achatado, achatado, bom (gera de novo sozinha e só diz "pronto" no bom); e 5 achatados (fica com o mais encorpado). Não testado aqui: Kontext, Gemini e filas 3D reais (rede bloqueada).
