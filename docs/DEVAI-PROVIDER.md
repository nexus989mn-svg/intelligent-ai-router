# DEV.AI — provedor nativo da NEXUS

A integração reproduz o fluxo oficial do instalador Linux/macOS da DEV.AI, sem cadastrar uma chave de API por modelo.

## Autenticação do dispositivo

O instalador faz o cadastro inicial em `POST /api/ghost/instalar?format=env` usando o código de ativação de uso único e recebe `DEVICE_TOKEN`. Nas chamadas seguintes, envia:

- `POST /api/ghost/chave`
- `Authorization: Bearer <DEVICE_TOKEN>`
- JSON `{"ips":["IPV4","IPV6"]}`

A resposta JSON usada pelo instalador contém `key`, `base_url` e `models` (e pode conter `rules`). A NEXUS consulta esse endpoint no servidor e não envia o token ao navegador.

## Configuração da NEXUS hospedada

1. Cadastre o token de dispositivo emitido pela DEV.AI como variável secreta `DEVAI_DEVICE_TOKEN` no serviço que executa a NEXUS.
2. Autorize o IP público de saída desse host no acesso DEV.AI, conforme as regras do plano.
3. Ative o provedor DEV.AI na configuração de provedores da NEXUS.
4. Faça uma chamada de teste com um modelo retornado pelo endpoint oficial.

O IP do computador do usuário não substitui o IP de saída do Render. O token de dispositivo é uma credencial de servidor: não o grave no banco público, não o envie ao navegador e não o inclua no repositório.

## Protocolos dos modelos

O instalador oficial configura os modelos Claude com o SDK Anthropic e os demais modelos com OpenAI-compatible. A NEXUS segue a mesma separação:

- IDs iniciados por `claude`: `POST /v1/messages`, cabeçalho `x-api-key` e versão Anthropic.
- Outros IDs: `POST /v1/chat/completions`, com Bearer e `x-api-key`.

A lista de modelos vem dinamicamente de `models`; nenhum nome de modelo é fixado no código.

## Diagnóstico

- Sem `DEVAI_DEVICE_TOKEN`: configurar o token de dispositivo no ambiente do servidor.
- HTTP 401/403: verificar validade do token e autorização do IP de saída do host.
- Lista vazia ou resposta incompatível: verificar o contrato/estado do plano no portal DEV.AI.
