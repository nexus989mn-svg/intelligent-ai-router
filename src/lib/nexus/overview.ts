// Agregação da visão geral (puro, testável): últimas 24h de chamadas por hora, provedor, fila e motivo.

export interface LogRow {
  ts: string;
  success: boolean;
  latency_ms: number | null;
  provider_slug: string | null;
  queue: string | null;
  switch_reason: string | null;
  error?: string | null;
}

export interface ProviderLite {
  slug: string;
  name: string;
  status: string;
  enabled: boolean;
  queue_position: number;
  avg_response_ms?: number | null;
  last_error?: string | null;
}

export function reasonLabel(r: string | null | undefined) {
  const k = (r ?? "").toLowerCase();
  if (k.includes("rate")) return "Limite de uso";
  if (k.includes("credit") || k.includes("quota")) return "Sem crédito";
  if (k.includes("timeout")) return "Demorou demais";
  if (k.includes("auth")) return "Chave inválida";
  if (k.includes("unavailable") || k.includes("5")) return "Fora do ar";
  if (k.includes("bad")) return "Pedido recusado";
  return r ? r : "Outro";
}

export function buildOverview(logs: LogRow[], providers: ProviderLite[], now = Date.now()) {
  const DAY = 86_400_000;
  const recent = logs.filter((l) => now - new Date(l.ts).getTime() < DAY);
  const hourly = Array.from({ length: 24 }, (_, i) => {
    const start = now - (24 - i) * 3_600_000;
    return {
      hour: new Date(start + 3_600_000).getHours().toString().padStart(2, "0"),
      ok: 0,
      fail: 0,
    };
  });
  const byProvider = new Map<
    string,
    {
      req: number;
      ok: number;
      fail: number;
      lat: number[];
      lastError: string | null;
      lastAt: string | null;
    }
  >();
  const byQueue: Record<string, number> = {};
  const reasons: Record<string, number> = {};
  const lat: number[] = [];
  let ok = 0;
  let last1h = 0;

  for (const l of recent) {
    const age = now - new Date(l.ts).getTime();
    const idx = 23 - Math.min(23, Math.floor(age / 3_600_000));
    if (l.success) hourly[idx].ok++;
    else hourly[idx].fail++;
    if (age < 3_600_000) last1h++;
    if (l.success) ok++;
    if (l.success && l.latency_ms) lat.push(l.latency_ms);
    const slug = l.provider_slug ?? "—";
    const p = byProvider.get(slug) ?? {
      req: 0,
      ok: 0,
      fail: 0,
      lat: [],
      lastError: null,
      lastAt: null,
    };
    p.req++;
    if (l.success) {
      p.ok++;
      if (l.latency_ms) p.lat.push(l.latency_ms);
    } else {
      p.fail++;
      if (!p.lastError) p.lastError = l.error ?? l.switch_reason ?? null;
    }
    if (!p.lastAt || l.ts > p.lastAt) p.lastAt = l.ts;
    byProvider.set(slug, p);
    const q = l.queue ?? "gateway";
    byQueue[q] = (byQueue[q] ?? 0) + 1;
    if (!l.success) {
      const r = reasonLabel(l.switch_reason);
      reasons[r] = (reasons[r] ?? 0) + 1;
    }
  }

  lat.sort((a, b) => a - b);
  const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0;
  const p95 = lat.length ? lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))] : 0;

  const provMap = new Map(providers.map((p) => [p.slug, p]));
  const providerRows = [...new Set([...providers.map((p) => p.slug), ...byProvider.keys()])]
    .filter((s) => s !== "—")
    .map((slug) => {
      const meta = provMap.get(slug);
      const st = byProvider.get(slug);
      const avgMs = st?.lat.length
        ? Math.round(st.lat.reduce((a, b) => a + b, 0) / st.lat.length)
        : (meta?.avg_response_ms ?? 0);
      return {
        slug,
        name: meta?.name ?? slug,
        status: meta?.status ?? "unknown",
        enabled: meta?.enabled ?? false,
        position: meta?.queue_position ?? 999,
        req: st?.req ?? 0,
        ok: st?.ok ?? 0,
        fail: st?.fail ?? 0,
        successRate: st?.req ? Math.round((st.ok / st.req) * 100) : null,
        avgMs,
        lastError: st?.lastError ?? meta?.last_error ?? null,
        lastAt: st?.lastAt ?? null,
      };
    })
    .sort((a, b) => b.req - a.req || a.position - b.position);

  const active = providers.filter((p) => p.enabled && p.status === "active");
  return {
    kpis: {
      total24h: recent.length,
      last1h,
      successRate: recent.length ? Math.round((ok / recent.length) * 100) : 100,
      failures24h: recent.length - ok,
      avgMs: avg,
      p95Ms: p95,
      activeProviders: active.length,
      totalProviders: providers.length,
      limited: providers.filter((p) => p.status === "no_credit").length,
      errored: providers.filter((p) => p.status === "error").length,
      currentProvider:
        [...active].sort((a, b) => a.queue_position - b.queue_position)[0]?.name ?? null,
    },
    hourly,
    providers: providerRows,
    queues: Object.entries(byQueue)
      .map(([queue, count]) => ({ queue, count }))
      .sort((a, b) => b.count - a.count),
    reasons: Object.entries(reasons)
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  };
}

export type Overview = ReturnType<typeof buildOverview>;
