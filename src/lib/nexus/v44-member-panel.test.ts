import { afterEach, describe, expect, it, vi } from "vitest";
import { runWithGatewayAccess } from "./access.server";
import { applyMemberQueue, runGateway } from "./gateway";
import { hourly, summarize } from "./member-panel.functions";
import { memberKeyOf } from "./member-api.server";
import { sectionsFor } from "@/components/nexus/functions-nav";

function fakeDb(providers: any[]) {
  const writes: { table: string; op: string; values: any }[] = [];
  const from = (table: string) => {
    const st: any = { filters: [] as any[], op: "select", values: null };
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (c: string, v: any) => (st.filters.push([c, v]), chain),
      is: () => chain,
      update: (v: any) => ((st.op = "update"), (st.values = v), chain),
      insert: (v: any) => (writes.push({ table, op: "insert", values: v }), Promise.resolve({ data: null, error: null })),
      single: () => chain.then((r: any) => ({ data: r.data?.[0] ?? null, error: null })),
      maybeSingle: () => chain.then((r: any) => ({ data: r.data?.[0] ?? null, error: null })),
      then: (ok: any, bad: any) => {
        let res: any = { data: [], error: null };
        if (st.op === "update") writes.push({ table, op: "update", values: st.values });
        else if (table === "providers") res = { data: providers.filter((p) => st.filters.every(([c, v]: any) => p[c] === v)), error: null };
        return Promise.resolve(res).then(ok, bad);
      },
    };
    return chain;
  };
  return { db: { from }, writes };
}
const prov = (slug: string, extra: any = {}) => ({
  id: slug, slug, name: slug, enabled: true, status: "active", base_url: `https://${slug}.test/v1`, default_model: `${slug}-m`,
  secret_name: `${slug.toUpperCase()}_KEY`, queue_position: 1, request_count: 0, success_count: 0, error_count: 0, avg_response_ms: 0, ...extra,
});
function stubFetch(byHost: Record<string, number>) {
  const calls: { url: string; auth: string | null; body: any }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
    const host = new URL(url).hostname.split(".")[0]!;
    calls.push({ url, auth: init?.headers?.Authorization ?? null, body: init?.body ? JSON.parse(init.body) : null });
    const status = byHost[host] ?? 500;
    if (status !== 200) return new Response(JSON.stringify({ error: { message: "falhou" } }), { status });
    return new Response(JSON.stringify({ choices: [{ message: { content: "oi" } }], model: `${host}-m` }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("V44: fila do membro", () => {
  const rows = [prov("llm7", { secret_name: "KEYLESS" }), prov("groq"), prov("ext-a"), prov("gemini")].map((p) => ({ ...p, __own: true }));
  const scope = { userId: "m1", house: ["ext-a"], keys: { groq: "k1", gemini: "k2" } };

  it("sem fila montada: chaves dele, depois extensão, depois gratuitos", () => {
    expect(applyMemberQueue(rows as any, scope).map((p) => p.slug)).toEqual(["groq", "gemini", "ext-a", "llm7"]);
  });

  it("a ordem que ele salvou manda; desligado sai; modelo preferido vale", () => {
    const order = { llm7: { enabled: true, position: 1, model: null }, gemini: { enabled: false, position: 2, model: null }, groq: { enabled: true, position: 3, model: "llama-x" } };
    const out = applyMemberQueue(rows as any, { ...scope, order });
    expect(out.map((p) => p.slug)).toEqual(["llm7", "groq", "ext-a"]);
    expect(out.find((p) => p.slug === "groq")!.default_model).toBe("llama-x");
  });

  it("o roteador segue a fila dele e marca os registros com o dono", async () => {
    const { db, writes } = fakeDb([prov("groq"), prov("kilo", { secret_name: "KEYLESS" })]);
    const calls = stubFetch({ groq: 200, kilo: 200 });
    const order = { kilo: { enabled: true, position: 1, model: null }, groq: { enabled: true, position: 2, model: null } };
    const r = await runWithGatewayAccess({ userId: "m9", house: [], keys: { groq: "chave-dele" }, order }, () =>
      runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any),
    );
    expect(r.ok).toBe(true);
    expect(new URL(calls[0]!.url).hostname).toBe("kilo.test");
    const logs = writes.filter((w) => w.table === "request_logs");
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((l) => l.values.user_id === "m9")).toBe(true);
    // o aprendizado (histórico do seu painel) não recebe as chamadas do membro
    expect(writes.some((w) => w.table === "nexus_learning")).toBe(false);
  });

  it("escopo passado à mão (máquina do GitHub) também marca o dono", async () => {
    const { db, writes } = fakeDb([prov("groq")]);
    stubFetch({ groq: 200 });
    await runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any, { access: { userId: "m7", house: [], keys: { groq: "k" } } });
    expect(writes.filter((w) => w.table === "request_logs").every((l) => l.values.user_id === "m7")).toBe(true);
  });

  it("chamada do admin não leva dono", async () => {
    process.env.GROQ_KEY = "chave-admin";
    const { db, writes } = fakeDb([prov("groq")]);
    stubFetch({ groq: 200 });
    await runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any);
    expect(writes.filter((w) => w.table === "request_logs").every((l) => !("user_id" in l.values))).toBe(true);
  });
});

describe("V44: monitoramento", () => {
  it("resume sucesso, falhas, tempo e provedores", () => {
    const now = Date.now();
    const rows = [
      { provider_slug: "groq", success: true, latency_ms: 100, est_tokens: 10, created_at: new Date(now - 1000).toISOString() },
      { provider_slug: "groq", success: false, error: "429 limite", created_at: new Date(now - 2000).toISOString() },
      { provider_slug: "kilo", success: true, latency_ms: 300, est_tokens: 5, created_at: new Date(now - 3 * 3600_000).toISOString() },
    ];
    const s = summarize(rows);
    expect(s).toMatchObject({ total: 3, ok: 2, fail: 1, successRate: 67, avgLatency: 200, tokens: 15 });
    expect(s.providers[0]).toMatchObject({ slug: "groq", ok: 1, fail: 1, lastError: "429 limite" });
    const h = hourly(rows, now);
    expect(h).toHaveLength(24);
    expect(h[23]).toMatchObject({ ok: 1, fail: 1 });
    expect(h[20]).toMatchObject({ ok: 1, fail: 0 });
  });
});

describe("V44: chave do membro nas APIs", () => {
  const req = (h: Record<string, string>) => new Request("https://x.test/api/public/v1/models", { headers: h });
  it("aceita Bearer (OpenAI/VS Code/n8n) e x-api-key (formato Claude)", () => {
    expect(memberKeyOf(req({ authorization: "Bearer nxk_abc" }))).toBe("nxk_abc");
    expect(memberKeyOf(req({ "x-api-key": "nxk_def" }))).toBe("nxk_def");
    expect(memberKeyOf(req({ authorization: "Bearer token-geral" }))).toBe(null);
  });
});

describe("V44: menu do membro", () => {
  it("sempre tem o painel dele; só aparece o que foi liberado; Biblioteca e Agentes nunca", () => {
    const ids = sectionsFor({ isAdmin: false, features: ["chat", "build", "knowledge", "agents", "security_lab"] }).map((f) => f.id);
    for (const own of ["dashboard", "monitoring", "logs", "providers", "credentials", "queue", "api_hub", "skills", "account"]) expect(ids).toContain(own);
    expect(ids).not.toContain("knowledge");
    expect(ids).toContain("agents"); // V46: Agentes agora é caixinha (aparece só se liberado)
    expect(ids).not.toContain("members");
    expect(ids).toContain("security_lab"); // o menu mostra o que veio liberado; o servidor só libera o que está pronto
  });
  it("admin vê tudo menos Minha conta", () => {
    const ids = sectionsFor({ isAdmin: true, features: [] }).map((f) => f.id);
    expect(ids).toContain("members");
    expect(ids).not.toContain("account");
  });
});
