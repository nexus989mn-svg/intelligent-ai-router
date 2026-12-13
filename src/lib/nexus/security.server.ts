// Segurança central da Nexus (server-only).
// - requireAdmin: papel admin + verificação em duas etapas (aal2) quando o admin já ativou o 2FA.
// - auditAdmin: registra alterações feitas no painel (tabela admin_audit_log).
// - rateLimit: limite de chamadas por minuto na API pública (melhor esforço, por instância).
import { getRequest } from "@tanstack/react-start/server";

type AdminCtx = { supabase: any; userId: string; claims?: Record<string, any> };

const mfaCache = new Map<string, { hasFactor: boolean; at: number }>();

async function userHasVerifiedFactor(userId: string): Promise<boolean> {
  const hit = mfaCache.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.hasFactor;
  let hasFactor = false;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any).auth.admin.mfa.listFactors({ userId });
    hasFactor = Boolean(data?.factors?.some((f: any) => f.status === "verified"));
  } catch {
    hasFactor = false; // sem leitura de fatores: não bloqueia (o painel continua exigindo papel admin)
  }
  mfaCache.set(userId, { hasFactor, at: Date.now() });
  return hasFactor;
}

export function forgetMfaCache(userId: string) {
  mfaCache.delete(userId);
}

function fnNameFromRequest(): string {
  try {
    const req = getRequest();
    const url = new URL(req.url);
    const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
    // IDs de server functions costumam ser base64url do caminho + export.
    try {
      const decoded = atob(last.replace(/-/g, "+").replace(/_/g, "/"));
      const m = decoded.match(/([A-Za-z0-9_]+)_createServerFn/);
      if (m) return m[1];
      if (/^[\x20-\x7e]+$/.test(decoded)) return decoded.slice(-80);
    } catch {
      /* não é base64 */
    }
    return last.slice(0, 80) || url.pathname;
  } catch {
    return "unknown";
  }
}

export async function requireAdmin(context: AdminCtx) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");

  const aal = context.claims?.aal;
  if (aal !== "aal2" && (await userHasVerifiedFactor(context.userId))) {
    throw new Error("MFA_REQUIRED: confirme o código de verificação em duas etapas");
  }

  // Auditoria automática de toda chamada que altera algo (POST).
  try {
    const req = getRequest();
    if (req?.method === "POST") {
      void auditAdmin(context.userId, fnNameFromRequest(), null);
    }
  } catch {
    /* auditoria nunca bloqueia */
  }
}

export async function auditAdmin(userId: string, action: string, details: unknown) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let ip: string | null = null;
    let ua: string | null = null;
    try {
      const req = getRequest();
      ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for");
      ua = req.headers.get("user-agent");
    } catch {
      /* fora de request */
    }
    await (supabaseAdmin as any).from("admin_audit_log").insert({
      user_id: userId,
      action: action.slice(0, 120),
      details: details ?? null,
      ip: ip?.slice(0, 80) ?? null,
      user_agent: ua?.slice(0, 300) ?? null,
    });
  } catch {
    /* tabela ausente ou falha: nunca quebra a operação */
  }
}

// ---------- Rate limit da API pública ----------
const buckets = new Map<string, { count: number; reset: number }>();

export function rateLimit(
  req: Request,
  scope: string,
  perMinute = Number(process.env.NEXUS_RATE_LIMIT_PER_MIN || 600),
): Response | null {
  if (!perMinute || perMinute <= 0) return null;
  const ip =
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "anon";
  const auth = (req.headers.get("authorization") || "").slice(-12);
  const key = `${scope}:${auth}:${ip}`;
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now > b.reset) {
    buckets.set(key, { count: 1, reset: now + 60_000 });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
    }
    return null;
  }
  b.count++;
  if (b.count <= perMinute) return null;
  const retry = Math.max(1, Math.ceil((b.reset - now) / 1000));
  return new Response(
    JSON.stringify({
      error: {
        message: "Rate limit: muitas chamadas por minuto",
        type: "rate_limit",
        retry_after: retry,
      },
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(retry),
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
