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
