# Nexus IA — V61.1

Chave do Hugging Face num lugar só: a aba **Provedores** da Nexus.
- A máquina do GitHub recebe a chave da própria Nexus quando começa um trabalho seu (escondida no log).
- Não precisa mais do segredo HF_TOKEN no GitHub (se existir, continua valendo).
- Saiu o aviso de "falta HF_TOKEN no GitHub".

Arquivos: `src/routes/api/public/film/job.ts`, `src/lib/nexus/mesh3d.functions.ts`,
`tools/nexus-build/build.mjs`, `src/components/nexus/NovidadesPanel.tsx`.
Conferido: app 242/242, motor 58/58, TypeScript sem erros.
