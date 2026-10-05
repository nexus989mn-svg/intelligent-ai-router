# Corrigir o Executor Designer existente

## Objetivo
Fazer a criação avançar sem falhar por resposta criativa truncada, mantendo pesquisa de referências, roteamento Nexus, conteúdo literal e entrega ao n8n.

## Alterações
- Tornar a análise Nexus compacta e previsível, com limites claros por campo e tentativas que não reenviam respostas truncadas inteiras.
- Aceitar e reparar apenas JSON estruturalmente recuperável, sem afrouxar a exigência de direção específica ao pedido.
- Registrar no pedido o motivo exato quando análise, geração, armazenamento ou callback falhar.
- Validar uma criação real pela API existente e conferir status, progresso, arte armazenada e resposta de consulta.

## Limites
- Não criar nova arquitetura nem alterar o Executor de agendamentos.
- Não reativar geradores genéricos, marca d'água ou fallback que ignore o pedido.
- Manter o Designer usando a fila principal Nexus para análise e a fila Nexus de imagem para a base visual.

## Validação
- Compilação e build sem erros.
- Pedido real chega ao banco e sai de `queued`.
- Análise produz direção válida sem `JSON incompleto`.
- A criação conclui ou informa claramente qual provedor de imagem bloqueou a etapa.
- Consulta da API devolve `job_id`, empresa/conversa, progresso e assets.
