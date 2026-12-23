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
