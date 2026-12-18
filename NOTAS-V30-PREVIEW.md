# Nexus IA V30 — correção do Preview

## Alterações
- Mantém os bundles JS/CSS gerados pelo Vite como arquivos externos, sem reescrever ou mover módulos dentro do HTML.
- Injeta apenas um diagnóstico de erro no `index.html`.
- Valida que o `index.html` e os arquivos JS/CSS referenciados existem antes do upload.
- Não marca a prévia como pronta se o upload estiver incompleto ou se a rota pública não devolver HTML.
- Verifica a resposta pública da prévia depois do upload.
- Usa chave de hash por projeto e caminho, evitando colisões entre projetos no mesmo processo.
- Desativa cache HTTP na rota da prévia para evitar exibir builds antigos após uma atualização.
- Mantém CSP sandbox e isolamento da sessão da Nexus.

## Testes executados neste pacote
- `node --check tools/nexus-build/build.mjs`: aprovado.
- `node --test tools/nexus-build/preview.test.mjs`: aprovado.
- Integridade do ZIP do site gerado pela Nexus: aprovado.
- Inspeção do screenshot desktop incluído no ZIP do site: conteúdo visual renderizado.
- `npm run build` do site gerado: não foi possível concluir neste ambiente porque a instalação das dependências falhou por indisponibilidade de pacote no registry (TypeScript informou ausência de `vite/client`). Não considerar build de produção validado.

## Limite
A confirmação final do Preview depende de publicar esta V30 na Nexus e gerar uma prévia real usando o endpoint Supabase configurado. Esse acesso de produção não foi executado neste ambiente.
