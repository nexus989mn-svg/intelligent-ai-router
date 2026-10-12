import { describe, expect, it } from "vitest";
import { detectLanguage, resolveCallLanguage, statusMessage } from "./language";
describe("call language", () => {
  it("detects the three panel languages", () => {
    expect(detectLanguage("Quero agendar um corte de cabelo amanhã às 15h")).toBe("pt-BR");
    expect(detectLanguage("Quiero una cita para corte de pelo mañana")).toBe("es");
    expect(detectLanguage("I want to book a haircut appointment for tomorrow")).toBe("en");
    expect(detectLanguage("Create a menu for the pizzeria with prices")).toBe("en");
    expect(detectLanguage("Crear un catálogo para la barbería con los precios")).toBe("es");
  });
  it("explicit field wins", () => {
    expect(resolveCallLanguage({ language: "es-MX" }, ["texto em português"])).toBe("es");
    expect(statusMessage("completed", "en")).toBe("Task completed successfully.");
  });
});

import { parseBrief } from "./design/brief";
import { buildFinalArtPrompt } from "./design/final-art.server";
import { taskMessage, designLanguageRule } from "./language";

describe("end-to-end language rules", () => {
  it("executor messages keep real date/time values per language", () => {
    expect(taskMessage("completed", "pt-BR", "2026-10-12", "15:30")).toBe("Tarefa concluída com sucesso. Agendamento em 12/10/2026 às 15:30.");
    expect(taskMessage("completed", "en", "2026-10-12", "15:30")).toBe("Task completed successfully. Appointment on 10/12/2026 at 15:30.");
    expect(taskMessage("completed", "es", "2026-10-12", "15:30")).toBe("Tarea completada con éxito. Cita el 12/10/2026 a las 15:30.");
    expect(taskMessage("failed", "en", "2026-10-12", "15:30")).toBe("The task could not be completed.");
  });
  it("executor explicit language beats detected text", () => {
    expect(resolveCallLanguage({ language: "en" }, ["Quero agendar corte amanhã"])).toBe("en");
    expect(resolveCallLanguage({}, ["Quiero una cita para corte mañana"])).toBe("es");
  });
  const cases: [string, Record<string, unknown>, string][] = [
    ["Criar flyer para a pizzaria com os preços", {}, "pt-BR"],
    ["Create a flyer for the pizzeria with the prices", {}, "en"],
    ["Crear un flyer para la pizzería con los precios", {}, "es"],
    ["Criar flyer para a pizzaria", { language: "es" }, "es"],
  ];
  for (const [brief, raw, lang] of cases) {
    it(`designer brief → ${lang}`, () => {
      expect(parseBrief(brief, { kind: "flyer", niche: "pizzaria", ...raw }).language).toBe(lang);
    });
  }
  it("designer keeps client strings in another language untranslated", () => {
    const spec = parseBrief("Create a flyer for the pizzeria", { kind: "flyer", niche: "pizzaria", language: "en", brand: "Pizzaria Forno di Napoli", items: ["Margherita Especial R$ 49,90"], copy: ["Sabor que abraça"], contacts: ["(11) 98888-7777"] });
    const prompt = buildFinalArtPrompt(spec, { concept: "c", layout: "l", typography: "t", palette: ["#000"], recipe: [], visualDetails: [] } as never, { page: 1, prompt: "p" }, 0);
    expect(prompt).toContain("Language of the piece: English");
    expect(prompt).toContain("Pizzaria Forno di Napoli");
    expect(prompt).toContain("Margherita Especial R$ 49,90");
    expect(prompt).toContain("Sabor que abraça");
    expect(prompt).toContain("(11) 98888-7777");
    expect(designLanguageRule("es")).toContain("Spanish");
  });
});
