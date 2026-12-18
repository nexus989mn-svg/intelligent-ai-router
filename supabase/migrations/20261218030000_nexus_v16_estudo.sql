-- V16: a Nexus estuda. Biblioteca (busca por significado) + exemplos aprendidos com o uso.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.nexus_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,              -- upload | skill
  ref TEXT NOT NULL,                 -- nome do arquivo ou slug da skill
  chunk INT NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  embedding vector(1024),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source, ref, chunk)
);
CREATE INDEX IF NOT EXISTS nexus_knowledge_emb ON public.nexus_knowledge USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS public.nexus_examples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID,
  message_id BIGINT UNIQUE,
  task TEXT NOT NULL DEFAULT 'chat',
  prompt TEXT NOT NULL,
  answer TEXT NOT NULL,
  provider_slug TEXT,
  model TEXT,
  score INT NOT NULL DEFAULT 0,      -- +1 aceita (seguiu a conversa), +2 gostei, -3 não gostei, -1 refeita
  accepted BOOLEAN NOT NULL DEFAULT false,
  vote TEXT,
  embedding vector(1024),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nexus_examples_emb ON public.nexus_examples USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS nexus_examples_task ON public.nexus_examples (task, created_at DESC);

ALTER TABLE public.nexus_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexus_examples ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.nexus_knowledge, public.nexus_examples TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nexus_knowledge, public.nexus_examples TO authenticated;
DROP POLICY IF EXISTS "knowledge_admin_all" ON public.nexus_knowledge;
CREATE POLICY "knowledge_admin_all" ON public.nexus_knowledge FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "examples_admin_all" ON public.nexus_examples;
CREATE POLICY "examples_admin_all" ON public.nexus_examples FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- busca por significado
CREATE OR REPLACE FUNCTION public.nexus_match_knowledge(q vector(1024), k INT DEFAULT 5)
RETURNS TABLE (source TEXT, ref TEXT, title TEXT, content TEXT, similarity FLOAT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT source, ref, title, content, 1 - (embedding <=> q) AS similarity
  FROM public.nexus_knowledge WHERE embedding IS NOT NULL
  ORDER BY embedding <=> q LIMIT k;
$$;
CREATE OR REPLACE FUNCTION public.nexus_match_examples(q vector(1024), k INT DEFAULT 2, min_score INT DEFAULT 1)
RETURNS TABLE (prompt TEXT, answer TEXT, score INT, similarity FLOAT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT prompt, answer, score, 1 - (embedding <=> q) AS similarity
  FROM public.nexus_examples WHERE embedding IS NOT NULL AND score >= min_score
  ORDER BY embedding <=> q LIMIT k;
$$;
-- placar: qual modelo vai melhor em cada tipo de tarefa (últimos 30 dias, mínimo 3 respostas)
CREATE OR REPLACE FUNCTION public.nexus_best_model(t TEXT)
RETURNS TABLE (provider_slug TEXT, model TEXT, avg_score FLOAT, n BIGINT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT provider_slug, model, avg(score)::float, count(*)
  FROM public.nexus_examples
  WHERE task = t AND provider_slug IS NOT NULL AND model IS NOT NULL AND created_at > now() - interval '30 days'
  GROUP BY provider_slug, model HAVING count(*) >= 3 AND avg(score) >= 0.5
  ORDER BY avg(score) DESC, count(*) DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.nexus_match_knowledge, public.nexus_match_examples, public.nexus_best_model FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nexus_match_knowledge, public.nexus_match_examples, public.nexus_best_model TO service_role, authenticated;
