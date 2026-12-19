CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email) VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;

  IF NEW.email = 'nexus989mn@gmail.com' AND NEW.email_confirmed_at IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.nexus_grant_invited_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.nexus_allowed_emails a
    WHERE a.email = lower(NEW.email) AND a.is_admin
  ) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS nexus_grant_invited_admin ON auth.users;
CREATE TRIGGER nexus_grant_invited_admin
AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.nexus_grant_invited_admin();

CREATE OR REPLACE FUNCTION public.nexus_revoke_removed_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.is_admin AND (
    TG_OP = 'DELETE' OR NEW.is_admin IS DISTINCT FROM true OR NEW.email IS DISTINCT FROM OLD.email
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_roles r
      JOIN auth.users u ON u.id = r.user_id
      WHERE r.role = 'admin' AND lower(u.email) <> lower(OLD.email)
    ) THEN
      RAISE EXCEPTION 'Não é possível remover o último administrador ativo';
    END IF;

    DELETE FROM public.user_roles r
    USING auth.users u
    WHERE r.user_id = u.id
      AND r.role = 'admin'
      AND lower(u.email) = lower(OLD.email)
      AND NOT EXISTS (
        SELECT 1 FROM public.nexus_allowed_emails a
        WHERE a.email = lower(OLD.email) AND a.is_admin
      );
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$function$;

DROP TRIGGER IF EXISTS nexus_revoke_removed_invite ON public.nexus_allowed_emails;
CREATE TRIGGER nexus_revoke_removed_invite
AFTER DELETE OR UPDATE OF email, is_admin ON public.nexus_allowed_emails
FOR EACH ROW EXECUTE FUNCTION public.nexus_revoke_removed_invite();

DELETE FROM public.user_roles r
USING auth.users u
WHERE r.user_id = u.id
  AND r.role = 'admin'
  AND u.email_confirmed_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.nexus_allowed_emails a
    WHERE a.email = lower(u.email) AND a.is_admin
  );

REVOKE EXECUTE ON FUNCTION public.nexus_grant_invited_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.nexus_revoke_removed_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nexus_grant_invited_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.nexus_revoke_removed_invite() TO authenticated, service_role;