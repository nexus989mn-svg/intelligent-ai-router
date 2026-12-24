# Nexus IA V59.2: ajuste cirúrgico que não quebra o site

O que dava errado: para tirar "Menu" e o botão WhatsApp, a IA apagava elementos que o JavaScript do site usa (#menu e #whatsapp). O script parava, e junto com ele paravam a caneta 3D, as animações e o acordeão. Mesmo assim o ajuste era marcado como "Pronto".

O que mudou (só no tools/nexus-build/build.mjs):
1. A IA recebe a lista de ids que o JavaScript usa. Uma troca que apaga algum deles é recusada antes de ser aplicada.
2. Depois das trocas, o site é aberto no navegador (celular e computador, rolando a página). Se aparecer erro novo, a IA refaz o ajuste (até 3 tentativas). Se não houver como fazer sem quebrar, o site volta exatamente como estava, com aviso claro.
3. Quando a versão anterior já está quebrada, o ajuste conserta isso junto: ele devolve os elementos que sumiram, escondidos se o pedido era tirar.
4. O resultado deixa de aparecer como "Pronto" quando o pedido não foi feito.
5. Para esconder algo, a IA usa style="display:none", porque "hidden" não esconde quando o CSS define display.

Testes: 47 de 47 do motor e 230 de 230 do app. Também rodou com o site real da Traço & Papel: a troca ruim foi recusada, a quebra foi pega e corrigida, a caneta 3D continua funcionando e o Menu sumiu.

Não precisa publicar o app: o motor roda direto pelo GitHub Actions.
