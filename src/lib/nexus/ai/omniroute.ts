// OmniRoute — gateway self-hosted compatível com OpenAI (https://github.com/diegosouzapw/OmniRoute).
// A Nexus fala com ele como um provedor a mais da fila. Ele NÃO é dependência: se estiver
// desligado ou dormindo, a fila passa para o próximo provedor normalmente.
//
// Variáveis (Secrets do Lovable):
//   NEXUS_AI_BASE_URL      endereço público do OmniRoute, ex.: https://meu-omniroute.fly.dev/v1
//   NEXUS_AI_API_KEY       chave criada no painel do OmniRoute (API Keys)
//   NEXUS_AI_DEFAULT_MODEL modelo padrão GRATUITO, ex.: auto/coding:free (sem ele, a Nexus só usa
//                          o OmniRoute pelos modelos grátis escolhidos em IA → Especialidades)

export const OMNIROUTE_SLUG = "omniroute";
export const OMNIROUTE_SECRET = "NEXUS_AI_API_KEY";

/** Garante que o endereço termina em /v1 (o OmniRoute expõe a API em /v1). */
export function normalizeOmniBase(raw: string | undefined | null): string | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  let path = url.pathname.replace(/\/+$/, "");
  if (!/\/v1$/.test(path)) path = `${path}/v1`;
  return `${url.origin}${path}`;
}

/** Endereço do painel web do OmniRoute (o mesmo servidor, sem o /v1 da API). */
export function omniDashboardUrl(baseUrl: string | null): string | null {
  if (!baseUrl) return null;
  return baseUrl.replace(/\/v1$/, "") + "/";
}

export function omniConfig(env: Record<string, string | undefined> = process.env) {
  const baseUrl = normalizeOmniBase(env.NEXUS_AI_BASE_URL);
  const hasKey = Boolean(env.NEXUS_AI_API_KEY?.trim());
  // Nunca "auto" sozinho: no OmniRoute ele pode cair em modelo pago.
  const defaultModel = env.NEXUS_AI_DEFAULT_MODEL?.trim() || "";
  const localhost = baseUrl ? /\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(baseUrl) : false;
  const missing: string[] = [];
  if (!baseUrl) missing.push("NEXUS_AI_BASE_URL");
  if (!hasKey) missing.push("NEXUS_AI_API_KEY");
  return {
    configured: missing.length === 0 && !localhost,
    baseUrl,
    hasKey,
    defaultModel,
    localhost,
    missing,
  };
}

/** Linha do provedor com o endereço e o modelo vindos das variáveis de ambiente. */
export function resolveOmniRow<
  T extends { slug: string; base_url: string; default_model: string | null },
>(p: T): T {
  if (p.slug !== OMNIROUTE_SLUG) return p;
  const cfg = omniConfig();
  return {
    ...p,
    base_url: cfg.baseUrl ?? p.base_url,
    default_model:
      p.default_model && p.default_model !== "auto" ? p.default_model : cfg.defaultModel || null,
  };
}
