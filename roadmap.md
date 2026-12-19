# Roadmap

## Correção dos alertas selecionados (19/dez/2026)
- [x] Exigir credencial nas rotas públicas selecionadas, inclusive quando o segredo não estiver configurado.
- [x] Exigir e-mail confirmado para administrador convidado e revogar acesso ao remover o convite.
- [x] Validar conteúdo real dos uploads selecionados, isolar prévias e restringir campos persistidos.
- [x] Remover a credencial exposta da documentação e encurtar links privados selecionados.
- [x] Concluir testes, nova verificação e atualização do estado dos alertas: 39 corrigidos, 21 não aplicáveis; 26 alertas fora da seleção permanecem para revisão futura.

## Correção da criação de sites (19/dez/2026)
- [x] Detectar correções sem alterações, tentar outra rota e interromper erros repetidos sem progresso.
- [x] Conferir novamente o site após a última correção e não declarar sucesso com problemas pendentes.
- [x] Reduzir seis prévias simultâneas a uma; pausa e troca validadas no navegador.
- [x] Pausar animações durante a digitação; chat, Logs, Provedores e menu móvel validados.
- [x] Executar testes finais: 30 testes passaram; compilação sem erros.
- [x] Responder sobre sites cinematográficos e inspecionar a confeitaria: CSS incompleto; adicionar detecção de variáveis sem definição.
- [ ] Validar uma nova criação completa com os provedores reais após publicação e sincronização do runner no GitHub.

- [x] Corrigir pedidos de tabela de preços: interpretação, células e preços alinhados, criação sem gerador; pedido real pesquisou três referências, retornou completed e mostrou a imagem no painel.
- [x] Incorporar ícones pertinentes aos serviços e identidade visual do nicho; tabela de barbearia inspecionada com tesoura, navalha, combo e emblema, sem foto recortada.

- [x] Remover aprovação obrigatória de qualidade no retorno do Designer ao n8n, preservando imagens e observações; API retornou completed com imagem acessível.
- [x] Corrigir a causa comprovada do catálogo vazio mostrado pelo usuário; 23 testes passaram e pedido sem itens retornou design_items_required sem criar arte vazia. Qualidade profissional de uma nova geração não validada.

- [x] Separar catálogos de posters, preservar instruções, ordenar itens por página e validar conteúdo/limites em cinco testes.
- [x] Corrigir controles da revisão final: botão visível no pedido antigo, retomada da fila não apaga peças e aprovação rejeita páginas ausentes; sete testes passaram.
- [x] Arte final integrada guiada pelas capturas das referências, com inspeção visual e até 3 correções; validada com barbearia (aprovada 8.6) e pizzaria.

- [x] Adicionar nichos com preenchimento automático editável.
- [x] Fazer novos pedidos iniciarem a criação automaticamente.
- [x] Validar uma criação real de barbearia e corrigir falhas.
- [x] Conferir o resultado no tamanho do Moto G84.
- [x] Impedir fallback com marca d'água e reforçar fidelidade integral ao briefing.
- [x] Substituir a geração paga pelo compositor vetorial interno, gratuito e sem marca d'água.
- [x] Validar a arte vetorial final pela API do n8n — conteúdo literal, armazenamento e consulta; callback permanece opcional por pedido.
- [x] Tornar as artes específicas e detalhadas, usando referências atuais do Pinterest e de outras fontes da área antes de compor.
- [x] Substituir o flyer genérico por composição autoral de barbearia, com emblema, textura, hierarquia e elementos próprios do ofício.
- [x] Integrar o Designer à fila principal Nexus para analisar briefing/referências e à fila Nexus de imagem para criar a base visual, preservando os textos exatos na composição final.
- [x] Remover contradições do prompt visual, diferenciar cada página, priorizar modelos de maior qualidade e bloquear criação sem referências reais suficientes.
- [x] Validar requisição no formato n8n com alias de empresa e leitura da tarefa pela API; teste com empresa de produção e callback real depende de cadastro/configuração do cliente.
- [x] Garantir roteamento dinâmico multiempresa no Executor, sem empresa fixa e sem cruzar sites ou retornos entre clientes.
- [x] Remover cores aleatórias das páginas de referência e aplicar paleta/detalhes decididos pela análise Nexus.
- [x] Bloquear análise vaga e repetir somente uma saída inválida com instrução corretiva.
- [x] Remover o bloqueio causado por páginas de referência que entregam apenas shell, preservando as buscas reais e distinguindo resultados não verificados.
- [x] Impedir Pollinations no Designer profissional e continuar páginas restantes quando uma peça individual falhar.
- [x] Corrigir a rejeição indevida da análise criativa, aceitar JSON equivalente em português/snake_case e preservar o estágio real após o callback.
- [x] Isolar o Chromium no Nexus Runner existente, remover o fallback incompatível do site e limitar retries técnicos.
- [x] Fazer a disponibilidade explorar links, serviços, profissionais, unidades, calendários e frames antes de concluir o resultado.
- [x] Corrigir a análise compacta do Designer, usar a imagem profissional na fila Nexus e validar criação e entrega completas.
- [x] Exigir referências visuais reais coletadas pelo Runner e analisadas pela Nexus antes de qualquer criação.
- [x] Revisar visualmente cada imagem gerada, com uma correção controlada e bloqueio de entrega genérica.
- [x] Adicionar geração inteligente de testes por nicho/logo e tamanhos de vídeo na fila de mídia.
- [x] Integrar o Nexus Chromium Executor externo às filas existentes de agendamento e pesquisa visual.
- [x] Validar no Runner o fluxo real até 22 horários disponíveis e três pesquisas visuais de barbearia com capturas reais.
- [x] Devolver o resultado do Executor e do Designer na própria resposta da chamada do n8n.
- [x] Usar os provedores da aba Provedores primeiro no Designer, Lovable AI como segunda opção e criação própria sem tokens por último.
- [x] Casar o serviço pedido com o nome real no site do cliente, sem IA.
- [x] Mostrar Executor, Designer e Mídia na aba Logs com filtro por fila.
- [x] Tabela de preços com direção de arte baseada nas referências de barbearia (6 composições, fontes de letreiro, ícones por serviço).
- [x] Entregar também em PNG (WhatsApp não exibe SVG); conversão corrigida no build e testada no ambiente do servidor publicado.
- [ ] Validar callback n8n ao vivo com uma URL de produção fornecida por um cliente.

## Gerador 3D
- [x] ZIP com todos os formatos (compactação fora da thread principal)
- [ ] Modelo incompleto: mais qualidade (resolução/passos)
- [ ] Salvar modelos gerados + aba "Modelos gerados"
- [ ] Assistente IA (chat) para orientar/ajustar a geração (gratuito, gateway Nexus)
- [ ] Botão de textura abaixo do modelo usando a mesma foto

## Gerador 3D (nov/2026)
- [ ] Recortar o objeto da foto (fundo removido) antes de gerar, para copiar fiel
- [ ] Textura usando o recorte
- [x] Interface estilo Meshy: Criar / Visualizador / Modelos, fila com nova tentativa automática
- [x] Geração 3D passando pela fila de provedores (rotação entre motores gratuitos e chaves cadastradas)
- [x] TRELLIS.2 como motor principal: modelo já sai com textura num passo só (testado com a foto do livro, 101 s)
- [x] Reserva Hunyuan3D entrega ao menos a malha

## OpenAI tool calling
- [ ] Preservar tools/tool_choice e histórico de ferramentas nas duas filas.
- [ ] Normalizar tool_calls, finish_reason e usage em JSON e streaming.
- [ ] Testar required/pegar_hora e verificar provedores disponíveis sem alterar autenticação.

## Nexus v2 (dez/2026)
- [x] Segurança: teste rápido e chat só admin, cadastro fechado por convite, 2FA, limite de chamadas, registro de alterações, logout por inatividade.
- [x] Streaming real no /v1/chat/completions e API no formato do Claude (/v1/messages).
- [x] Provedores "sem crédito" voltam à rotação depois do intervalo.
- [x] Visual cinematográfico (vórtice de dados, cascata de código), mascote Nexo e painel responsivo no computador.
- [x] Chat central com conversas salvas, anexos, imagem/voz/vídeo e skills.
- [x] Aba Skills com as skills do usuário e skills originais.
- [x] Designer: imagem sem texto com prompt curto em inglês + texto pelo compositor.
- [x] Clone de voz: conversão para WAV, sem troca silenciosa por voz genérica, Spaces gratuitos de reserva.
- [x] Navegação gratuita (busca + leitura de páginas) no chat, com fontes citadas.
- [x] Criador de agentes por nicho (pesquisa, skills, autoteste) e aba Agentes.
- [x] Busca de skills públicas (SKILL.md) e skills escritas pela Nexus, com revisão.
- [ ] Validar ao vivo: navegação a partir do servidor publicado, clone pelos Spaces do Hugging Face, Meshy/Tripo com chave real, streaming em cada provedor.

## Ensino de sites cinematográficos (19/dez/2026)
- [x] Reforçar a skill existente com direção, receitas de cenas e validação honesta; planejamento e construção recebem as instruções.
- [x] Adicionar estudos de chocolate, perfume e arquitetura preservando a referência existente; registros confirmados na Biblioteca.
- [x] Exibir demonstrações de movimento na Biblioteca, uma cena ativa por vez; três cenas inspecionadas.
- [x] Conferir seleção dos estudos, animação, modo reduzido e compilação: nove testes passaram, navegador desktop/celular sem erros e build OK.
- [ ] Validar site completo criado pela Nexus com este ensino após publicar e sincronizar o runner; as demonstrações não são sites finais aprovados.
