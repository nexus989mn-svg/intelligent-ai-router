import { afterEach, describe, expect, it, vi } from "vitest";
import {
  findRelevantFiles,
  lineDiff,
  mapProject,
  mapToText,
  testPathFor,
} from "./dev-engine/analyze";
import { compareVersions } from "./dev-engine/versions";
import { assertFreeTextModel } from "./ai/free-guard.server";
import { loadSkillBindings } from "./ai/skill-bindings.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const project = [
  {
    path: "package.json",
    content: JSON.stringify({
      name: "barbearia",
      scripts: { dev: "vite", test: "vitest" },
      dependencies: { react: "^19.0.0", "@supabase/supabase-js": "^2.40.0" },
      devDependencies: { vitest: "^2.0.0", tailwindcss: "^4.0.0" },
    }),
  },
  {
    path: "src/routes/agendar.tsx",
    content: "export function Agendar() {\n  // TODO validar horário\n  return null;\n}",
  },
  {
    path: "src/lib/cancelar.ts",
    content: "export async function cancelarAgendamento(id) {\n  await db.delete(id);\n}",
  },
  { path: "src/lib/cancelar.test.ts", content: "it('x', () => {})" },
];

describe("motor de desenvolvimento — análise local", () => {
  it("mapeia frameworks, rotas, testes e TODOs", () => {
    const m = mapProject(project);
    expect(m.name).toBe("barbearia");
    expect(m.frameworks).toEqual(
      expect.arrayContaining(["React", "Supabase", "Vitest", "Tailwind CSS"]),
    );
    expect(m.routes).toEqual(["src/routes/agendar.tsx"]);
    expect(m.tests).toBe(1);
    expect(m.testFramework).toBe("vitest");
    expect(m.todos[0]).toMatchObject({ path: "src/routes/agendar.tsx", line: 2 });
    expect(mapToText(m)).toContain("Frameworks:");
  });
  it("acha os arquivos ligados ao problema (caminho do log vale mais)", () => {
    const r = findRelevantFiles(project, "cancelar agendamento não atualiza a lista");
    expect(r[0].path).toBe("src/lib/cancelar.ts");
    const byLog = findRelevantFiles(project, "TypeError at src/routes/agendar.tsx:3");
    expect(byLog[0].path).toBe("src/routes/agendar.tsx");
  });
  it("mostra a diferença linha a linha", () => {
    const d = lineDiff("a\nb\nc", "a\nB\nc");
    expect(d).toEqual([
      { t: " ", s: "a" },
      { t: "-", s: "b" },
      { t: "+", s: "B" },
      { t: " ", s: "c" },
    ]);
  });
  it("sugere o caminho do teste", () => {
    expect(testPathFor("src/lib/x.ts", "vitest")).toBe("src/lib/x.test.ts");
    expect(testPathFor("app/calc.py", "pytest")).toBe("app/test_calc.py");
  });
  it("compara versões", () => {
    expect(compareVersions("1.6.0", "2.0.1")).toBe("major");
    expect(compareVersions("1.6.0", "1.7.4")).toBe("minor");
    expect(compareVersions("1.6.0", "1.6.2")).toBe("patch");
    expect(compareVersions("2.0.0", "2.0.0")).toBeNull();
    expect(compareVersions("1.0.0", "2.0.0-beta.1")).toBeNull();
  });
});

function fakeAdmin(row: any) {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    maybeSingle: async () => ({ data: row, error: null }),
    then: (res: any) => res({ data: Array.isArray(row) ? row : [row], error: null }),
  };
  return { from: () => chain };
}

describe("só gratuitos para agentes e skills", () => {
  it("recusa modelo pago e aceita grátis", async () => {
    await expect(
      assertFreeTextModel(fakeAdmin({ free: false }), {
        provider_slug: "openrouter",
        model_id: "openai/gpt-5",
      }),
    ).rejects.toThrow(/não está liberado/);
    await expect(
      assertFreeTextModel(fakeAdmin({ free: null }), { provider_slug: "groq", model_id: "llama" }),
    ).resolves.toBeUndefined();
    await expect(
      assertFreeTextModel(fakeAdmin(null), { provider_slug: "deepinfra", model_id: "x" }),
    ).rejects.toThrow();
    await expect(assertFreeTextModel(fakeAdmin(null), null)).resolves.toBeUndefined();
  });
  it("lê as ligações das skills e não quebra sem tabela", async () => {
    const rows = [{ skill_slug: "a", tools: ["web"], provider_slug: "groq", model_id: "m" }];
    expect(await loadSkillBindings(fakeAdmin(rows), ["a"])).toEqual(rows);
    expect(await loadSkillBindings(fakeAdmin(rows), [])).toEqual([]);
    const broken = {
      from: () => {
        throw new Error("no table");
      },
    };
    expect(await loadSkillBindings(broken, ["a"])).toEqual([]);
  });
});

describe("mídia do OmniRoute", () => {
  it("imagem: lê b64_json e manda o modelo escolhido", async () => {
    vi.stubEnv("NEXUS_AI_BASE_URL", "https://omni.fly.dev");
    vi.stubEnv("NEXUS_AI_API_KEY", "k");
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      expect(url).toBe("https://omni.fly.dev/v1/images/generations");
      expect(JSON.parse(init.body).model).toBe("flux:free");
      return new Response(JSON.stringify({ data: [{ b64_json: btoa("PNGDATA") }] }));
    });
    const { omniImage } = await import("./ai/omni-media.server");
    const r = await omniImage("flux:free", "um lobo dourado");
    expect(r.ok && new TextDecoder().decode(r.bytes)).toBe("PNGDATA");
  });
  it("sem configuração devolve erro claro", async () => {
    vi.stubEnv("NEXUS_AI_BASE_URL", "");
    vi.stubEnv("NEXUS_AI_API_KEY", "");
    const { omniSpeech } = await import("./ai/omni-media.server");
    const r = await omniSpeech("tts:free", "oi");
    expect(r.ok).toBe(false);
  });
});

describe("painel do OmniRoute", () => {
  it("usa o mesmo servidor sem o /v1", async () => {
    const { omniDashboardUrl, normalizeOmniBase } = await import("./ai/omniroute");
    expect(omniDashboardUrl(normalizeOmniBase("https://omni.fly.dev"))).toBe(
      "https://omni.fly.dev/",
    );
    expect(omniDashboardUrl(normalizeOmniBase("https://x.com/proxy/v1/"))).toBe(
      "https://x.com/proxy/",
    );
    expect(omniDashboardUrl(null)).toBeNull();
  });
});

describe("despertador automático", () => {
  it("chama no máximo a cada 5 minutos", async () => {
    const { shouldWake } = await import("../../components/nexus/use-omni-autowake");
    expect(shouldWake(0, 10 * 60_000)).toBe(true);
    expect(shouldWake(1_000_000, 1_000_000 + 60_000)).toBe(false);
    expect(shouldWake(1_000_000, 1_000_000 + 5 * 60_000)).toBe(true);
  });
});

describe("memória do OmniRoute", () => {
  it("só aceita o token certo (e longo)", async () => {
    const { backupAuthorized } = await import("../../routes/api/public/omniroute/backup");
    const t = "abcdefghijklmnop1234";
    expect(backupAuthorized(`Bearer ${t}`, t)).toBe(true);
    expect(backupAuthorized(`Bearer ${t}x`, t)).toBe(false);
    expect(backupAuthorized(null, t)).toBe(false);
    expect(backupAuthorized("Bearer curto", "curto")).toBe(false);
    expect(backupAuthorized("Bearer ", undefined)).toBe(false);
  });
});
