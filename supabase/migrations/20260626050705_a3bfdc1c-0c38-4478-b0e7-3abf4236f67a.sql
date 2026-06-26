
-- 1) Remove broad authenticated read on providers
DROP POLICY IF EXISTS providers_authenticated_read ON public.providers;

-- 2) Replace permissive admin ALL policy on user_roles with read-only admin policy.
--    No INSERT/UPDATE/DELETE policies => writes blocked for all non-service_role.
DROP POLICY IF EXISTS user_roles_admin_all ON public.user_roles;
-- user_roles_admin_select and user_roles_self_select already exist for reads.

-- 3) Harden has_role: callers may only check their own roles.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _user_id IS DISTINCT FROM auth.uid() THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
END;
$$;
