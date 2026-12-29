# DEV.AI — provedor nativo da NEXUS

A DEV.AI foi adicionada como provedor da fila principal, sem substituir os provedores existentes.

## Autorização por IP

O portal DEV.AI não fornece um token para copiar e cadastrar manualmente. A integração consulta o endpoint de provisionamento no servidor e solicita as credenciais/modelos usando o IP público de saída do host da NEXUS.

**Importante para Render:** o IP autorizado no navegador/computador do usuário não é o IP de saída do Render. O servidor hospedado precisa ter seu próprio IP de saída autorizado no portal DEV.AI. Se o Render responder 401/403, a autorização do IP do servidor ainda não foi liberada.

A NEXUS não armazena a chave temporária no banco nem a envia ao navegador. Ela é obtida no servidor durante a chamada ao provedor.

## Ativação

1. Aplique a migration `20261228010000_add_devai_provider.sql` no Supabase da NEXUS.
2. Autorize no portal DEV.AI o IP público de saída do host onde a NEXUS está executando.
3. Ative o provedor DEV.AI no painel administrativo.
4. Faça uma chamada de teste.

O endpoint de provisionamento precisa devolver credencial, URL base e lista de modelos. Se o formato da resposta do portal mudar, a integração deve ser ajustada ao contrato oficial; não cadastre token manual inexistente.
