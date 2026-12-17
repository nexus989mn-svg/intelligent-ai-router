// Consumo e créditos a partir dos registros de chamadas (puro, testável).

export interface UsageLog {
  ts: string;
  provider_slug: string | null;
  model: string | null;
  success: boolean;
  latency_ms: number | null;
  est_tokens: number | null;
  switch_reason?: string | null;
  error?: string | null;
  status?: string | null;
}

export type CreditState = "ok" | "sem_credito" | "sem_chave" | "limite" | "erro" | "sem_uso";

export function creditState(
  status: string | null | undefined,
  lastError?: string | null,
): CreditState {
  const s = String(status ?? "");
  const e = String(lastError ?? "");
  if (s === "no_credit" || /insufficient|credit|balance|billing|payment|402/i.test(e))
    return "sem_credito";
  if (/missing|401|403|unauthor|invalid.*key|jwt/i.test(e) && s !== "active") return "sem_chave";
  if (s === "rate_limited" || /429|rate.?limit|quota/i.test(e)) return "limite";
  if (s === "error") return "erro";
  if (s === "active") return "ok";
  return "sem_uso";
}

export function summarizeUsage(
  logs: UsageLog[],
  providers: { slug: string; name: string; status: string | null; last_error: string | null }[],
) {
  type Row = {
    provider_slug: string;
    model: string;
    requests: number;
    ok: number;
    fail: number;
    tokens: number;
    latencySum: number;
    latencyN: number;
  };
  const by = new Map<string, Row>();
  const reasons = new Map<string, number>();
  let total = 0;
  let okTotal = 0;
  let tokens = 0;
  for (const l of logs) {
    const slug = l.provider_slug || "?";
    const model = l.model || "—";
    const k = `${slug}|${model}`;
    let r = by.get(k);
    if (!r) {
      r = {
        provider_slug: slug,
        model,
        requests: 0,
        ok: 0,
        fail: 0,
        tokens: 0,
        latencySum: 0,
        latencyN: 0,
      };
      by.set(k, r);
    }
    r.requests++;
    total++;
    if (l.success) {
      r.ok++;
      okTotal++;
    } else {
      r.fail++;
      const why = classifyError(l.switch_reason, l.error);
      reasons.set(why, (reasons.get(why) ?? 0) + 1);
    }
    const t = Number(l.est_tokens ?? 0) || 0;
    r.tokens += t;
    tokens += t;
    if (l.latency_ms) {
      r.latencySum += l.latency_ms;
      r.latencyN++;
    }
  }
  const models = [...by.values()]
    .map((r) => ({
      provider_slug: r.provider_slug,
      model: r.model,
      requests: r.requests,
      ok: r.ok,
      fail: r.fail,
      tokens: r.tokens,
      avgMs: r.latencyN ? Math.round(r.latencySum / r.latencyN) : null,
    }))
    .sort((a, b) => b.requests - a.requests);
  const credits = providers.map((p) => ({
    slug: p.slug,
    name: p.name,
    state: creditState(p.status, p.last_error),
    last_error: p.last_error,
  }));
  return {
    total,
    ok: okTotal,
    fail: total - okTotal,
    estTokens: tokens,
    models: models.slice(0, 60),
    reasons: [...reasons.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
    credits,
  };
}

export function classifyError(reason?: string | null, error?: string | null): string {
  const s = `${reason ?? ""} ${error ?? ""}`.toLowerCase();
  if (/no_credit|insufficient|credit|balance|billing|402/.test(s)) return "Sem crédito";
  if (/zerogpu|gpu quota|runs limit/.test(s)) return "Cota de GPU (Hugging Face)";
  if (/rate|429|quota|limit/.test(s)) return "Limite de uso";
  if (/auth|401|403|missing|key|jwt/.test(s)) return "Chave / autenticação";
  if (/timeout|abort|tempo/.test(s)) return "Demorou demais";
  if (/model|not found|404/.test(s)) return "Modelo indisponível";
  return "Outro erro";
}
