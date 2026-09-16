# Designer: teste real e preenchimento por nicho

## Objetivo
Garantir que a criação do Designer funciona de ponta a ponta e facilitar o novo pedido com nichos pré-configurados, mantendo todos os campos editáveis.

## Implementação
- Adicionar uma lista de nichos comuns no formulário, incluindo “Outro / personalizado”.
- Ao escolher um nicho, preencher automaticamente tipo, formato, quantidade de peças, paleta, itens sugeridos, textos e um pedido detalhado adequado ao segmento.
- Manter cada valor preenchido totalmente editável; mudanças manuais não serão sobrescritas até uma nova escolha de nicho.
- Corrigir a criação para iniciar o processamento após entrar na fila, evitando pedidos parados sem geração.
- Exibir mensagens claras quando a geração falhar ou terminar parcialmente.

## Validação
- Criar um pedido real de barbearia “Navalha Nobre”, com três peças e identidade preto, marfim e Amarelo Nexus.
- Confirmar pesquisa de referências, direção de arte, geração dos arquivos e apresentação no ambiente ao vivo.
- Validar o formulário e a entrega no tamanho do Moto G84, em orientação vertical.
- Conferir erros de execução e compilação antes de concluir.
