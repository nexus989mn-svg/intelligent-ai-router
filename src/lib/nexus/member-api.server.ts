// V44 — chave do membro (nxk_…) nas APIs de IA: a chamada roda no painel DELE (fila, chaves, registros).
// Aceita "Authorization: Bearer nxk_…" (OpenAI, VS Code, n8n) ou "x-api-key: nxk_…" (formato Claude).
import type { GatewayAccess } from "./access.server";

export type KeyScope = null | { error: { status: number; message: string } } | { access: GatewayAccess | null; ownerId: string | null };

export function memberKeyOf(request: Request): string | null {
  const bearer = /^Bearer\s+(nxk_\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const xkey = request.headers.get("x-api-key") ?? "";
  return bearer ?? (/^nxk_\S+$/.test(xkey) ? xkey : null);
}

/** null = não é chave nxk (segue a checagem antiga do token geral). */
export async function memberKeyScope(request: Request): Promise<KeyScope> {
  const key = memberKeyOf(request);
  if (!key) return null;
  const { apiAuth } = await import("./api/keys.server");
  const caller = await apiAuth(new Request(request.url, { headers: { authorization: `Bearer ${key}` } }), "chat");
  if (caller instanceof Response) {
    const body: any = await caller.json().catch(() => ({}));
    return { error: { status: caller.status, message: body?.error?.message ?? "Chave inválida" } };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { gatewayAccessForOwner } = await import("./access.server");
  const own = await gatewayAccessForOwner(supabaseAdmin as any, caller.ownerId ?? null);
  if (own.isAdmin) return { access: null, ownerId: caller.ownerId };
  // V44: API é de todo membro ativo (a chave já vem pronta no painel dele)
  if (!own.member?.active) return { error: { status: 403, message: "Conta desativada pelo administrador." } };
  return { access: own.access, ownerId: caller.ownerId };
}

/** Cria a chave de API do painel do membro e guarda cifrada (ele vê de novo na aba API). */
export async function createMemberKey(d: any, userId: string): Promise<string> {
  const { newApiKey, sha256 } = await import("./api/keys.server");
  const { seal, last4, bindOf } = await import("./vault.server");
  const k = newApiKey();
  const { data: row, error } = await d
    .from("nexus_api_keys")
    .insert({ name: "Chave do painel", prefix: k.prefix, key_hash: await sha256(k.key), signing_secret: k.secret, scopes: ["chat"], rate_per_min: 120, owner_id: userId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await d.from("nexus_user_secrets").upsert(
    { user_id: userId, kind: "api", slug: "default", cipher: await seal(k.key, bindOf(userId, "api", "default")), last4: last4(k.key), label: row.id, updated_at: new Date().toISOString() },
    { onConflict: "user_id,kind,slug" },
  );
  if (e2) {
    // sem a V44 (cofre não aceita "api"): não deixa uma chave órfã
    await d.from("nexus_api_keys").delete().eq("id", row.id);
    throw new Error(/kind/.test(e2.message) ? "Rode o SQL da V44 primeiro." : e2.message);
  }
  return k.key;
}

/** Garante que o membro já tem a chave pronta (chamado quando ele entra). Nunca quebra a entrada. */
export async function ensureMemberKey(d: any, userId: string) {
  try {
    const { data } = await d.from("nexus_user_secrets").select("slug").eq("user_id", userId).eq("kind", "api").eq("slug", "default").maybeSingle();
    if (!data) await createMemberKey(d, userId);
  } catch {
    /* sem a V44 ainda */
  }
}
