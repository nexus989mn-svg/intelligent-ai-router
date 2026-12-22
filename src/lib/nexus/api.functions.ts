// Aba "API": chaves por sistema (criar, ver uso, cancelar).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { API_SCOPES } from "./api/catalog";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
const missing = (e: any) => Boolean(e) && /schema cache|does not exist|PGRST205|42P01|PGRST202/i.test(`${e.code} ${e.message}`);

export const apiKeysList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // V42: membro com "IAs por API" vê só as chaves dele
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "api");
    let q = (await db())
      .from("nexus_api_keys")
      .select("id, name, prefix, scopes, rate_per_min, uses, last_used_at, revoked_at, created_at")
      .order("created_at", { ascending: false });
    if (!acc.isAdmin) q = q.eq("owner_id", acc.userId);
    const { data, error } = await q;
    if (error) return { keys: [], needsSql: missing(error), error: missing(error) ? null : error.message, gateway: Boolean(process.env.NEXUS_GATEWAY_TOKEN) };
    return { keys: data ?? [], needsSql: false, error: null, gateway: Boolean(process.env.NEXUS_GATEWAY_TOKEN) };
  });

/** Cria a chave. Ela e o segredo de assinatura aparecem UMA vez; a Nexus guarda só o hash da chave. */
export const apiKeyCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(80),
        scopes: z.array(z.enum(API_SCOPES)).min(1),
        ratePerMin: z.number().int().min(1).max(2000).default(60),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "api");
    // membro: só chat (as outras APIs usam recursos do admin) e no máximo 3 chaves ativas, 30 por minuto
    if (!acc.isAdmin) {
      data.scopes = data.scopes.filter((s) => s === "chat");
      if (!data.scopes.length) data.scopes = ["chat"];
      data.ratePerMin = Math.min(data.ratePerMin, 30);
      const { count } = await (await db()).from("nexus_api_keys").select("id", { count: "exact", head: true }).eq("owner_id", acc.userId).is("revoked_at", null);
      if ((count ?? 0) >= 3) throw new Error("Limite de 3 chaves ativas. Cancele uma para criar outra.");
    }
    const { newApiKey, sha256 } = await import("./api/keys.server");
    const k = newApiKey();
    const { error } = await (await db()).from("nexus_api_keys").insert({
      name: data.name,
      prefix: k.prefix,
      key_hash: await sha256(k.key),
      signing_secret: k.secret,
      scopes: data.scopes,
      rate_per_min: data.ratePerMin,
      owner_id: (context as any).userId,
    });
    if (error) throw new Error(missing(error) ? "Rode o SQL da V22 (supabase-v22-api-keys.sql) primeiro." : error.message);
    return { key: k.key, secret: k.secret };
  });

export const apiKeyUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        revoke: z.boolean().optional(),
        scopes: z.array(z.enum(API_SCOPES)).min(1).optional(),
        ratePerMin: z.number().int().min(1).max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "api");
    const patch: Record<string, unknown> = {};
    if (data.revoke) patch.revoked_at = new Date().toISOString();
    // membro só cancela as dele (não muda permissões nem limite)
    if (acc.isAdmin && data.scopes) patch.scopes = data.scopes;
    if (acc.isAdmin && data.ratePerMin) patch.rate_per_min = data.ratePerMin;
    let q = (await db()).from("nexus_api_keys").update(patch).eq("id", data.id);
    if (!acc.isAdmin) q = q.eq("owner_id", acc.userId);
    const { error } = await q;
    if (error) throw new Error(error.message);
    return { ok: true };
  });
