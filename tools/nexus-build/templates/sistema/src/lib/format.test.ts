import { describe, expect, it } from "vitest";
import { brl } from "./format";

describe("formatação", () => {
  it("mostra reais", () => {
    expect(brl(10).replace(/\s/g, " ")).toBe("R$ 10,00");
  });
});
