# Lovable: leia e execute

O banco ainda NÃO tem as tabelas da v2. O app mostra o erro
"Could not find the table 'public.nexus_conversations' in the schema cache".

Tarefa para o Lovable:
1. Aplicar no banco a migração `supabase/migrations/20261213010000_nexus_v2_upgrade.sql`
   exatamente como está (não reescrever, não alterar código do app).
2. Ela cria: nexus_conversations, nexus_messages, nexus_skills, nexus_agents,
   admin_audit_log, nexus_allowed_emails (+ funções e triggers). É idempotente.
3. Ela mantém os usuários atuais com acesso e só bloqueia cadastros novos.
4. Depois de aplicar, remover a seção "PENDENTE" do AGENTS.md e apagar este arquivo.

