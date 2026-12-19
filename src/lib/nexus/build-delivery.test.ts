import { describe, expect, it } from "vitest";
import { buildDeliveryState } from "./build-delivery";

describe("entrega de projetos", () => {
  it("ZIP com conferência reprovada continua falhado e preserva o diagnóstico", () => {
    expect(buildDeliveryState(false, "menu não abre")).toEqual({ status: "failed", stage: "correção pendente", error: "menu não abre" });
  });
  it("só verificações aprovadas declaram pronto", () => {
    expect(buildDeliveryState(true, "erro antigo")).toEqual({ status: "succeeded", stage: "pronto", error: null });
  });
});