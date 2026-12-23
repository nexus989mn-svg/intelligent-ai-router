import { beforeEach, describe, expect, it, vi } from "vitest";

// banco falso de membros e papéis (o que o servidor lê com a service role)
const state: { members: any[]; roles: any[]; secrets: any[]; settings: any[] } = { members: [], roles: [], secrets: [], settings: [] };
function table(name: string) {
  const rows = () => (state as any)[name === "nexus_members" ? "members" : name === "user_roles" ? "roles" : name === "nexus_user_secrets" ? "secrets" : "settings"] as any[];
  const f: [string, any][] = [];
  const c: any = {
    select: () => c,
    eq: (k: string, v: any) => (f.push([k, v]), c),
    is: (k: string, v: any) => (f.push([k, v]), c),
    update: () => c,
    maybeSingle: async () => ({ data: rows().find((r) => f.every(([k, v]) => r[k] === v)) ?? null }),
    then: (ok: any) => Promise.resolve({ data: rows().filter((r) => f.every(([k, v]) => r[k] === v)) }).then(ok),
  };
  return c;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (n: string) => table(n) } }));
const requireAdmin = vi.fn(async () => undefined);
vi.mock("./security.server", () => ({ requireAdmin }));

const ctx = (userId: string, isAdmin = false) => ({ userId, claims: { email: `${userId}@x.com` }, supabase: { rpc: async () => ({ data: isAdmin }) } });
const member = (o: any) => ({ email: `${o.user_id}@x.com`, name: null, active: true, features: ["chat", "build"], house_ai: false, house_daily_limit: 10, house_used: 0, house_day: "2000-01-01", github_repo: null, github_ok_at: null, ...o });

beforeEach(() => {
  state.members = [];
  state.roles = [];
  state.secrets = [];
  state.settings = [];
  requireAdmin.mockClear();
});

describe("V42: quem pode o quê", () => {
  it("admin pode tudo e continua passando pela checagem de 2 etapas", async () => {
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(ctx("adm", true) as any, "security_lab" as any);
    expect(acc.isAdmin).toBe(true);
    expect(requireAdmin).toHaveBeenCalledOnce();
  });

  it("membro só usa o que foi liberado e pronto; função 'em breve' nunca passa", async () => {
    state.members = [member({ user_id: "m1", features: ["chat", "mesh3d"] })];
    const { requireFeature } = await import("./access.server");
    await expect(requireFeature(ctx("m1") as any, "chat")).resolves.toMatchObject({ isAdmin: false });
    await expect(requireFeature(ctx("m1") as any, "build")).rejects.toThrow(/não liberada/);
    // mesmo marcado no banco, 3D ainda não roda isolado: fica bloqueado
    await expect(requireFeature(ctx("m1") as any, "mesh3d" as any)).rejects.toThrow(/não liberada/);
  });

  it("membro desativado e conta sem cadastro não entram", async () => {
    state.members = [member({ user_id: "m2", active: false })];
    const { requireFeature } = await import("./access.server");
    await expect(requireFeature(ctx("m2") as any, "chat")).rejects.toThrow(/desativada/);
    await expect(requireFeature(ctx("estranho") as any, "chat")).rejects.toThrow(/não tem acesso/);
  });

  it("projeto de membro inativo na máquina do GitHub: escopo vazio, nunca a fila do admin", async () => {
    state.members = [member({ user_id: "m3", active: false })];
    const { gatewayAccessForOwner } = await import("./access.server");
    const r = await gatewayAccessForOwner({ from: (n: string) => table(n) }, "m3");
    expect(r.isAdmin).toBe(false);
    expect(r.access).toEqual({ userId: "m3", house: [], keys: {}, order: {} });
  });

  it("IAs da casa = só contas da extensão, com liberação e dentro do limite do dia", async () => {
    const today = new Date().toISOString().slice(0, 10);
    state.settings = [{ key: "house_providers", value: ["openrouter", "ext-plano1", "x; drop"] }];
    const { gatewayAccessFor } = await import("./access.server");
    const db = { from: (n: string) => table(n) };
    expect((await gatewayAccessFor(db, "m4", member({ user_id: "m4", house_ai: true }) as any, false))!.house).toEqual(["ext-plano1"]);
    expect((await gatewayAccessFor(db, "m4", member({ user_id: "m4", house_ai: false }) as any, false))!.house).toEqual([]);
    expect((await gatewayAccessFor(db, "m4", member({ user_id: "m4", house_ai: true, house_used: 10, house_day: today }) as any, false))!.house).toEqual([]);
    expect(await gatewayAccessFor(db, "adm", null, true)).toBe(null);
  });
});
