import { afterEach, describe, expect, it, vi } from "vitest";
import { runWithGatewayAccess } from "./access.server";
import { runGateway } from "./gateway";

// banco falso: guarda cada escrita para conferir o que mudou
function fakeDb(providers: any[]) {
  const writes: { table: string; op: string; values: any; where: any[] }[] = [];
  const from = (table: string) => {
    const st: any = { table, filters: [] as any[], op: "select", values: null };
    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      eq: (c: string, v: any) => (st.filters.push([c, v]), chain),
      is: () => chain,
      update: (v: any) => ((st.op = "update"), (st.values = v), chain),
      insert: (v: any) => (writes.push({ table, op: "insert", values: v, where: [] }), Promise.resolve({ data: null, error: null })),
      single: () => chain.then((r: any) => ({ data: r.data?.[0] ?? null, error: null })),
      maybeSingle: () => chain.then((r: any) => ({ data: r.data?.[0] ?? null, error: null })),
      then: (ok: any, bad: any) => {
        let res: any = { data: [], error: null };
        if (st.op === "update") writes.push({ table, op: "update", values: st.values, where: st.filters });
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

afterEach(() => vi.unstubAllGlobals());

function stubFetch(byHost: Record<string, number>) {
  const calls: { url: string; auth: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
    const host = new URL(url).hostname.split(".")[0];
    calls.push({ url, auth: init?.headers?.Authorization ?? null });
    const status = byHost[host] ?? 500;
    if (status !== 200) return new Response(JSON.stringify({ error: { message: "falhou" } }), { status });
    return new Response(JSON.stringify({ choices: [{ message: { content: "oi" } }], model: `${host}-m` }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

describe("V42: roteador no escopo do membro", () => {
  it("membro usa a chave DELE; se falha, não rebaixa o provedor do admin e segue para a conta da extensão", async () => {
    process.env.OPENROUTER_KEY = "chave-do-admin";
    process.env.GROQ_KEY = "outra-do-admin";
    process.env["EXT-A_KEY"] = "codigo-do-plano";
    const { db, writes } = fakeDb([prov("groq"), prov("openrouter"), prov("mistral"), prov("ext-a")]);
    const calls = stubFetch({ groq: 401, openrouter: 200, "ext-a": 200 });
    // mesmo marcando "openrouter" como casa, só conta da extensão (ext-…) é compartilhada
    const r = await runWithGatewayAccess({ userId: "m1", house: ["openrouter", "ext-a"], keys: { groq: "chave-do-membro" } }, () =>
      runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any),
    );
    expect(r.ok).toBe(true);
    const groq = calls.find((c) => c.url.includes("groq"));
    expect(groq?.auth).toBe("Bearer chave-do-membro");
    // nada da conta do admin: nem mistral, nem openrouter
    expect(calls.some((c) => c.url.includes("mistral") || c.url.includes("openrouter"))).toBe(false);
    expect(calls.at(-1)?.url).toContain("ext-a");
    // o provedor groq do admin não foi tocado (nem status, nem fila)
    expect(writes.filter((w) => w.table === "providers" && w.where.some(([c, v]: any) => c === "id" && v === "groq"))).toEqual([]);
  });

  it("membro sem chave e sem IA da casa: nenhuma chamada e aviso claro", async () => {
    const { db } = fakeDb([prov("groq"), prov("openrouter")]);
    const calls = stubFetch({ groq: 200, openrouter: 200 });
    const r = await runWithGatewayAccess({ userId: "m2", house: [], keys: {} }, () => runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any));
    expect(r.ok).toBe(false);
    expect((r as any).error).toMatch(/Minha conta/);
    expect(calls).toEqual([]);
  });

  it("gratuito sem chave fica ligado na conta do membro e falha não mexe no seu painel", async () => {
    const { db, writes } = fakeDb([prov("llm7", { secret_name: "KEYLESS" }), prov("kilo", { secret_name: "KEYLESS" }), prov("groq")]);
    const calls = stubFetch({ llm7: 500, kilo: 200, groq: 200 });
    const r = await runWithGatewayAccess({ userId: "m4", house: [], keys: {} }, () => runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any));
    expect(r.ok).toBe(true);
    // nunca a sua chave do groq
    expect(calls.some((c) => c.url.includes("groq"))).toBe(false);
    expect(calls.every((c) => c.auth === null)).toBe(true);
    expect(writes.filter((w) => w.table === "providers")).toEqual([]);
  });

  it("admin (sem escopo) continua com a fila e as chaves dele", async () => {
    process.env.GROQ_KEY = "chave-do-admin";
    const { db } = fakeDb([prov("groq")]);
    const calls = stubFetch({ groq: 200 });
    const r = await runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any);
    expect(r.ok).toBe(true);
    expect(calls[0]?.auth).toBe("Bearer chave-do-admin");
  });

  it("provedor desligado pelo admin não serve como IA da casa", async () => {
    const { db } = fakeDb([prov("ext-b", { enabled: false })]);
    const calls = stubFetch({ "ext-b": 200 });
    const r = await runWithGatewayAccess({ userId: "m3", house: ["ext-b"], keys: {} }, () => runGateway(db, { messages: [{ role: "user", content: "oi" }] } as any));
    expect(r.ok).toBe(false);
    expect(calls).toEqual([]);
  });
});
