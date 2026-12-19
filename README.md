# Nexus AI Gateway

NEXUS IA



OBJETIVO



Criar um aplicativo web mobile-first chamado Nexus IA.



A Nexus IA NÃO é um chatbot para clientes e NÃO é um SaaS para venda.



A única função da Nexus IA é atuar como gateway inteligente de provedores de IA para os fluxos do n8n.



Todo o sistema deve ser otimizado para celular Android, com layout semelhante a aplicativos modernos, responsivo, rápido e utilizável em tela pequena sem necessidade de computador.



DESIGN



- Tema escuro.

- Preto predominante.

- Destaques em amarelo.

- Interface minimalista.

- Visual moderno semelhante ao ChatGPT.

- Mobile-first.

- Interface extremamente leve.

- Ícone próprio da Nexus IA com símbolo tecnológico minimalista amarelo e preto.

- Não exibir provedores na tela principal.

- Não exibir informações técnicas para usuários comuns.



TELA PRINCIPAL



A tela principal deve exibir apenas:



- Status geral da Nexus IA.

- Provedor atualmente em uso.

- Quantidade de requisições realizadas.

- Data e hora da última atividade.

- Indicador visual de funcionamento.

- Campo para testes de IA.



A tela principal deve parecer uma central operacional simples.



ADMINISTRAÇÃO



Criar painel administrativo separado.



Administrador inicial autorizado:



nexus989mn@gmail.com



O sistema deve permitir adicionar ou remover administradores futuramente.



PAINEL ADMINISTRATIVO



Criar:



- Dashboard.

- Gerenciamento de provedores.

- Gerenciamento de fila.

- Logs.

- Configurações gerais.

- Configurações de API.

- Configurações de autenticação.

- Configurações de horário e data.

- Configurações de manutenção.



Mostrar:



- Status.

- Última utilização.

- Última falha.

- Tempo médio de resposta.

- Quantidade de requisições.

- Consumo estimado.

- Posição na fila.

- Histórico de erros.



PROVEDORES SUPORTADOS INICIALMENTE



- OpenRouter

- Gemini

- Groq

- Cerebras

- Cloudflare AI

- Mistral

- DeepInfra

- SambaNova

- NVIDIA NIM

- Cohere

- Fireworks

- GitHub Models

- Novita



EXPANSÃO



O administrador deve conseguir:



- Adicionar novos provedores.

- Remover provedores.

- Editar provedores.

- Ativar provedores.

- Desativar provedores.

- Reordenar fila.

- Adicionar integrações futuras.

- Remover integrações descontinuadas.



ARQUITETURA



A Nexus IA deve possuir:



- API única.

- Endpoint único.

- Compatibilidade OpenAI.

- Compatibilidade n8n.

- Compatibilidade HTTP Request.

- Compatibilidade futura com novos provedores.



O n8n nunca deverá falar diretamente com os provedores.



Fluxo:



n8n

↓

Nexus IA

↓

Fila de provedores

↓

Resposta



ROTAÇÃO



Fila circular.



Quando um provedor:



- atingir limite

- retornar 401

- retornar 402

- retornar 403

- retornar 429

- retornar quota exceeded

- retornar insufficient credits

- retornar timeout

- retornar provider unavailable



Executar:



Mover para o final da fila

↓

Próximo provedor assume

↓

Continuar operação



Nunca interromper o funcionamento caso exista outro provedor funcional.



CONFIGURAÇÃO INICIAL



Criar tela:



Configuração Inicial



Campos:



OPENROUTER_API_KEY



GEMINI_API_KEY



GROQ_API_KEY



CEREBRAS_API_KEY



CLOUDFLARE_API_TOKEN



MISTRAL_API_KEY



DEEPINFRA_API_KEY



SAMBANOVA_API_KEY



NVIDIA_NIM_API_KEY



COHERE_API_KEY



FIREWORKS_API_KEY



GITHUB_MODELS_TOKEN



NOVITA_API_KEY



ATIVAÇÃO AUTOMÁTICA



Após salvar:



- Testar todos os provedores.

- Validar credenciais.

- Detectar modelos disponíveis.

- Detectar endpoints válidos.

- Ativar automaticamente provedores funcionais.

- Desativar automaticamente provedores inválidos.

- Criar automaticamente a fila.

- Selecionar automaticamente o primeiro provedor funcional.



STATUS



Cada provedor deve receber:



🟢 ATIVO



🟡 SEM CRÉDITO



🔴 ERRO



⚫ DESABILITADO



🔵 TESTANDO



TESTE AUTOMÁTICO



Ao cadastrar uma chave:



- Enviar requisição de teste.

- Verificar resposta.

- Verificar autenticação.

- Registrar resultado.



Somente provedores válidos entram na fila.



LOGS



Registrar:



- Data.

- Hora.

- Provedor.

- Modelo.

- Tempo de resposta.

- Erro.

- Motivo da troca.

- Tokens estimados.



NOVITA



Existe um voucher Agent Sandbox de $100 ativo.



Ao integrar Novita:



- Detectar automaticamente Agent Sandbox.

- Verificar utilização do voucher.

- Não considerar apenas saldo principal.

- Verificar se os créditos do voucher podem ser utilizados por API.

- Utilizar o voucher sempre que possível.



USO IMEDIATO



Após inserir as credenciais:



- Sistema totalmente funcional.

- Nenhuma configuração adicional.

- Fila criada automaticamente.

- Endpoint ativo automaticamente.

- Painel operacional imediatamente disponível.

- Compatível com uso imediato no n8n.



OBJETIVO FINAL



Criar uma camada única de IA para o n8n.



A Nexus IA deve permitir que todos os fluxos do n8n continuem funcionando utilizando múltiplos provedores gratuitos e alternativos, reduzindo dependência de um único fornecedor.



O sistema deve ser totalmente mobile-first, simples, rápido, modular e preparado para expansão futura.

Detalhes da chave de API

Chave de API

AIzaSyBLqBX39Q1wV8XNldAcp7AvUbPChJaKDus

Nome

Gemini API Key

Nome do projeto

projects/732236902583

Número do projeto

732236902583API Key Gemini AIzaSyBLqBX39Q1wV8XNldAcp7AvUbPChJaKDus

Grouq API Key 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

Open Router Key - Design - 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

Cerebras Cloud - configure somente pelo segredo CEREBRAS_API_KEY (credencial anterior removida da documentação)

Cloudflare Token API cfut_InHa8Evnp1APgy1aWnHrKpzIlsCqDehBwb1X6OUOff4194d8

URL: curl "https://api.cloudflare.com/client/v4/user/tokens/verify" \

  -H "Authorization: Bearer cfut_InHa8Evnp1APgy1aWnHrKpzIlsCqDehBwb1X6OUOff4194d8"

Nome: Design 

Mistral API Key - G9JnIy03YnqAuk9e0NbLaVKwhPcF6FTs

Nome: Nexus 

DeepInfra API Key D6u2Y8Tcc2MfxfSBq6BCYV2n6z9NO7L5

Nome: auto

SambaNova API Key: 5f828956-37f1-4b3b-abcf-d991ebece6cd

Nome: Nexus

NVIDIA NIM API Key a8b1cc05-2b6c-4dae-8d2a-51f9e9f1ff1c

Nome: Nexus

Cohere API Key 

I0WlYke6IKcVWybyLOlEmrxGAP8YClcva8aNI3Mf

Fireworks Aí API Key

fw_Cm2VnoMMat3qRSdyqMvfsc

ID: key_dKVzRGVGK

GitHub Models token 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

Novita AI API Key sk_P5mpH6hgPDPEV6RSlLWBKmll_Z08ikYm00r_KT5MTgM

Nome Nexus aí tá as Key necessárias se não precisar r usar o nome da Key e nem URLS  aí se ignora essa parte é só usa as key

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://intelligent-ai-router.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b3a87787-05ac-46f6-bc11-58917139eb12).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
