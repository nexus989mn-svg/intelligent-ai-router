import { describe, expect, it } from "vitest";
import { scanFiles, type Finding } from "./security-lab/scan";
import { groupFindings, securityScore } from "./security-lab/group";
import { applyVerdicts } from "./security-lab/ai-findings";
import { mergeDeepResults } from "./security-lab/deep";
import { buildAuditPdf, pdfSafe } from "./security-lab/pdf";
import { defenseChecklist, routeFindings, routeInventory } from "./security-lab/surface";

const f = (p: Partial<Finding>): Finding => ({
  id: "x", severity: "media", category: "configuracao", title: "t", file: "a", line: 1, evidence: "", fix: "corrija", source: "scanner", confirmed: true, ...p,
});

describe("V20: Security Lab", () => {
  it("RLS ligado em laço DO $$ não vira falso positivo; tabela sem RLS aparece", () => {
    const sql = `create table empresas (id uuid primary key, company_id uuid);
create table pedidos (id uuid, company_id uuid);
create table logs (id uuid);
do $$ declare t text; begin
  for t in select table_name from information_schema.columns where column_name = 'company_id' and table_schema='public' loop
    execute format('alter table %I enable row level security', t);
  end loop; end $$;`;
    const out = scanFiles([{ path: "db/001.sql", content: sql }]).filter((x) => x.rule === "rls-missing");
    expect(out.map((x) => x.title)).toEqual(["Tabela logs sem RLS"]);
    expect(out[0]!.severity).toBe("media"); // banco só no servidor
  });

  it("acha segredo em variável pública, hash fraco de senha e JWT com segredo fixo", () => {
    const out = scanFiles([
      { path: "src/a.ts", content: `const k = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;\nconst h = createHash('md5').update(password).digest('hex');\njwt.sign(p, "segredo123")` },
    ]);
    const titles = out.map((x) => x.title).join("|");
    expect(titles).toMatch(/variável que vai para o navegador/);
    expect(titles).toMatch(/hash fraco/);
    expect(titles).toMatch(/Segredo do JWT/);
  });

  it("agrupa achados iguais num item com todos os locais", () => {
    const items = Array.from({ length: 45 }, (_, i) => f({ id: `f${i}`, rule: "rls-missing", title: `Tabela t${i} sem RLS`, file: `m${i}.sql` }));
    const g = groupFindings([...items, f({ severity: "critica", title: "Chave exposta" })]);
    expect(g).toHaveLength(2);
    expect(g[0]!.severity).toBe("critica");
    expect(g[1]!.title).toBe("45 tabela(s) sem RLS");
    expect(g[1]!.items).toHaveLength(45);
    expect(securityScore([])).toBe(100);
    expect(securityScore(items)).toBeLessThan(100);
  });

  it("segunda IA derruba o que não confirmou; sem resposta nada passa de baixa", () => {
    const ai = [f({ id: "a1", source: "ia", severity: "critica" }), f({ id: "a2", source: "ia", severity: "alta" })];
    const ok = applyVerdicts(ai, '{"verdicts":[{"id":"a1","real":true,"severity":"alta"},{"id":"a2","real":false}]}');
    expect(ok).toHaveLength(1);
    expect(ok[0]).toMatchObject({ id: "a1", severity: "alta", verified: true });
    expect(applyVerdicts(ai, "erro").every((x) => x.severity === "baixa")).toBe(true);
  });

  it("varredura profunda confirma ou derruba RLS e rotas pelo teste real", () => {
    const cur = [
      f({ id: "1", rule: "rls-missing", title: "Tabela roles sem RLS", confirmed: true }),
      f({ id: "2", rule: "rls-missing", title: "Tabela sessions sem RLS" }),
      f({ id: "3", rule: "route-no-auth", evidence: "POST /api/x (next)", confirmed: false }),
    ];
    const m = mergeDeepResults(cur, {
      findings: [f({ title: "Chave AWS", source: "deep", tool: "gitleaks", severity: "critica" })],
      rls: { checked: true, applied: 3, failed: 0, tables_without_rls: ["sessions"], tables_with_rls: ["roles"] },
      probe: { url: "https://s/", open: [], closed: [{ method: "POST", path: "/api/x", status: 401 }] },
    });
    const ids = m.findings.map((x) => x.title);
    expect(ids).not.toContain("Tabela roles sem RLS");
    expect(ids).toContain("Tabela sessions sem RLS");
    expect(m.findings.find((x) => x.rule === "route-no-auth")).toBeUndefined();
    expect(m.findings.find((x) => x.tool === "gitleaks")?.source).toBe("deep");
    expect(m.deep.status).toBe("pronto");
  });

  it("mapa de rotas: rota que grava sem login é apontada; com login não", () => {
    const files = [
      { path: "app/api/open/route.ts", content: "export async function POST(req: Request) { const b = await req.json(); return Response.json(b) }" },
      { path: "app/api/safe/route.ts", content: "export async function POST(req: Request) { const u = await getUser(); if (!u) return new Response('x', { status: 401 }); return Response.json({}) }" },
    ];
    const routes = routeInventory(files);
    expect(routes.map((r) => r.path).sort()).toEqual(["/api/open", "/api/safe"]);
    const fr = routeFindings(routes);
    expect(fr.some((x) => x.rule === "route-no-auth" && x.evidence.includes("/api/open"))).toBe(true);
    expect(fr.some((x) => x.rule === "route-no-auth" && x.evidence.includes("/api/safe"))).toBe(false);
    expect(defenseChecklist(files, routes).length).toBeGreaterThan(5);
  });

  it("gera PDF válido com acentos e sem emoji", () => {
    expect(pdfSafe("Ação 🔑 — ok")).toBe("Ação  - ok");
    const pdf = buildAuditPdf({ target: "p.zip", createdAt: new Date().toISOString(), findings: [f({ title: "Tabela x sem RLS", rule: "rls-missing" })] });
    const head = new TextDecoder("latin1").decode(pdf.slice(0, 8));
    expect(head).toBe("%PDF-1.4");
    expect(new TextDecoder("latin1").decode(pdf.slice(-6))).toContain("%%EOF");
  });
});
