import { beforeEach, describe, expect, it, vi } from "vitest";

// banco falso: membros, papéis, chaves de IA do membro, fila dele e provedores
const state: Record<string, any[]> = {};
function table(name: string) {
  const f: [string, any][] = [];
  const rows = () => state[name] ?? [];
  const c: any = {
    select: () => c, order: () => c, limit: () => c, neq: () => c,
    eq: (k: string, v: any) => (f.push([k, v]), c),
    is: (k: string, v: any) => (f.push([k, v]), c),
    update: () => c, insert: () => Promise.resolve({ data: null, error: null }),
    maybeSingle: async () => ({ data: rows().find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null }),
    single: async () => ({ data: rows().find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null }),
    then: (ok: any) => Promise.resolve({ data: rows().filter((r) => f.every(([k, v]) => r[k] === v)), error: null }).then(ok),
  };
  return c;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (n: string) => table(n), rpc: async () => ({ data: 1 }) } }));
const owners: Record<string, string> = { nxk_maria: "m1", nxk_inativo: "m2", nxk_admin: "adm" };
vi.mock("./api/keys.server", () => ({
  apiAuth: async (req: Request) => {
    const k = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
    return owners[k] ? { keyId: "k", ownerId: owners[k], secret: "s", name: "x" } : new Response(JSON.stringify({ error: { message: "Chave inválida" } }), { status: 401 });
  },
}));

const prov = (slug: string, extra: any = {}) => ({ slug, name: slug, enabled: true, status: "active", default_model: `${slug}-m`, secret_name: `${slug.toUpperCase()}_KEY`, queue_position: 1, ...extra });

beforeEach(() => {
  state.user_roles = [{ user_id: "adm", role: "admin" }];
  state.nexus_members = [
    { email: "m1@x.com", user_id: "m1", active: true, features: ["chat"], house_ai: false, house_daily_limit: 10, house_used: 0, house_day: "2000-01-01" },
    { email: "m2@x.com", user_id: "m2", active: false, features: ["chat"], house_ai: false, house_daily_limit: 10, house_used: 0, house_day: "2000-01-01" },
  ];
  state.nexus_user_secrets = [];
  state.nexus_user_providers = [];
  state.providers = [prov("groq"), prov("openrouter"), prov("kilo", { secret_name: "KEYLESS" })];
  state.settings = [];
});

describe("V44: chave do membro nas APIs", () => {
  it("membro ativo: a chamada roda no escopo DELE; inativo é barrado; chave errada 401; admin segue a fila dele", async () => {
    const { memberKeyScope } = await import("./member-api.server");
    const r = (h: Record<string, string>) => new Request("https://x.test/v1/models", { headers: h });
    const maria = await memberKeyScope(r({ authorization: "Bearer nxk_maria" }));
    expect(maria && "access" in maria && maria.access?.userId).toBe("m1");
    const viaClaude = await memberKeyScope(r({ "x-api-key": "nxk_maria" }));
    expect(viaClaude && "access" in viaClaude && viaClaude.access?.userId).toBe("m1");
    expect(await memberKeyScope(r({ authorization: "Bearer nxk_inativo" }))).toMatchObject({ error: { status: 403 } });
    expect(await memberKeyScope(r({ authorization: "Bearer nxk_errada" }))).toMatchObject({ error: { status: 401 } });
    expect(await memberKeyScope(r({ authorization: "Bearer nxk_admin" }))).toMatchObject({ access: null });
    expect(await memberKeyScope(r({ authorization: "Bearer token-geral" }))).toBe(null);
  });

  it("/models com a chave do membro lista só as IAs dele (como o VS Code pede)", async () => {
    const { Route } = await import("@/routes/api/public/v1/models");
    const GET = (Route as any).options.server.handlers.GET;
    const res: Response = await GET({ request: new Request("https://x.test/api/public/v1/models", { headers: { authorization: "Bearer nxk_maria" } }) });
    expect(res.status).toBe(200);
    const ids = (await res.json()).data.map((m: any) => m.id);
    // sem chave cadastrada: só o automático e o gratuito sem chave; nada do groq/openrouter do admin
    expect(ids).toEqual(["nexus-auto", "kilo-m"]);
    const bad: Response = await GET({ request: new Request("https://x.test/api/public/v1/models", { headers: { authorization: "Bearer nxk_inativo" } }) });
    expect(bad.status).toBe(403);
  });
});
