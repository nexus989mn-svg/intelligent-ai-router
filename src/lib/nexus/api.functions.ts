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
    await ensureAdmin(context);
    const { data, error } = await (await db())
      .from("nexus_api_keys")
      .select("id, name, prefix, scopes, rate_per_min, uses, last_used_at, revoked_at, created_at")
      .order("created_at", { ascending: false });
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
    await ensureAdmin(context);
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
    await ensureAdmin(context);
    const patch: Record<string, unknown> = {};
    if (data.revoke) patch.revoked_at = new Date().toISOString();
    if (data.scopes) patch.scopes = data.scopes;
    if (data.ratePerMin) patch.rate_per_min = data.ratePerMin;
    const { error } = await (await db()).from("nexus_api_keys").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
