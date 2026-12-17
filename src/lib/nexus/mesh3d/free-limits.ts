// Limites do ZeroGPU grátis do Hugging Face, aprendidos pelos próprios logs.
// Evita gastar a cota do dia em motores que nunca vão rodar no plano grátis
// (ex.: "requested GPU duration (360s) is larger than the maximum allowed").

export type HfErrorKind = "too_long" | "quota" | "runs_limit" | "other";

export function classifyHfError(msg: string): HfErrorKind {
  const m = String(msg ?? "");
  if (/larger than the maximum allowed/i.test(m)) return "too_long";
  if (/exceeded your (free )?ZeroGPU quota/i.test(m)) return "quota";
  if (/ZeroGPU runs limit/i.test(m)) return "runs_limit";
  return "other";
}

/** "Try again in 23:54:06" → milissegundos. */
export function retryAfterMs(msg: string): number | null {
  const t = String(msg ?? "").match(/Try again in (\d+):(\d{2}):(\d{2})/);
  if (!t) return null;
  return ((+t[1]! * 60 + +t[2]!) * 60 + +t[3]!) * 1000;
}

export type LogRow = {
  ts: string;
  provider_slug: string | null;
  model: string | null;
  error: string | null;
};

/** Chave usada no bloqueio: motor + conta ("huggingface:anonimo" → "anonimo"). */
export const pairKey = (model: string, label: string) => `${model}|${label}`;
export const labelOf = (providerSlug: string | null) =>
  String(providerSlug ?? "").replace(/^huggingface:/, "") || "?";

/**
 * Pares motor|conta bloqueados agora:
 * - too_long: o pedido passa do máximo do plano grátis → bloqueia por 24 h;
 *   se até a conta com chave passou do máximo, o motor inteiro fica bloqueado (`engine|*`).
 * - quota: bloqueia até o horário que o próprio erro informa.
 * - runs_limit (sem prazo informado): bloqueia por 30 min.
 */
export function blockedFromLogs(rows: LogRow[], now = Date.now()): Set<string> {
  const out = new Set<string>();
  for (const r of rows) {
    const model = r.model ?? "";
    if (!model) continue;
    const label = labelOf(r.provider_slug);
    const at = new Date(r.ts).getTime();
    const kind = classifyHfError(r.error ?? "");
    if (kind === "too_long") {
      if (now - at < 24 * 3600_000) {
        out.add(pairKey(model, label));
        if (label !== "anonimo") out.add(pairKey(model, "*"));
      }
    } else if (kind === "quota") {
      const wait = retryAfterMs(r.error ?? "");
      if (wait != null && at + wait > now) out.add(pairKey(model, label));
    } else if (kind === "runs_limit") {
      if (now - at < 30 * 60_000) out.add(pairKey(model, label));
    }
  }
  return out;
}

export function isBlocked(blocked: Set<string>, model: string, label: string) {
  return blocked.has(pairKey(model, "*")) || blocked.has(pairKey(model, label));
}
