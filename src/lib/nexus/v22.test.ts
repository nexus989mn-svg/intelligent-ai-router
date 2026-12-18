import { describe, expect, it } from "vitest";
import { pickTeam, versionOf, parsePuterUsage } from "./puter-team.server";
import { dHash, hamming } from "./media-ref";
import { fingerprint, fnv as fnvTs, normLine as normTs } from "./build-ref";
import { skillSections } from "./build.server";
import { mergeDeepResults } from "./security-lab/deep";
import { API_CATALOG, openApiSpec } from "./api/catalog";
import { signBody } from "./api/keys.server";
// @ts-expect-error módulo .mjs do runner, sem tipos
import { fnv as fnvJs, normLine as normJs } from "../../../tools/nexus-build/build.mjs";

describe("V22", () => {
  it("time do Puter: pega a versão mais nova de cada família para cada papel", () => {
    const t = pickTeam([
      "claude-sonnet-4-6",
      "claude-sonnet-5",
      "openai/gpt-5.1-codex",
      "openai/gpt-5.3-codex",
      "openai/gpt-5.1-codex-mini",
      "google/gemini-2.5-pro",
      "google/gemini-3.1-pro-preview",
      "google/gemini-2.5-flash-image-preview",
      "deepseek/deepseek-r1",
      "x-ai/grok-4",
    ]);
    expect(t.design[0]).toBe("claude-sonnet-5");
    expect(t.logic[0]).toBe("openai/gpt-5.3-codex");
    expect(t.logic).not.toContain("openai/gpt-5.1-codex-mini");
    expect(t.review[0]).toBe("google/gemini-3.1-pro-preview");
    expect(t.vision.join()).not.toContain("image-preview");
    expect(t.reserve.length).toBeGreaterThan(0);
    expect(versionOf("google/gemini-3.1-pro")).toBeGreaterThan(versionOf("google/gemini-2.5-pro"));
  });

  it("cota do Puter em porcentagem (microcentavos)", () => {
    const u = parsePuterUsage({ allowanceInfo: { monthUsageAllowance: 50_000_000, remaining: 12_500_000 }, usage: { "claude-sonnet-5": { cost: 30_000_000, count: 4 } } });
    expect(u).toMatchObject({ percent: 75, allowanceUsd: 0.5, usedUsd: 0.375 });
    expect(u!.byApi[0]).toMatchObject({ name: "claude-sonnet-5", count: 4 });
    expect(parsePuterUsage({})).toBeNull();
  });

  it("impressão digital de imagem: igual = 0, invertida = longe", () => {
    const g = Array.from({ length: 72 }, (_, i) => (i * 37) % 255);
    const h = dHash(g);
    expect(h).toMatch(/^[0-9a-f]{16}$/);
    expect(hamming(h, h)).toBe(0);
    expect(hamming(h, dHash(g.map((x) => 255 - x)))).toBeGreaterThan(30);
  });

  it("trava contra cópia: navegador e runner fazem a mesma conta", () => {
    const line = "   const titulo = document.querySelector('.hero-title-principal');  ";
    expect(normTs(line)).toBe(normJs(line));
    expect(fnvTs(normTs(line)!)).toBe(fnvJs(normJs(line)));
    expect(normTs("import x from 'y'; // nada de muito importante aqui")).toBeNull();
    expect(fingerprint([{ path: "src/a.tsx", content: `${line}\n${line}` }])).toHaveLength(1);
  });

  it("skills: só as seções pedidas, dentro do limite", () => {
    const t = "## 1. A\naaa\n## 7. Design\nbbb\n## 8. Scroll\nccc";
    expect(skillSections(t, ["7.", "8."], 100)).toBe("## 7. Design\nbbb\n## 8. Scroll\nccc");
    expect(skillSections(t, ["7."], 8).length).toBeLessThanOrEqual(8);
  });

  it("auditoria pela API: resultado do scanner vira o relatório", () => {
    const m = mergeDeepResults([], {
      findings: [],
      scanner: {
        findings: [{ id: "f1", severity: "alta", category: "codigo", title: "x", file: "a.ts", line: 1, evidence: "", fix: "", source: "scanner", confirmed: true }],
        ai: [{ id: "a1", severity: "media", category: "codigo", title: "y", file: "b.ts", line: 2, evidence: "", fix: "", source: "ia", confirmed: false, verified: true }],
        surface: [{ path: "/api/x" }],
        defenses: [],
        files: 12,
      },
    });
    expect(m.findings).toHaveLength(2);
    expect(m.extra).toMatchObject({ files: 12, surface: [{ path: "/api/x" }] });
  });

  it("catálogo e OpenAPI cobrem as APIs novas", () => {
    for (const p of ["/api/public/v1/security/audits", "/api/public/v1/projects/build", "/api/public/v1/dev/review", "/api/public/v1/embeddings", "/api/public/v1/jobs/{id}"])
      expect(API_CATALOG.some((e) => e.path === p)).toBe(true);
    const spec = openApiSpec("https://x");
    expect(spec.paths["/api/public/v1/security/audits/{id}"].get.parameters[0].name).toBe("id");
  });

  it("assinatura do callback é HMAC-SHA256 conferível", async () => {
    // HMAC_SHA256("key", "The quick brown fox jumps over the lazy dog")
    expect(await signBody("The quick brown fox jumps over the lazy dog", "key")).toBe(
      "sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
    );
  });
});
