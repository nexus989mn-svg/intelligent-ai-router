// Time do Puter: as IAs boas que o Puter oferece, cada uma no que faz melhor.
//  - design: plano, visual, textos (Claude)
//  - logic: código, dados, correção de build (Codex)
//  - review: revisão, segunda opinião, conferência (Gemini)
//  - vision: enxergar imagem e vídeo (Gemini)
//  - reserve: reservas (DeepSeek, Grok, Qwen…)
// A lista vem do próprio Puter (modelos novos entram sozinhos) e cai num padrão se não responder.
// Sem cota no mês (erro 402), o gateway já marca o Puter como "sem crédito" e a Nexus segue com os outros.
export type PuterRole = "design" | "logic" | "review" | "vision" | "reserve";
export type Target = { provider_slug: string; model_id: string };

const PREFS: Record<PuterRole, RegExp[]> = {
  design: [/claude-(opus|sonnet)/i, /gemini-[\d.]+-pro|gemini-4-(carbon|argon)/i, /gpt-5(\.\d+)?$/i],
  logic: [/codex(?!-mini)/i, /claude-(sonnet|opus)/i, /deepseek.*(coder|v\d|r\d)/i],
  review: [/gemini-4-(carbon|argon|neon)|gemini-[\d.]+-pro/i, /grok-\d/i, /deepseek.*r\d|deepseek-reasoner/i, /claude-sonnet/i],
  vision: [/gemini-[\d.]+-(flash|pro)(?!-lite|-image)|gemini-4/i, /gpt-5(\.\d+)?(-mini)?$/i, /claude-sonnet/i],
  reserve: [/deepseek/i, /grok/i, /qwen/i, /kimi|moonshot/i, /glm/i],
};
const SKIP = /image|tts|audio|embed|transcri|realtime|search|robotics|preview-0|exp$|lite|nano|guard|moderation/i;

export const DEFAULT_TEAM: Record<PuterRole, string[]> = {
  design: ["claude-sonnet-5", "claude-sonnet-4-6"],
  logic: ["openai/gpt-5.3-codex", "openai/gpt-5.1-codex-max", "claude-sonnet-5"],
  review: ["google/gemini-3.1-pro-preview", "google/gemini-2.5-pro"],
  vision: ["google/gemini-2.5-flash", "google/gemini-2.5-pro"],
  reserve: [],
};

/** Número de versão para escolher o mais novo (gemini-3.1-pro > gemini-2.5-pro). */
export function versionOf(id: string) {
  const nums = (id.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => n < 100);
  return nums.length ? nums[0]! * 1000 + (nums[1] ?? 0) : 0;
}

/** Monta o time a partir da lista de modelos do Puter: até 3 por papel, do mais novo para o mais velho. */
export function pickTeam(models: string[]): Record<PuterRole, string[]> {
  const ids = [...new Set(models)].filter((m) => !SKIP.test(m));
  const team = {} as Record<PuterRole, string[]>;
  for (const role of Object.keys(PREFS) as PuterRole[]) {
    const out: string[] = [];
    for (const re of PREFS[role]) {
      const hit = ids.filter((m) => re.test(m)).sort((a, b) => versionOf(b) - versionOf(a));
      for (const h of hit.slice(0, role === "reserve" ? 1 : 2)) if (!out.includes(h)) out.push(h);
      if (out.length >= 3) break;
    }
    team[role] = out.length ? out.slice(0, 3) : DEFAULT_TEAM[role];
  }
  return team;
}

let cache: { at: number; team: Record<PuterRole, string[]>; auto: Record<PuterRole, string[]>; models: string[]; live: boolean } | null = null;
let settingsCache: { at: number; v: PuterSettings } | null = null;

export type PuterSettings = { enabled: boolean; roles: Partial<Record<PuterRole, string[]>> };
export const SETTINGS_KEY = "puter_team";

/** Escolhas do dono na aba "Time do Puter" (mq_settings). */
export async function puterSettings(admin: any, fresh = false): Promise<PuterSettings> {
  if (!fresh && settingsCache && Date.now() - settingsCache.at < 60_000) return settingsCache.v;
  let v: PuterSettings = { enabled: true, roles: {} };
  try {
    const { data } = await admin.from("mq_settings").select("value").eq("key", SETTINGS_KEY).maybeSingle();
    if (data?.value) v = { enabled: data.value.enabled !== false, roles: data.value.roles ?? {} };
  } catch {
    /* padrão */
  }
  settingsCache = { at: Date.now(), v };
  return v;
}
export function resetPuterCache() {
  cache = null;
  settingsCache = null;
  tokenCache = null;
  quotaCache = null;
}

async function puterProvider(admin: any) {
  const { data } = await admin.from("providers").select("base_url, secret_name, status, last_error_at, enabled").eq("slug", "puter").maybeSingle();
  return data as { base_url: string; secret_name: string; status: string; last_error_at: string | null; enabled: boolean } | null;
}

let tokenCache: { at: number; token: string | null } | null = null;
export const ACCOUNT_KEY = "puter_account";

/** Chave do Puter: o secret PUTER_API_KEY ou o token da conta conectada na aba "Time do Puter". */
export async function ensurePuterToken(admin: any): Promise<string | null> {
  if (process.env.PUTER_API_KEY) return process.env.PUTER_API_KEY;
  if (tokenCache && Date.now() - tokenCache.at < 60_000) return tokenCache.token;
  let token: string | null = null;
  try {
    const { data } = await admin.from("mq_settings").select("value").eq("key", ACCOUNT_KEY).maybeSingle();
    token = typeof data?.value?.token === "string" ? data.value.token : null;
  } catch {
    token = null;
  }
  (globalThis as any).__nexusPuterToken = token ?? undefined;
  tokenCache = { at: Date.now(), token };
  return token;
}

export async function puterTeam(admin: any) {
  if (cache && Date.now() - cache.at < 6 * 3600_000) return withOverrides(admin, cache);
  let team = DEFAULT_TEAM;
  let live = false;
  let models: string[] = [];
  try {
    const key = await ensurePuterToken(admin);
    if (key) {
      const { puterModelIds } = await import("./puter-media.server");
      const ids = await puterModelIds(key);
      if (ids.length) {
        team = pickTeam(ids);
        models = [...new Set<string>(ids)].sort();
        live = true;
      }
    }
  } catch {
    /* fica o padrão */
  }
  cache = { at: Date.now(), team, auto: team, models, live };
  return withOverrides(admin, cache);
}

async function withOverrides(admin: any, c: NonNullable<typeof cache>) {
  const st = await puterSettings(admin);
  const team = { ...c.auto };
  for (const role of Object.keys(team) as PuterRole[]) {
    const o = st.roles[role];
    if (Array.isArray(o) && o.length) team[role] = o.slice(0, 3);
  }
  return { ...c, team, enabled: st.enabled };
}

let quotaCache: { at: number; ok: boolean; remainingUsd: number | null } | null = null;
export function resetQuotaCache() {
  quotaCache = null;
}
/** Cota do mês no Puter (só para mostrar na tela; não bloqueia o uso desde a V36). */
export async function puterQuota(admin: any) {
  if (quotaCache && Date.now() - quotaCache.at < 30 * 60_000) return quotaCache;
  let ok = true;
  let remainingUsd: number | null = null;
  try {
    const token = await ensurePuterToken(admin);
    if (token) {
      const r = await fetch("https://api.puter.com/metering/usage", { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) {
        const u = parsePuterUsage(await r.json());
        if (u) {
          remainingUsd = u.remainingUsd;
          ok = u.remainingUsd >= 0.002; // menos que isso não paga nem uma resposta
        }
      }
    }
  } catch {
    /* sem leitura da cota: segue tentando (o 402 do Puter também pausa) */
  }
  quotaCache = { at: Date.now(), ok, remainingUsd };
  return quotaCache;
}

/** Destinos no Puter para um papel. Vazio se não há chave, se o Puter está desligado ou sem cota no mês. */
export async function puterTargets(admin: any, role: PuterRole): Promise<Target[]> {
  if (!(await ensurePuterToken(admin))) return [];
  if (!(await puterSettings(admin)).enabled) return [];
  // V36: a leitura de cota do Puter mostrava "zerado" mas o Puter seguia respondendo. Não bloqueia mais por ela:
  // tenta o Puter e só pausa quando o próprio Puter recusa por crédito (o gateway marca "no_credit" por 6 h).
  try {
    const p = await puterProvider(admin);
    if (p && p.enabled === false) return [];
    if (p?.status === "no_credit" && p.last_error_at && Date.now() - new Date(p.last_error_at).getTime() < 6 * 3600_000) return [];
  } catch {
    /* segue */
  }
  const { team } = await puterTeam(admin);
  return team[role].map((model_id) => ({ provider_slug: "puter", model_id }));
}

/** Lê o MonthlyUsage do Puter (allowanceInfo + usage por API), em microcentavos. */
export function parsePuterUsage(j: any) {
  const a = j?.allowanceInfo ?? j?.allowance_info;
  const allowance = Number(a?.monthUsageAllowance ?? a?.month_usage_allowance);
  const remaining = Number(a?.remaining);
  if (!Number.isFinite(allowance) || allowance <= 0 || !Number.isFinite(remaining)) return null;
  const used = Math.max(0, allowance - remaining);
  const byApi = Object.entries((j?.usage ?? {}) as Record<string, any>)
    .map(([name, v]) => ({ name, cost: Number(v?.cost ?? 0), count: Number(v?.count ?? 0) }))
    .filter((x) => x.cost > 0)
    .sort((x, y) => y.cost - x.cost)
    .slice(0, 12);
  const now = new Date();
  const renews = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  return {
    allowanceUsd: allowance / 100_000_000,
    usedUsd: used / 100_000_000,
    remainingUsd: Math.max(0, remaining) / 100_000_000,
    percent: Math.min(100, Math.round((used / allowance) * 1000) / 10),
    byApi: byApi.map((x) => ({ ...x, usd: x.cost / 100_000_000 })),
    renewsAt: renews,
  };
}
