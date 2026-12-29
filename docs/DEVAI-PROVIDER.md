# DEV.AI — provedor nativo da NEXUS

A DEV.AI foi adicionada como provedor da fila principal, sem substituir os provedores existentes.

## Autenticação do dispositivo

O backend troca o token do dispositivo por credenciais temporárias usando o endpoint de autorização DEV.AI. O token fica somente no servidor e não deve ser enviado ao navegador, banco de dados ou Git.

O backend aceita uma destas opções:
- variável secreta `DEVAI_DEVICE_TOKEN` no ambiente do serviço;
- arquivo `~/.devai/device` no host que executa a NEXUS;
- caminho alternativo em `DEVAI_DEVICE_FILE`.

Depois de instalar e autorizar o dispositivo DEV.AI no host, configure o token como segredo do serviço ou mantenha o arquivo de dispositivo em armazenamento persistente. Em hospedagem com filesystem efêmero, use a variável secreta.

## Ativação

1. Aplique a migration `20261228010000_add_devai_provider.sql` no banco Supabase da NEXUS.
2. Configure `DEVAI_DEVICE_TOKEN` no ambiente do backend (ou o arquivo de dispositivo).
3. No painel administrativo da NEXUS, ative o provedor DEV.AI.
4. Faça uma chamada de teste. O primeiro modelo devolvido pelo serviço de autorização é usado como padrão; o cliente pode solicitar outro modelo pelo campo `model`.

As credenciais temporárias são renovadas no servidor durante as chamadas. O provedor usa o caminho não-streaming normalizado da NEXUS; o endpoint público continua entregando a resposta no formato OpenAI.
