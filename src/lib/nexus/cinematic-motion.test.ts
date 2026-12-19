import { describe, expect, it } from "vitest";
import { cinematicPose } from "./cinematic-motion";
import { studiesFor, skillSections } from "./build.server";

describe("ensino cinematográfico", () => {
  it("bombons se separam somente após a entrada e nunca ultrapassam a cena", () => {
    expect(cinematicPose(0.35, false).explosion).toBe(0);
    expect(cinematicPose(1, false).explosion).toBe(1);
    expect(cinematicPose(8, false)).toEqual(cinematicPose(1, false));
  });
  it("movimento reduzido mantém a composição inicial sem explosão nem giro", () => {
    expect(cinematicPose(1, true)).toEqual({ progress: 0, explosion: 0, rotation: 0, flow: 0.25 });
  });
  it("o plano recebe receitas e workflow dentro do limite de contexto", () => {
    const text = "# Studio\n## Teaching workflow\nFaça uma cena por vez.\n## Scene recipes\nChocolate escorrendo.\n## Delivery\nNão declarar sem teste.";
    const result = skillSections(text, ["Teaching workflow", "Scene recipes"], 1800);
    expect(result).toContain("Chocolate escorrendo");
    expect(result).not.toContain("## Delivery");
  });
  it("seleciona o estudo do nicho sem apagar a referência original", async () => {
    const rows = [
      { id: "original", kind: "build_ref", prompt: "Barbearia", meta: { study: "Máquina corta cabelo, agenda e barba", active: true } },
      { id: "chocolate", kind: "build_ref", prompt: "Chocolate confeitaria bombons", meta: { study: "Chocolate confeitaria bombons escorrendo explosão", active: true } },
      { id: "perfume", kind: "build_ref", prompt: "Perfume", meta: { study: "Perfume frasco fragrância", active: true } },
    ];
    const db = { from: () => ({ select: () => ({ in: () => ({ order: () => ({ limit: async () => ({ data: rows }) }) }) }) }) };
    const result = await studiesFor(db, "landing", "confeitaria chocolate bombons escorrendo", null);
    expect(result.top[0]?.id).toBe("chocolate");
    expect(result.total).toBe(3);
    expect(rows[0]?.id).toBe("original");
  });
});
