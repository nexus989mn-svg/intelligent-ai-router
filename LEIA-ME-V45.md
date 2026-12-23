# Nexus IA — V45: cenas sob medida (qualquer animação pedida) + fotos que não se perdem

Não precisa rodar SQL nesta versão (se ainda não rodou, os da V42 e V44 continuam valendo).

## 1. A Nexus programa a animação que for pedida (sem peça pronta)
- Em todo site, depois da direção de arte, vem a DIREÇÃO DE CENA: a Nexus lê o pedido, as fotos e os
  ajustes e decide as cenas (até 4). Tudo que o cliente pediu com palavras ("caixa de presente que
  desfaz o laço e tira a tampa", "carrossel 3D", "bolo montando camada por camada"…) vira cena, fiel ao pedido.
- A IA mais forte ESCREVE o código de cada cena do zero, seguindo o guia de ofício do motor
  (objetos montados em partes com CSS 3D/SVG, carrosséis 3D com arrastar e inércia, cenas presas na tela
  sem pular, desempenho, celular e versão sem animação).
- Foto única de um objeto fechado não tem a tampa separada: nesse caso a Nexus desenha o objeto em código
  com as cores da marca e usa a foto do produto como o que aparece dentro.

## 2. Teste no navegador antes de entregar
Cada cena é aberta num navegador (computador, celular e "reduzir movimento") e a Nexus rola por ela medindo:
se aparece, se avança aos poucos (detecta "pulou para o fim"), se trava a página, se estoura no celular e se
o conteúdo aparece sem animação. Não passou → a IA recebe os problemas e conserta (até 3 vezes). Ainda
falhando → a cena fica fora e o site não vai quebrado (a Nexus avisa).

## 3. Fotos e logo
- Projeto que falhou: a próxima mensagem refaz o MESMO projeto, com as fotos e os pedidos anotados
  (antes virava um projeto novo sem as fotos).
- "Tentar de novo" busca as fotos da conversa se a tentativa tinha perdido.
- Logo: mande a imagem junto com a palavra "logo" (ex.: "essa é a logo") ou com "logo" no nome do arquivo.
  Ela vai para o cabeçalho do site e as cenas podem usar.
- Fotos são reduzidas no seu navegador antes de enviar (até 1920px, WebP): site leve, cenas sem travar.

## 4. Kit corrigido (o que travava e pulava)
- Tirada a rolagem suave do CSS (brigava com as cenas presas); o menu rola sozinho pelo código.
- As cenas recalculam as medidas quando fontes e fotos carregam.
- Galeria lateral: um único movimento suave, sem escalar cada foto a cada quadro; no celular, carrossel
  de arrastar sem animação por cima.
- História ao rolar: só a foto ativa faz o zoom.
