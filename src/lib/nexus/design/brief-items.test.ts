import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseBrief, validateDesignContent } from "./brief";

describe("n8n itens", () => {
  it("lê itens {nome, preco, descricao} e não recusa o catálogo", () => {
    const s = parseBrief("Catálogo de bolos", { kind: "catalog", itens: [{ nome: "Bolo Naked Cake", preco: "R$ 150,00 (1kg)" }] });
    assert.deepEqual(s.items, ["Bolo Naked Cake R$ 150,00 (1kg)"]);
    assert.equal(validateDesignContent(s), null);
    assert.equal(s.pages, 1);
  });
});
