CREATE OR REPLACE FUNCTION public.executor_is_member(_company uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.executor_company_users m
    WHERE m.company_id = _company AND m.user_id = auth.uid()
  );
$$;
REVOKE EXECUTE ON FUNCTION public.executor_is_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.executor_is_member(uuid) TO authenticated;