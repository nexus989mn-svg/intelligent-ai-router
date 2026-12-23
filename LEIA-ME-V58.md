# Nexus IA — V58.1: remix de referência (copiar o site e trocar as informações)

O que mudou:
- A Nexus agora guarda o ZIP INTEIRO de cada referência (antes só guardava trechos).
  - Estudo por ZIP: o ZIP fica guardado.
  - Estudo por GitHub: o ZIP do repositório fica guardado.
  - Estudo por link (ex.: risko): na hora do remix ela baixa o site inteiro pelo link.
  - Referência antiga sem código: botão "Subir ZIP" ao lado dela na lista.
- Modo remix: ela pega o site da referência como está (layout, animações, efeitos)
  e troca nome, textos, contatos, WhatsApp, cores e fotos pelas do cliente.
  O conferente reprova se sobrar qualquer nome, domínio ou contato do site original.
- Pega textos até de dentro do código compilado, sem mexer em código de biblioteca.
- Inclui tudo da V57 (IA automática, DeepSeek, etapas dos agentes na tela, cenas compostas).

Como usar:
1. Suba o ZIP no Termux como sempre.
2. Na aba de estudo, suba de novo os ZIPs (cacau-show, Nike...) ou use "Subir ZIP" na referência.
3. No chat: "faz o site da X igual ao <referência>, troca as informações".

Teste feito aqui: referência pizzaria → confeitaria. 55 textos achados, todos trocados,
cor e fotos trocadas, zero sobra da original, abriu no celular e no computador sem erro.

V58.1 (correção do teste da papelaria):
- Site de referência feito em HTML puro (como o risko, com import map e "marker.js") não passa mais pelo Vite.
  Ele é copiado como está e só os caminhos dos arquivos ganham o endereço da prévia. Era isso que dava
  "Rollup failed to resolve import marker.js".

V58.2 (segundo teste da papelaria):
- HTML minificado sem <head> (como o do risko) não é mais recusado como "index.html inválido".
- Imagem sem endereço (carregada depois pelo código) não conta mais como "recurso quebrado".
- A conferência de sobras usa a mesma regra da troca (palavra inteira).

V58.3:
- Conversa: depois do projeto, ela só corrige quando você PEDE ("coloca", "arruma", "troca", "pode mudar"...).
  Elogio e conversa ela responde normal. Comentário de problema sem pedido ("faltou as imagens") ela pergunta
  "quer que eu corrija agora?" e corrige quando você responde "sim".
- Remix: baixa também imagens com nome montado no código (gallery-0.webp, gallery-1.webp...). Era o que faltou na papelaria.
- Atendente (agente novo): lê cada mensagem e decide se é pedido, pergunta, comentário ou conversa.
  Pergunta ela RESPONDE sabendo do projeto (nome, pedido e últimas etapas), mesmo que seja sobre mudar;
  aí pergunta "quer que eu faça agora?" e faz no "sim". A construção roda por trás e a conversa continua livre.
- ZIP baixa com o nome do projeto e a data ("Traço e Papel 2026-12-23 10h31.zip"), não mais com o número do trabalho.
  Vale também para os projetos que já existem.

V58.4 (identidade visual e objeto do cliente no remix):
- Diretor de arte: lê todas as cores e fontes do site de referência e monta a paleta e as fontes do CLIENTE
  (troca as cores até dentro do 3D e baixa as fontes novas do Google Fonts no lugar das antigas).
- Modelador 3D: o objeto da referência (ex.: caneta) vira o produto equivalente do cliente, com as mesmas peças
  e as mesmas animações. Se o código novo der erro, volta o objeto original já com as cores novas.
- Conferente: reprova se sobrar cor de marca da referência; pega texto escrito pelo CSS (content:"…").
- Lógica de design (9 ideias aprendidas dos sites premiados) vai para o roteirista se INSPIRAR e combinar de outro jeito.
- Corrigido: WhatsApp do cliente perdia o 9; nome da referência sobrava dentro de link codificado.

V58.5 (Fotógrafo):
- Remix sem foto do cliente: cada imagem de produto/cena do site de referência (galeria, cards, fotos) é CONSTRUÍDA
  para o negócio do cliente pela IA de imagem da Nexus, no mesmo tamanho. Se a IA de imagem falhar, busca na internet
  uma foto de licença livre (Openverse: CC0, domínio público ou CC BY) e guarda os créditos em creditos-imagens.txt.
- Conferente compara com as cores da referência lidas antes de qualquer troca.
