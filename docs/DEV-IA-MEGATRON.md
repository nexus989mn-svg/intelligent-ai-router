# DEV IA MEGATRON — implementação NEXUS

## Objetivo

Adicionar na NEXUS um provedor independente chamado **DEV IA MEGATRON**, visível no catálogo/aba de provedores e selecionável pelos 6 usuários autorizados (administrador + até 5 membros).

Esta entrega é somente a implementação do provedor na aplicação e a documentação dos caminhos da Oracle. **A configuração do Caddy ainda está pendente e será feita separadamente.**

## Regras obrigatórias

- Não substituir, remover, desativar ou alterar provedores existentes.
- Preservar Gemini, DeepInfra, Groq e todos os demais provedores gratuitos.
- Preservar chaves particulares, provedores particulares e filas individuais dos usuários.
- Disponibilizar de forma compartilhada somente o DEV IA MEGATRON.
- Não alterar convites, limite de membros, papéis, permissões ou autenticação.
- Não criar migrations, tabelas ou configurações no Supabase por suposição.
- Antes de editar, identificar no código a fonte real do catálogo e do cadastro de provedores.
- Não incluir segredos, tokens ou valores de API neste documento, no frontend ou no Git.

## Dados de integração

Nome de exibição: `DEV IA MEGATRON`

Slug interno recomendado: `devai-megatron` (verificar convenções atuais antes de usar).

Base URL planejada: `https://iadev.duckdns.org/v1`

Compatibilidade esperada:
- `GET /models`
- `POST /chat/completions`
- `POST /messages`

O Gateway está instalado na Oracle Cloud e escuta somente em loopback:
- Host: `127.0.0.1`
- Porta: `8787`

**Atenção:** o domínio HTTPS ainda depende da configuração do Caddy. Até essa configuração ser concluída, não considerar a URL pública pronta nem marcar o provedor como conectado. Não abrir a porta 8787 publicamente.

## Caminhos existentes na Oracle

Instalação do Gateway:
`/home/ubuntu/devai-gateway/server.mjs`

Arquivo de ambiente protegido:
`/home/ubuntu/.devai/gateway.env`

Diretório de credenciais do dispositivo:
`/home/ubuntu/.devai/device`

Serviço systemd:
`/etc/systemd/system/devai-gateway.service`

Porta local:
`127.0.0.1:8787`

O arquivo `gateway.env` e o diretório `.devai/device` contêm segredos. Não ler, copiar, imprimir, versionar ou expor seus valores. A NEXUS deverá receber a chave de acesso ao Gateway por variável de ambiente protegida no backend, configurada posteriormente, nunca pelo frontend.

## Variáveis esperadas no backend NEXUS

```env
DEVAI_GATEWAY_URL=https://iadev.duckdns.org/v1
DEVAI_GATEWAY_API_KEY=<CONFIGURAR NO AMBIENTE SEGURO DO BACKEND>
DEVAI_DEFAULT_MODEL=<MODELO RETORNADO PELO GATEWAY>
```

Não gravar valores reais no repositório. Não inventar o identificador do modelo: consultar `GET /models` depois que o Caddy estiver configurado e o domínio estiver acessível.

## Implementação solicitada

1. Inspecionar a arquitetura atual de provedores, catálogo, painel e roteador.
2. Criar a entrada visual **DEV IA MEGATRON** na aba/catálogo existente, respeitando o design atual da NEXUS.
3. Integrar o provedor ao adaptador/backend já existente, reutilizando os mecanismos atuais de requisição e streaming compatíveis.
4. Tornar o provedor disponível aos seis usuários autorizados sem compartilhar os demais provedores.
5. Exibir estados reais: configurado, verificando, conectado, indisponível ou erro. Não simular conexão.
6. Não exibir chave, token, conteúdo de variáveis de ambiente ou credenciais na interface.
7. Manter seleção e ordenação individuais por usuário, sem alterar o comportamento dos demais provedores.
8. Documentar os arquivos alterados e os testes realizados.

## Caddy — NÃO EXECUTAR NESTA ETAPA

O Caddy ainda precisa receber um site block para `iadev.duckdns.org`, fazendo proxy reverso para `127.0.0.1:8787`.

O Caddyfile atual já contém outros domínios em produção. Quando essa etapa for autorizada, adicionar somente um novo bloco, preservando integralmente os blocos existentes:

```caddy
iadev.duckdns.org {
    reverse_proxy 127.0.0.1:8787
}
```

Não substituir o Caddyfile inteiro, não alterar os domínios de n8n/Evolution, não abrir a porta 8787 no firewall e não reiniciar serviços sem validar a configuração. A etapa de Caddy será feita separadamente.

## Critérios de aceite

- [ ] A aba/catálogo mostra **DEV IA MEGATRON**.
- [ ] O provedor é independente e selecionável.
- [ ] A disponibilidade é limitada aos seis usuários autorizados.
- [ ] Os provedores gratuitos e particulares permanecem intactos.
- [ ] As filas e preferências individuais permanecem intactas.
- [ ] A chave do Gateway fica exclusivamente no backend.
- [ ] O estado de conexão é real, sem dados fictícios.
- [ ] Nenhuma alteração foi feita no Supabase por suposição.
- [ ] A integração fica preparada para o domínio HTTPS, mas não é declarada operacional até a etapa do Caddy.
