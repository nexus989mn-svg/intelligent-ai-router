// Painel de segurança: convites, registro de alterações e estado das proteções.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

export const securityStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    return {
      gatewayToken: Boolean(process.env.NEXUS_GATEWAY_TOKEN),
      runnerToken: Boolean(process.env.NEXUS_RUNNER_TOKEN),
      executorKey: Boolean(process.env.EXECUTOR_API_KEY),
      rateLimitPerMin: Number(process.env.NEXUS_RATE_LIMIT_PER_MIN || 600),
      aal: (context as any).claims?.aal ?? "aal1",
    };
  });

export const securityListAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await (context.supabase as any)
      .from("admin_audit_log")
      .select("id, action, details, ip, user_agent, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return { rows: [], error: error.message };
    return { rows: data ?? [], error: null };
  });

export const securityListInvites = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await (context.supabase as any)
      .from("nexus_allowed_emails")
      .select("email, is_admin, note, created_at")
      .order("created_at", { ascending: true });
    if (error) return { rows: [], error: error.message };
    return { rows: data ?? [], error: null };
  });

export const securityAddInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        email: z.string().email().max(200),
        isAdmin: z.boolean().default(false),
        note: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await (context.supabase as any)
      .from("nexus_allowed_emails")
      .upsert({ email: data.email.toLowerCase(), is_admin: data.isAdmin, note: data.note ?? null });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const securityRemoveInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().email() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { count } = await (context.supabase as any)
      .from("nexus_allowed_emails")
      .select("email", { count: "exact", head: true })
      .eq("is_admin", true);
    const { data: row } = await (context.supabase as any)
      .from("nexus_allowed_emails")
      .select("is_admin")
      .eq("email", data.email.toLowerCase())
      .maybeSingle();
    if (row?.is_admin && (count ?? 0) <= 1)
      throw new Error("Não é possível remover o último administrador");
    const { error } = await (context.supabase as any)
      .from("nexus_allowed_emails")
      .delete()
      .eq("email", data.email.toLowerCase());
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Chamado depois de ativar/desativar o 2FA para a checagem do servidor valer na hora. */
export const securityRefreshMfa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { forgetMfaCache } = await import("./security.server");
    forgetMfaCache(context.userId);
    return { ok: true };
  });
