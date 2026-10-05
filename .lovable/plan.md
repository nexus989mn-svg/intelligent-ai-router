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

## Validação
- Executar um pedido real do nicho informado e conferir referências coletadas, direção, imagem final e conteúdo obrigatório.
- Confirmar TypeScript, build e entrega da URL final pela API do n8n.

## Detalhes técnicos
- Remover o fallback atual que converte páginas de busca não lidas em “referências”.
- Estender o Runner existente com uma operação limitada de pesquisa visual, mantendo Playwright somente no container.
- Usar o roteador Nexus principal para análise multimodal e a fila Nexus de imagem para geração.
- Armazenar no job somente referências realmente verificadas, com URL da página e URL da imagem capturada.
