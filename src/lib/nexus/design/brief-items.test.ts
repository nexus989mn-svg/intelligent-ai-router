import { describe, it, expect } from "bun:test";
import { parseBrief, validateDesignContent } from "./brief";

describe("n8n itens", () => {
  it("lê itens {nome, preco, descricao} e não recusa o catálogo", () => {
    const s = parseBrief("Catálogo de bolos", { kind: "catalog", itens: [{ nome: "Bolo Naked Cake", preco: "R$ 150,00 (1kg)" }] });
    expect(s.items).toEqual(["Bolo Naked Cake R$ 150,00 (1kg)"]);
    expect(validateDesignContent(s)).toBeNull();
    expect(s.pages).toBe(1);
  });
});
