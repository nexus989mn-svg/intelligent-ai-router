# Conectar o Runner externo ao Executor e Designer

## Objetivo
Usar `https://nexus-chromium-executor.vercel.app` como navegador único dos dois módulos, preservando as filas, isolamento multiempresa, callbacks e regras de segurança existentes.

## Implementação
- Criar um cliente server-only para `/api/health`, `/api/browser/state`, `/api/browser/actions` e `/api/browser/action`, com tempo limite, respostas validadas e erros técnicos explícitos.
- Adaptar o Executor de agendamento para enviar sequências de navegação em lote, analisar o conteúdo retornado, avançar por serviço/profissional/data/horário e salvar capturas reais como evidência.
- Manter CAPTCHA/MFA/OTP como os únicos casos de intervenção; falhas técnicas continuam como `failed`, e conclusão só ocorre com confirmação explícita do site.
- Adaptar a pesquisa do Designer para abrir buscas específicas no Pinterest e em imagens, capturar pixels reais pelo mesmo Runner e fornecer no mínimo três referências verificadas à análise Nexus.
- Atualizar o indicador de saúde dos dois módulos para refletir o `GET /api/health` real do Runner, sem estado online simulado.
- Remover a dependência ativa do Browser Run local, sem alterar filas, APIs do n8n ou armazenamento existente.

## Validação
- Executar no site de teste o caminho Agendar → Serviço → Barbeiro → Data → Horários, sem confirmar reserva, e conferir conteúdo e captura retornados.
- Executar pesquisa visual de barbearia no Pinterest e confirmar três capturas reais utilizáveis pelo Designer.
- Validar tipagem, compilação e os estados finais gravados pelo fluxo existente.

## Detalhes técnicos
O Runner mantém o navegador apenas durante uma chamada em lote; por isso cada tarefa será enviada como sequência atômica em `/api/browser/actions`. A camada nova traduzirá o plano atual para essas ações e manterá os callbacks e evidências do projeto inalterados.
