# Nexus IA — V44: painel próprio de cada membro

## Antes de usar
1. Rode o SQL da V42 (se ainda não rodou): supabase/migrations/20261222210000_nexus_v42_membros.sql
2. Depois rode o da V44: supabase/migrations/20261222230000_nexus_v44_painel_membro.sql
   (pode rodar de novo sem problema; não apaga nada)

## O que o membro tem (sempre, só com os dados dele)
- Visão geral: chamadas, sucesso, tempo, tokens, fila, chave de API, projetos e conversas, últimos erros.
- Monitoramento: gráfico por hora e desempenho de cada provedor dele.
- Logs: cada chamada dele (filtro "só erros").
- Provedores: as IAs que ele pode usar, com "Validar" (testa um provedor só).
- Credenciais: as chaves dele, com passo a passo dos gratuitos.
- Fila: ele escolhe a ordem, liga/desliga e o modelo de cada provedor. A Nexus segue essa ordem.
- API: a chave já vem pronta quando ele entra. Endereço igual ao seu; a CHAVE é que leva para o painel dele.
  Passo a passo: VS Code (Continue, Cline/Roo), n8n, formato Claude e código. Abre /chat/completions,
  /messages e /models (lista só as IAs dele).
- Skills: começa com uma cópia das suas; ele liga, desliga, edita e cria as dele.
- Minha conta: GitHub dele (para criar projetos).

## Você (Membros)
- Cada aba do seu menu aparece como caixinha. Prontas para liberar agora: Chat e Criar projeto.
  As outras aparecem travadas ("em breve") até rodarem com as IAs do membro.
- "Ver painel": abre o painel do membro do jeito que ele vê (só olhar). Em Skills, "Trazer para a minha
  Nexus" copia uma skill dele para as suas.
- Seus Logs e Monitoramento continuam mostrando tudo (inclusive dos membros).

## Também nesta versão
- V42.1: o administrador nunca fica trancado fora da tela.
- Segurança: a função de cadastro do banco não pode ser executada de fora.
