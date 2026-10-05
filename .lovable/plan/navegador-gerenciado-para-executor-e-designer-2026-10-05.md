# Navegador gerenciado para Executor e Designer

## Objetivo
Manter a arquitetura e as filas atuais, substituindo somente o navegador indisponível por uma execução remota gerenciada. A mesma integração atenderá os agendamentos e a pesquisa visual real do Designer.

## Implementação
- Integrar um navegador gerenciado por API HTTP, compatível com o ambiente do Lovable e sem tentar iniciar Chromium localmente.
- Preservar as filas multiempresa existentes, o limite de concorrência, os identificadores de empresa/conversa e os callbacks do n8n.
- Enviar cada tarefa de agendamento para uma sessão isolada e executar o fluxo adaptativo existente: localizar “Agendar”, escolher serviço/profissional/unidade, navegar calendários, encontrar data e horário, preencher dados e somente declarar sucesso após confirmação visível.
- Parar como `needs_intervention` apenas em CAPTCHA, MFA ou OTP; login comum sem credenciais e falhas técnicas ficam com estados e evidências corretos, sem sucesso falso.
- Registrar URL atual, etapas, horários encontrados, capturas reais e confirmação final; fechar a sessão em qualquer saída e limitar novas tentativas.
- Usar o mesmo navegador gerenciado no Designer para abrir Pinterest e busca de imagens, coletar pixels visíveis reais e suas páginas de origem, e bloquear criação com menos de três referências válidas.
- Manter análise multimodal, geração pela fila Nexus, revisão visual e aplicação literal dos textos já existentes; não haverá fallback genérico ou com marca d’água.

## Configuração
- Preferir Browserless por permitir executar Playwright remotamente por chamada HTTP, sem navegador ou processo nativo no servidor do app.
- Guardar a credencial em segredo do projeto e nunca enviá-la ao navegador do usuário ou ao n8n.
- Exibir como online somente após uma verificação real do serviço remoto.

## Validação
- Testar o fluxo público informado anteriormente até coletar datas e horários, sem confirmar uma reserva real.
- Testar uma pesquisa de referências específica de nicho e confirmar que as imagens coletadas são pixels reais, não textos ou shells de páginas.
- Verificar fila, evidências, encerramento de sessão, erros técnicos e retorno ao n8n.
