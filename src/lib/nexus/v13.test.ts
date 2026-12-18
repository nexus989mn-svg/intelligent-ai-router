import { describe, expect, it } from "vitest";
import { pickAgentSkills, type SkillRow } from "./skills";
import { agentFromHeader, isCodfaxScope } from "./codfax-agents";

const sk = (slug: string, applies_to: string[], triggers: string[] = [], enabled = true): SkillRow =>
  ({ slug, name: slug, description: "", category: "geral", triggers, instructions: `faça ${slug}`, applies_to, enabled }) as SkillRow;

describe("V13: skills dos agentes da CODFAX", () => {
  const rows = [
    sk("venda-zap", ["codfax:sdr"]),
    sk("equipe", ["codfax:*"]),
    sk("proposta", ["codfax:sales"]),
    sk("seo", ["api"], ["seo", "google"]),
    sk("desligada", ["codfax:sdr"], [], false),
    sk("so-chat", ["chat"], ["cliente"]),
  ];
  it("o agente recebe as skills dele e as de todos, nunca as desligadas", () => {
    const got = pickAgentSkills(rows, "oi tudo bem", "sdr").map((s) => s.slug);
    expect(got).toEqual(["venda-zap", "equipe"]);
  });
  it("skill de outro agente não entra; skill da API só se o texto acionar", () => {
    expect(pickAgentSkills(rows, "oi", "finance").map((s) => s.slug)).toEqual(["equipe"]);
    expect(pickAgentSkills(rows, "melhorar seo no google", "finance").map((s) => s.slug)).toEqual(["equipe", "seo"]);
  });
  it("no máximo 2 skills por chamada", () => {
    expect(pickAgentSkills(rows, "seo google", "sdr")).toHaveLength(2);
  });
  it("cabeçalho e escopos só aceitam nomes simples", () => {
    expect(agentFromHeader("SDR")).toBe("sdr");
    expect(agentFromHeader("../x")).toBeNull();
    expect(agentFromHeader(null)).toBeNull();
    expect(isCodfaxScope("codfax:*")).toBe(true);
    expect(isCodfaxScope("codfax:sdr-2")).toBe(true);
    expect(isCodfaxScope("codfax:")).toBe(false);
  });
});
