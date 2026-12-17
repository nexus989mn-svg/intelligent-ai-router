import { describe, expect, it } from "vitest";
import {
  compareAudits,
  extractDependencies,
  isScannable,
  pickFilesForAi,
  scanFiles,
  summarize,
} from "./security-lab/scan";
import { parseAiFindings } from "./security-lab/ai-findings";
import { strixTargetProblem } from "./security-lab/strix";

const FAKE_GH = "ghp_" + "a".repeat(36);
const FAKE_OPENAI = "sk-proj-" + "B".repeat(40);

describe("scanner", () => {
  it("acha chaves expostas e mascara o valor", () => {
    const f = scanFiles([
      { path: "src/config.ts", content: `const t = "${FAKE_GH}";\nconst k = "${FAKE_OPENAI}";` },
    ]);
    const titles = f.map((x) => x.title);
    expect(titles).toContain("Token do GitHub exposta no código");
    expect(titles).toContain("Chave da OpenAI exposta no código");
    expect(f.every((x) => !x.evidence.includes(FAKE_GH))).toBe(true);
    expect(f[0].line).toBe(1);
    expect(f[1].line).toBe(2);
  });
  it("acha .env commitado, eval, SQL concatenado e tabela sem RLS", () => {
    const f = scanFiles([
      { path: ".env", content: "SUPABASE_SERVICE_ROLE_KEY=abcdefghijk\nVITE_URL=x" },
      {
        path: "src/api/run.ts",
        content: "eval(req.body.code)\ndb.query(`SELECT * FROM u WHERE id=${id}`)",
      },
      { path: "supabase/migrations/1.sql", content: "create table public.notas (id int);" },
      {
        path: "supabase/migrations/2.sql",
        content:
          "create table public.ok (id int);\nalter table public.ok enable row level security;",
      },
    ]);
    const t = f.map((x) => x.title);
    expect(t).toContain("Arquivo .env com segredos dentro do projeto");
    expect(t).toContain("Execução de código dinâmico (eval / new Function)");
    expect(t).toContain("SQL montado concatenando texto");
    expect(t).toContain("Tabela notas sem RLS");
    expect(t).not.toContain("Tabela ok sem RLS");
  });
  it("ignora pastas geradas e arquivos grandes", () => {
    expect(isScannable("node_modules/x/index.js", 10)).toBe(false);
    expect(isScannable("src/app.tsx", 10)).toBe(true);
    expect(isScannable(".env.local", 10)).toBe(true);
    expect(isScannable("src/big.js", 500_000)).toBe(false);
  });
  it("lê dependências do lockfile e do requirements", () => {
    const deps = extractDependencies([
      {
        path: "package.json",
        content: JSON.stringify({ dependencies: { react: "^19.0.0", x: "latest" } }),
      },
      {
        path: "package-lock.json",
        content: JSON.stringify({
          packages: {
            "": {},
            "node_modules/react": { version: "19.1.0" },
            "node_modules/a/node_modules/b": { version: "1.0.0" },
          },
        }),
      },
      { path: "requirements.txt", content: "django==4.2.1\nrequests>=2" },
    ]);
    expect(deps.find((d) => d.name === "react")?.version).toBe("19.1.0");
    expect(deps.find((d) => d.name === "b")).toBeUndefined();
    expect(deps.find((d) => d.name === "django")).toMatchObject({
      ecosystem: "PyPI",
      version: "4.2.1",
    });
  });
  it("escolhe arquivos sensíveis para a IA dentro do limite", () => {
    const pick = pickFilesForAi([
      { path: "src/auth/login.ts", content: "fetch(x)" },
      { path: "src/routes/api/pay.ts", content: "request.json()" },
      { path: "src/button.css", content: "a{}" },
      { path: "src/x.test.ts", content: "auth" },
    ]);
    expect(pick.map((p) => p.path)).toEqual(["src/auth/login.ts", "src/routes/api/pay.ts"]);
  });
  it("compara auditorias", () => {
    const a = scanFiles([{ path: "a.ts", content: `"${FAKE_GH}"` }]);
    const b = scanFiles([{ path: "b.ts", content: "eval(x)" }]);
    const d = compareAudits(a, b);
    expect(d.fixed).toHaveLength(1);
    expect(d.added).toHaveLength(1);
    expect(summarize(b).alta).toBe(1);
  });
});

describe("IA e Strix", () => {
  it("descarta achado da IA em arquivo que não foi enviado", () => {
    const f = parseAiFindings(
      'ok {"findings":[{"severity":"alta","title":"IDOR","file":"src/a.ts","line":3,"evidence":"x","fix":"y"},{"severity":"critica","title":"inventado","file":"src/nao.ts"}]}',
      new Set(["src/a.ts"]),
    );
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ source: "ia", confirmed: false, severity: "alta" });
  });
  it("Strix só aceita alvo próprio", () => {
    expect(strixTargetProblem("https://github.com/eu/app")).toBeNull();
    expect(strixTargetProblem("https://meuapp.lovable.app")).toBeNull();
    expect(strixTargetProblem("https://www.google.com")).toMatch(/terceiros/);
    expect(strixTargetProblem("https://algo.gov.br")).toMatch(/terceiros/);
    expect(strixTargetProblem("http://192.168.0.10")).toMatch(/interno/);
    expect(strixTargetProblem("meu app")).toMatch(/link completo/);
  });
});
