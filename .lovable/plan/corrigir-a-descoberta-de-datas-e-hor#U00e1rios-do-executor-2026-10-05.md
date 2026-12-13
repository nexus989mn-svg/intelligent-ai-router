# Corrigir a descoberta de datas e horários do Executor

## Objetivo
Fazer o Executor navegar pelo fluxo real de cada site antes de concluir se existem datas ou horários disponíveis.

## Alterações
- Ajustar a tarefa de disponibilidade para não falhar quando o botão inicial de agendamento tiver outro nome ou estiver dentro de um frame.
- Fazer o runner explorar, com limite seguro, links e controles relacionados a agendamento, serviço, profissional, unidade, calendário, próxima etapa e horários.
- Reavaliar a página e todos os frames após cada navegação, registrando o caminho percorrido e screenshots reais.
- Diferenciar claramente:
  - horários encontrados;
  - área de disponibilidade encontrada, mas sem horários;
  - área de disponibilidade não encontrada após exploração;
  - CAPTCHA, login, MFA ou bloqueio;
  - falha técnica do navegador.
- Preservar fila, cancelamento, evidências, confirmação real de reservas e limite de tentativas.

## Validação
- Corrigir os erros atuais de compilação.
- Verificar o runner com uma página local de teste que exija várias etapas até chegar ao calendário e aos horários.
- Confirmar abertura do Chromium, contexto, página, navegação, leitura do DOM, screenshot e fechamento do navegador.
- Executar as verificações do projeto e revisar os erros mais recentes.

## Detalhes técnicos
O Chromium continuará exclusivamente no Nexus Runner existente. O aplicativo apenas despacha tarefas e recebe logs, screenshots, evidências e o resultado final.
