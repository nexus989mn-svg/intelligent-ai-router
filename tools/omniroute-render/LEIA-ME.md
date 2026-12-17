# OmniRoute no Render grátis (com memória na Nexus)

O Render grátis dorme depois de 15 min sem uso e **apaga o disco** quando dorme.
Esta pasta sobe a imagem oficial do OmniRoute com um script (`nexus-memory.mjs`) que:

1. ao acordar, baixa da Nexus o backup da pasta de dados (contas, chaves, configurações);
2. liga o OmniRoute;
3. a cada 1 minuto, se algo mudou, manda o backup de volta para a Nexus;
4. ao desligar, salva uma última vez.

Se a Nexus não responder ao baixar o backup, o OmniRoute liga mas **não salva nada**,
para nunca apagar o backup bom com um disco vazio.

O backup fica no Storage da Nexus, bucket privado `omniroute-backup`
(`data.bin` = atual, `data.prev.bin` = anterior), criado sozinho no primeiro envio.

## Variáveis no Render (Environment)

| Nome | Valor |
| --- | --- |
| `NEXUS_URL` | endereço publicado da Nexus, ex.: `https://sua-nexus.lovable.app` |
| `OMNIROUTE_BACKUP_TOKEN` | a mesma senha longa colocada nos Secrets da Nexus |
| `INITIAL_PASSWORD` | senha para entrar no painel do OmniRoute |
| `JWT_SECRET` | texto aleatório longo (fixo) |
| `API_KEY_SECRET` | texto aleatório longo (fixo) |
| `STORAGE_ENCRYPTION_KEY` | 64 caracteres hexadecimais (fixo). Guarde: sem ela as contas salvas não abrem |
| `PORT` | `20128` |

## Limites

- Render grátis tem 512 MB de RAM; a imagem foi limitada a 320 MB de heap. Serve para uso leve
  (chat e painel). Pedidos muito grandes podem derrubar o servidor.
- Mudança feita no painel e o servidor dormindo em menos de 1 minuto: essa última mudança pode
  se perder.
