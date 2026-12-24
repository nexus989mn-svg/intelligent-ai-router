# Nexus IA V59.3: a Nexus raciocina como designer e conserta a responsividade

Arquivos: `tools/nexus-build/build.mjs`, `tools/nexus-build/remix.mjs` e `tools/nexus-build/v592.test.mjs`.

1. **Conferente vê texto cortado.** Ele mede cada texto em 360, 411 e 1440px (e na conferência completa em 360, 390, 768 e 1440px). Também acusa o cabeçalho que quebrou em duas linhas. O aviso vem com a conta pronta, por exemplo: "ESCREVA ocupa 360px e só cabem 324px. Fonte máxima ≈ 81px (22,5vw)".
2. **O Designer conserta sozinho.** Quando aparece texto cortado ou cabeçalho quebrado, ele faz o conserto só no CSS e confere no navegador. Se ainda estiver cortado, ele tenta de novo. Se não conseguir sem quebrar nada, o site fica como estava.
3. **Designer segue o tema.** Ele acha a variável de cor que a cena troca (ex.: `--ink` da caneta). Ícones, botões e bordas novos usam essa variável e mudam junto, sem cor fixa.
4. **Ajuste testa os botões.** Antes e depois de mexer, ele toca em cada botão. Se algum que funcionava parar, a troca é refeita. Também fica recusada qualquer troca que apague o código que faz um botão funcionar, como o `$('#menu')`.

Teste real com o site da Traço & Papel quebrado (título cortado, cabeçalho em duas linhas): o pedido "ícones na cor da caneta" veio com uma troca que matava o menu, e ela foi pega e refeita. Depois o Designer consertou o título e o cabeçalho na 2ª tentativa. No resultado, os ícones mudam com a caneta, o menu abre e o título cabe de 320 a 1440px.

Testes: 48 de 48 do motor e 230 de 230 do app. Não precisa publicar, o motor roda pelo GitHub Actions.
