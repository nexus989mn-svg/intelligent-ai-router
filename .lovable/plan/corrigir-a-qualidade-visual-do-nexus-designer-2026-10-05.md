# Corrigir a qualidade visual do Nexus Designer

## Objetivo

Impedir que o Designer trate links de busca como referências analisadas e entregue imagens genéricas. A criação só seguirá quando houver referências visuais reais e específicas do nicho.

## Alterações

- Fazer a pesquisa visual pelo Nexus Runner existente, abrindo os resultados no navegador e coletando imagens, títulos e links reais — sem criar outro executor.
- Enviar as imagens de referência, e não apenas seus títulos, para a análise Nexus identificar composição, fotografia, materiais, iluminação e linguagem do nicho.
- Montar o prompt da imagem com decisões observáveis de referências específicas, mantendo o conteúdo literal do pedido e sem copiar uma peça existente.
- Rejeitar automaticamente referências vazias, imagens de baixa qualidade e resultados que não correspondam ao nicho ou ao tipo de peça.
- Adicionar uma revisão visual da imagem gerada antes da entrega; se ela não cumprir briefing e direção, tentar uma correção controlada e falhar claramente em vez de entregar algo genérico.
- Preservar fila, multiempresa, editor, interceptação e retorno ao n8n.
- Preciso que ele seja criativo também, ele está fazendo um papel de humano considere referencias por exemplo barbearia tem esses tipos de ícones 💈 - caveira são utilizados em barbear shop
- Ele precisa saber criar logos também a pessoa informa o nome e explica como  quer ou também tem a opção de só passar o nome e ele mesmo criar algo de qualidade buscando referências também
- Na aba onde tem os testes pode por o teste de logos e  ligar a própria ia dá Gateway pra gerar os testes por nicho tanto da logo quanto as de nichos que já existe assim pode testar diferentes artes, no caso ela vai gerar e preeencher todos os campos para teste é claro 

## Validação

- Executar um pedido real do nicho informado e conferir referências coletadas, direção, imagem final e conteúdo obrigatório.
- Confirmar TypeScript, build e entrega da URL final pela API do n8n.

## Detalhes técnicos

- Remover o fallback atual que converte páginas de busca não lidas em “referências”.
- Estender o Runner existente com uma operação limitada de pesquisa visual, mantendo Playwright somente no container.
- Usar o roteador Nexus principal para análise multimodal e a fila Nexus de imagem para geração.
- Armazenar no job somente referências realmente verificadas, com URL da página e URL da imagem capturada.

&nbsp;

No Gateway aí da Nexus existe a fila de geração de imagem e vídeo eles não estão funcionando eu quero que arrume eles e liga eles na designer pra ter uma opção de geração inteligente também o vídeo pode por uma escolha de tamanho 

Mas já sabe eles tenque ser capazes de conseguir gerar artes de qualidade nada genérico os provavedores estão lá só precisa arrumar essas partes porque falha 