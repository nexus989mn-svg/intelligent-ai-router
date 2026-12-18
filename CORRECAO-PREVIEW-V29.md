# Correção da prévia — V29

A rotina de publicação da prévia agora preserva o `index.html` gerado pelo Vite e mantém os arquivos JavaScript e CSS como assets externos. Antes, a rotina tentava embutir os bundles no HTML e mover os módulos de lugar, uma transformação desnecessária que podia causar erros de parsing/execução no iframe.

A rota `/api/public/preview/*` já entrega os assets com MIME correto e `Access-Control-Allow-Origin: *`, necessário para os módulos carregados dentro do iframe com origem opaca (CSP sandbox).

O diagnóstico `PREVIEW_GUARD` continua ativo para mostrar erros de runtime na própria prévia. Nenhum recurso de criação, armazenamento, autenticação ou banco de dados foi alterado.

Verificações executadas nesta correção:
- `node --check tools/nexus-build/build.mjs`
- Teste isolado de `previewHtml`: preserva links CSS e scripts JS, injeta o diagnóstico uma única vez e pode ser executado novamente sem duplicação.
