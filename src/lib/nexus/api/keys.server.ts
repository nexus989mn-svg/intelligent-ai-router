// Chaves da API por sistema: cada sistema tem a sua chave, com funções liberadas, limite por minuto e
// segredo para assinar o retorno (callback). O token geral (NEXUS_GATEWAY_TOKEN) continua valendo para tudo.
import type { ApiScope } from "./catalog";
export { API_SCOPES, type ApiScope } from "./catalog";

export type ApiCaller = { keyId: string | null; ownerId: string | null; secret: string; name: string };

const enc = new TextEncoder();
export async function sha256(text: string) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const randHex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

export function newApiKey() {
  const key = `nxk_${randHex(24)}`;
  return { key, prefix: key.slice(0, 12), secret: `nxs_${randHex(24)}` };
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};
export function apiJson(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...headers } });
}
export const apiError = (message: string, status: number) => apiJson({ error: { message } }, status);

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Dono para o token geral: o primeiro admin (precisa existir alguém para "assinar" o que for criado). */
async function firstAdmin(admin: any): Promise<string | null> {
  const { data } = await admin.from("user_roles").select("user_id").eq("role", "admin").limit(1).maybeSingle();
  return data?.user_id ?? null;
}

/** Confere a chave e o limite. Devolve quem chamou ou a resposta de erro pronta. */
export async function apiAuth(request: Request, scope: ApiScope): Promise<ApiCaller | Response> {
  const h = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/.exec(h);
  if (!m) return apiError("Falta o cabeçalho Authorization: Bearer <chave>", 401);
  const token = m[1]!;
  const admin = await db();
  const gateway = process.env.NEXUS_GATEWAY_TOKEN ?? "";
  if (gateway.length >= 16 && sameText(token, gateway))
    return { keyId: null, ownerId: await firstAdmin(admin), secret: gateway, name: "token geral" };
  if (!/^nxk_[0-9a-f]{48}$/.test(token)) return apiError("Chave inválida", 401);
  const { data: key, error } = await admin
    .from("nexus_api_keys")
    .select("id, name, scopes, rate_per_min, owner_id, signing_secret, revoked_at")
    .eq("key_hash", await sha256(token))
    .maybeSingle();
  if (error && /schema cache|does not exist|42P01|PGRST205/i.test(`${error.code} ${error.message}`))
    return apiError("Chaves por sistema ainda não ativadas (rode o SQL da V22).", 503);
  if (!key || key.revoked_at) return apiError("Chave inválida ou cancelada", 401);
  if (!(key.scopes as string[]).includes(scope)) return apiError(`Esta chave não tem acesso a "${scope}".`, 403);
  const { data: hits } = await admin.rpc("nexus_api_hit", { _key: key.id });
  if (Number(hits) > key.rate_per_min)
    return apiJson({ error: { message: `Limite de ${key.rate_per_min} chamadas por minuto.` } }, 429, { "Retry-After": "60" });
  return { keyId: key.id, ownerId: key.owner_id, secret: key.signing_secret, name: key.name };
}

/** Assinatura do retorno: HMAC-SHA256 do corpo com o segredo da chave (ou o token geral). */
export async function signBody(body: string, secret: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(body));
  return `sha256=${[...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Segredo de assinatura de quem pediu o trabalho. */
export async function secretFor(keyId: string | null) {
  if (!keyId) return process.env.NEXUS_GATEWAY_TOKEN ?? "";
  const { data } = await (await db()).from("nexus_api_keys").select("signing_secret").eq("id", keyId).maybeSingle();
  return (data?.signing_secret as string) ?? "";
}

/** Entrega o resultado no callback, assinado. Sem aviso no meio do caminho. */
export async function deliverSigned(url: string, payload: Record<string, unknown>, keyId: string | null) {
  try {
    const body = JSON.stringify(payload);
    const secret = await secretFor(keyId);
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(secret ? { "X-Nexus-Signature": await signBody(body, secret) } : {}) },
      body,
    });
  } catch {
    /* o resultado continua disponível em GET /v1/jobs/{id} */
  }
}

/** Callback aceito: http(s) público. */
export async function checkCallback(raw: unknown) {
  if (raw == null || raw === "") return { url: null as string | null };
  const { safeCallbackUrl } = await import("../gh-jobs.server");
  const url = safeCallbackUrl(raw);
  return url ? { url } : { error: "callback_url inválido (use http/https público)" };
}

/** Avisa o sistema que pediu (se pediu pela API com callback). Chamado quando um trabalho termina. */
export async function notifyApiJob(job: { id: string; kind: string; meta: any }, payload: Record<string, unknown>) {
  const url = job.meta?.api?.callback_url;
  if (!url) return;
  await deliverSigned(url, { id: job.id, kind: job.kind, ...payload }, job.meta?.api?.key_id ?? null);
}
