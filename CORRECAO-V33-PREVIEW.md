# Nexus IA V33 — correção de origem do Preview

Base: Nexus-IA-V32-preview-origin-fix.zip.

## Causa corrigida

A V32 forçava URLs relativas do Preview para `https://intelligent-ai-router.lovable.app`. A API fornece caminhos relativos (`/api/public/preview/...`), que devem ser resolvidos pelo próprio navegador na mesma origem em que o painel Nexus está aberto. A origem fixa pode mandar o iframe para outro host/ambiente.

## Alteração

- `src/components/nexus/BuildPanel.tsx`: remove a origem fixa; o iframe e o link usam o caminho recebido (`url`) como na versão original V28. Caminhos relativos permanecem same-origin e URLs absolutas continuam válidas.
- `tools/nexus-build/preview-origin.test.mjs`: teste agora cobre domínio publicado, preview Lovable e domínio próprio sem fixar uma origem.

Nenhum módulo, banco, tabela, segredo ou fluxo de geração foi alterado.

## Teste

Executar: `node tools/nexus-build/preview-origin.test.mjs`

## Aplicação

Faça backup da pasta atual antes de extrair este ZIP por cima. O ZIP contém o projeto completo da V32 com apenas os dois arquivos acima alterados e este documento adicionado. Não faça deploy até confirmar que a atualização foi aplicada.
