# Nexus IA — V42: 6 usuários (você + até 5 membros isolados)

## Antes de usar (uma vez)
1. RODAR O SQL: supabase/migrations/20261222210000_nexus_v42_membros.sql
   (Lovable → Cloud → SQL, ou peça ao agente do Lovable para aplicar essa migração).
   Sem ele, a tela Membros mostra o aviso e nada muda para você.
2. CONFIRA o segredo NEXUS_GATEWAY_TOKEN no servidor (16+ caracteres). As rotas públicas da API
   (/api/public/v1/...) agora FECHAM quando ele falta (antes ficavam abertas para qualquer um).
3. (Recomendado) crie o segredo NEXUS_VAULT_KEY (32+ caracteres aleatórios) antes de os membros
   cadastrarem chaves. Sem ele o cofre funciona com uma chave derivada do servidor.
4. Supabase → Authentication → URL Configuration: coloque em Redirect URLs
   https://intelligent-ai-router.lovable.app/auth  (o link do convite volta para lá).
   O e-mail padrão do Supabase manda poucos e-mails por hora: para convites com folga, ligue um SMTP.
5. Segurança (fora da V42): na tabela providers, a linha do fal.ai tem uma CHAVE REAL no campo
   secret_name. Gere outra chave no fal.ai, cancele essa e guarde a nova como segredo.

## O que muda
- Funções → Membros (só você): convidar por e-mail (até 5), escolher o que cada um usa, IAs da extensão
  com limite diário, ver projetos e conversas de cada um (só leitura), desativar ou remover, e a fila
  "Para aprovar" das peças que os projetos deles aprenderam.
- Funções → Minha conta (membro): chaves de IA com passo a passo (gratuitas primeiro; testa antes de
  guardar), e a máquina do GitHub dele com passo a passo (a Nexus instala o workflow sozinha).
- Membro vê no menu e no chat só o que você liberou; o servidor recusa o resto.
- Isolamento: conversas, projetos, chaves e uso são do dono. Ninguém vê o de outro; você vê tudo.
- MEMBRO NÃO USA NADA DA SUA CONTA. A IA dele usa só as chaves DELE (a lista de IAs aparece, cada uma
  com passo a passo para ele criar a conta gratuita e a chave). Os gratuitos SEM chave (OVH, Kilo, LLM7)
  já vêm ligados na conta de cada membro (não usam conta de ninguém). A sua Cloudflare (busca por
  significado) e as suas chaves de busca na web (Tavily, Brave, Jina) NÃO são usadas por membro: a busca dele cai em DuckDuckGo/Wikipedia e a busca
  na Biblioteca vira busca por palavras.
- A ÚNICA coisa compartilhada entre os 6 é a extensão: "IAs da extensão" só aceita contas da extensão
  (provedores ext-…). Até ela ser instalada, a lista aparece vazia com o aviso.
  Chave do membro que falha NUNCA rebaixa os seus provedores.
- Projetos do membro rodam no GitHub DELE, com as IAs DELE, e usam por baixo dos panos o seu kit,
  estudos e skills (são arquivos de conhecimento, não conta), sem ele ver nada disso. Lições e peças dos projetos dele não entram
  sozinhas: as peças vão para "Para aprovar".
- Membro com "IAs por API" cria a chave dele (só chat, até 3 chaves, 30/min) e usa
  /api/public/v1/chat/completions com as IAs dele.
- Convite: a pessoa recebe e-mail, confirma e cria a senha. "Esqueci a senha" na tela de entrada.
- Correções de segurança: convidado como admin só vira admin depois de confirmar o e-mail; 12 rotas
  públicas fecham sem o token; acompanhar/refazer projeto agora confere o dono.

## Funções que ainda não dá para liberar (aparecem como "em breve")
3D, Security Lab, Imagem/voz/vídeo, Filmes, Design Studio e Agentes usam contas e máquinas suas;
cada uma precisa ser adaptada para rodar com a chave do membro antes de você poder liberar.

## Importante saber
- O motor de construção (tools/nexus-build) roda no GitHub do membro, então ele consegue ver esse
  código lá (não vê o resto da Nexus, nem chaves). Se isso incomodar, não libere "Criar projeto".
