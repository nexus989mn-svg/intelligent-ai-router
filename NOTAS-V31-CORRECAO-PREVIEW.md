# Nexus IA V31 — correção do Preview

## Alterações

- Removido o cache `previewHashes` do processo do GitHub Actions. Cada publicação reenvia todos os arquivos; hash em memória não é prova de persistência no Supabase Storage.
- O runner exige confirmação `{ ok: true }` em cada upload e falha se qualquer arquivo não for confirmado.
- A publicação valida `index.html`, quantidade de arquivos, tamanho total e referências JS/CSS antes de habilitar a prévia.
- Depois do upload, o runner consulta a rota pública e verifica a leitura de cada arquivo armazenado em lotes pequenos. Se a leitura falhar, desativa a prévia e marca a publicação como falha.
- A rota de estado só marca `preview_ok` quando recebe `ok: true` e uma contagem válida de arquivos; falhas limpam o estado de pronto.
- `previewFile` decodifica caminhos com segurança e bloqueia traversal inclusive quando percent-encoded.
- Testes adicionais para caminhos codificados e assets WASM.

## Validação executada neste pacote

- `node --check tools/nexus-build/build.mjs`: aprovado.
- `node --test tools/nexus-build/preview.test.mjs`: 2/2 aprovados.
- Build completo da aplicação Nexus não executado neste ambiente; requer instalação completa das dependências.
- A publicação real no GitHub/Lovable ainda precisa ser feita e validada com um novo projeto.
