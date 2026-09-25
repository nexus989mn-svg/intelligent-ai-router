# Refinar o Designer Nexus

## Objetivo
Eliminar o aspecto genérico das artes gratuitas, mantendo texto exato, ausência de marca d’água e entrega pelo n8n.

## Mudanças
- Tornar a direção de arte específica ao pedido, usando nicho, tipo, observações, referências, conteúdo e número da página.
- Criar composições distintas para cardápio, catálogo, logo, identidade visual, post e flyer, em vez de uma única grade reaproveitada.
- Adicionar detalhes vetoriais próprios por nicho, hierarquia editorial, selos, divisores, preços, áreas de destaque e variações reais entre páginas.
- Usar o campo de observações do cliente para influenciar a criação sem inventar textos ou informações.
- Validar limites e legibilidade para impedir conteúdo cortado, sobreposto ou fora do formato solicitado.
- Fazer a análise criativa pela fila principal Nexus e a base visual pela fila Nexus de imagens, sem chamar provedores individuais.
- Repetir somente falhas transitórias da análise, preservar erros definitivos e impedir entrega quando a direção não aplicar referências concretas.
- Remover cores extraídas do código das páginas; a paleta virá do pedido ou da análise visual da Nexus.
- Fazer motivos, texturas e detalhes seguirem a análise Nexus, em vez de escolhas genéricas baseadas apenas no nome do nicho.
- Validar conteúdo, legibilidade, ocupação, contraste, sobreposição e ausência de marca d’água antes de concluir cada peça.
- Manter os vínculos de empresa, conversa e callback do n8n, sem cruzar tarefas ou entregas entre clientes.

## Validação
- Gerar uma nova peça detalhada de barbearia com conteúdo literal.
- Confirmar formato, dimensões, ausência de marca d’água e retorno do arquivo pela API.
- Conferir visualmente a arte e corrigir qualquer aspecto ainda genérico antes de concluir.
- Enviar uma tarefa real pelo mesmo formato usado no n8n, usando empresa por UUID, slug e nome, e conferir criação, execução e callback.

## Detalhes técnicos
O compositor final preservará os textos literais sobre uma base visual gerada pelo roteador Nexus. A pesquisa continuará antes da criação; a análise transformará cada referência em decisões explícitas de composição, materiais, enquadramento e acabamento. O Executor resolverá a empresa apenas por identificador recebido, restringirá o site à mesma empresa e devolverá no callback os identificadores da tarefa, empresa e conversa.
