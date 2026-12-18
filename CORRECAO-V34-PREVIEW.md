# Nexus IA V34 — prévia em página única (volta da V28, com o erro corrigido)

- A prévia volta ao jeito da V28: tudo numa página só (CSS embutido, script no fim da página, quadro vermelho de erro).
- Corrigido o erro "Unexpected token '<'" / "Invalid or unexpected token" da V28: o JS do site entra em base64 e roda via Blob,
  então trechos do código como "<!--", "<script" e "</script>" não são mais lidos como HTML.
- Se o site tiver mais de um arquivo JS (partes carregadas sob demanda), os arquivos continuam separados.
- Mantido das V29–V33: verificação dos arquivos depois do upload, rota sem cache e fallback de rotas SPA.
- Testes: `node --test tools/nexus-build/preview.test.mjs` (3 aprovados) e teste em Chromium com iframe isolado
  (página renderizou; erro proposital apareceu no quadro vermelho).
