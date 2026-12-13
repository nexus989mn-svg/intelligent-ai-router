import { describe, expect, it } from "vitest";
import { buildOverview, reasonLabel } from "./overview";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();

const providers = [
  { slug: "a", name: "Alpha", status: "active", enabled: true, queue_position: 2 },
  { slug: "b", name: "Beta", status: "active", enabled: true, queue_position: 1 },
  { slug: "c", name: "Gama", status: "no_credit", enabled: true, queue_position: 3 },
  { slug: "d", name: "Delta", status: "error", enabled: false, queue_position: 4 },
];

const logs = [
  {
    ts: ago(5),
    success: true,
    latency_ms: 100,
    provider_slug: "a",
    queue: "gateway",
    switch_reason: null,
  },
  {
    ts: ago(10),
    success: true,
    latency_ms: 300,
    provider_slug: "a",
    queue: "gateway",
    switch_reason: null,
  },
  {
    ts: ago(90),
    success: false,
    latency_ms: null,
    provider_slug: "c",
    queue: "media",
    switch_reason: "no_credit",
    error: "402",
  },
  {
    ts: ago(120),
    success: false,
    latency_ms: null,
    provider_slug: "b",
    queue: "gateway",
    switch_reason: "rate_limited",
  },
  {
    ts: ago(60 * 30),
    success: true,
    latency_ms: 999,
    provider_slug: "a",
    queue: "gateway",
    switch_reason: null,
  },
];

describe("buildOverview", () => {
  const o = buildOverview(logs, providers, NOW);

  it("conta só as últimas 24h", () => {
    expect(o.kpis.total24h).toBe(4);
    expect(o.kpis.last1h).toBe(2);
    expect(o.kpis.failures24h).toBe(2);
    expect(o.kpis.successRate).toBe(50);
  });

  it("calcula latência média só dos sucessos", () => {
    expect(o.kpis.avgMs).toBe(200);
    expect(o.kpis.p95Ms).toBe(300);
  });

  it("monta 24 barras por hora somando tudo", () => {
    expect(o.hourly).toHaveLength(24);
    const sum = o.hourly.reduce((s, h) => s + h.ok + h.fail, 0);
    expect(sum).toBe(4);
    expect(o.hourly[23].ok).toBe(2);
  });

  it("provedor atual é o ativo de menor posição", () => {
    expect(o.kpis.currentProvider).toBe("Beta");
    expect(o.kpis.activeProviders).toBe(2);
    expect(o.kpis.limited).toBe(1);
    expect(o.kpis.errored).toBe(1);
  });

  it("lista provedores com taxa e último erro", () => {
    const a = o.providers.find((p) => p.slug === "a")!;
    expect(a.successRate).toBe(100);
    const c = o.providers.find((p) => p.slug === "c")!;
    expect(c.lastError).toBe("402");
    expect(o.providers.find((p) => p.slug === "d")!.req).toBe(0);
  });

  it("agrupa motivos de falha em português", () => {
    const labels = o.reasons.map((r) => r.reason).sort();
    expect(labels).toEqual(["Limite de uso", "Sem crédito"]);
    expect(o.queues[0]).toEqual({ queue: "gateway", count: 3 });
  });

  it("sem dados não quebra", () => {
    const e = buildOverview([], [], NOW);
    expect(e.kpis.successRate).toBe(100);
    expect(e.kpis.currentProvider).toBeNull();
    expect(reasonLabel(null)).toBe("Outro");
  });
});
