# Criação gratuita e fiel no Nexus Designer

## Objetivo
Trocar a geração dependente de créditos por um compositor gráfico interno, sem marca d'água, que reproduza literalmente os dados do pedido e use a pesquisa de referências para orientar cada layout.

## Implementação
- Gerar artes vetoriais originais dentro do Nexus, sem chamar modelos pagos ou serviços externos de geração.
- Transformar marca, itens, preços, contatos, textos, paleta, formato e quantidade em elementos estruturados, mantendo o conteúdo exatamente como recebido.
- Usar estilos, cores e decisões extraídas das referências pesquisadas para variar tipografia, composição, hierarquia e elementos visuais por nicho.
- Validar automaticamente cada peça antes da entrega; se faltar algum conteúdo obrigatório, não marcar como concluída.
- Salvar os arquivos sem marca d'água no armazenamento do projeto e devolver suas URLs normalmente pela API e callback do n8n.
- Manter a fila, isolamento multiempresa, revisão manual e regeneração já existentes.

## Validação
- Criar um pedido real de teste com vários textos e itens.
- Confirmar que todos aparecem literalmente no arquivo entregue.
- Confirmar geração sem consumo de créditos, sem marca d'água e retorno correto pela API.
