import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseBrief } from "./brief";
import { catalogLayout, catalogColumns, catalogPageItems } from "./catalog-layout";
import { isPriceTableRequest, priceTableRow, usesPriceTable } from "./price-table";
import type { ArtDirection } from "./director.server";

describe("requested price tables", () => {
  it("recognizes the requested table in all three caller languages", () => {
    for (const text of ["Tabela de preço", "Tabela de preços", "Tabela de valores", "Price table", "Tabla de precios"]) {
      assert.equal(isPriceTableRequest(text), true, text);
    }
    assert.equal(isPriceTableRequest("Catálogo editorial de moda"), false);
  });
  it("prioritizes table instructions over reference grids and poster presets", () => {
    const spec = parseBrief("Criar tabela de preço para Instagram", { kind: "social_post", items: ["Corte R$ 45,00"] });
    assert.equal(usesPriceTable(spec), true);
    assert.equal(catalogLayout(spec, { layout: "lookbook editorial em grade" } as ArtDirection), "price-table");
    assert.equal(catalogColumns(spec, "price-table", 6), 1);
  });
  it("keeps a standalone requested table on one page by default", () => {
    const spec = parseBrief("Tabela de preços", { items: ["Corte R$ 45,00", "Barba R$ 35,00", "Corte + Barba R$ 70,00"] });
    assert.equal(spec.kind, "catalog");
    assert.equal(spec.pages, 1);
    assert.deepEqual(catalogPageItems(spec, 1), spec.items);
  });
  it("preserves exact customer amounts and combo names in separate columns", () => {
    assert.deepEqual(priceTableRow("Corte + Barba R$ 70,00"), { item: "Corte + Barba", price: "R$ 70,00", original: "Corte + Barba R$ 70,00" });
    assert.deepEqual(priceTableRow("Consulta — € 120,50"), { item: "Consulta", price: "€ 120,50", original: "Consulta — € 120,50" });
    assert.equal(priceTableRow("Manicure 35,00").price, "35,00");
  });
  it("never invents a price for a supplied item without one", () => {
    assert.deepEqual(priceTableRow("Avaliação sob consulta"), { item: "Avaliação sob consulta", price: null, original: "Avaliação sob consulta" });
  });
  it("routes the priced service catalog shown by the user as a table, not a photographic listing", () => {
    const spec = parseBrief("Catálogo de Serviços – Navalha Nobre", { kind: "catalog", items: ["Corte clássico R$ 45,00", "Barba R$ 35,00", "Corte + Barba R$ 70,00"], pages: 1 });
    assert.equal(usesPriceTable(spec), true);
    assert.deepEqual(catalogPageItems(spec, 1), ["Corte clássico R$ 45,00", "Barba R$ 35,00", "Corte + Barba R$ 70,00"]);
  });
});
describe("art-directed price tables", async () => {
  const { composePriceTableArt, PRICE_TABLE_VARIANTS } = await import("./price-table-art");
  const spec = parseBrief("Tabela de preços", { niche: "barbearia", brand: "Navalha Nobre", items: ["Corte + Barba R$ 70,00", "Pezinho R$ 10,00", "Avaliação sob consulta"], contacts: ["(11) 99999-1234"], copy: ["Agende seu horário"], format: "story" } as any);
  const direction = { palette: [], styleWords: [], recipe: [], pages: [], layout: "", concept: "" } as unknown as ArtDirection;
  for (const variant of PRICE_TABLE_VARIANTS) {
    it(`prints every supplied row, price and contact literally in the ${variant} composition`, () => {
      const svg = composePriceTableArt({ spec, direction, page: { page: 1, label: "p", prompt: "" }, items: spec.items, width: 768, height: 1344, variant });
      for (const text of ["Corte + Barba R$ 70,00", "Pezinho R$ 10,00", "Avaliação sob consulta", "(11) 99999-1234", "Agende seu horário", "Navalha Nobre"]) {
        assert.ok(svg.includes(`data-content="${text.replaceAll("+", "+")}"`), `${variant}: ${text}`);
      }
      assert.ok(svg.includes(">R$ 70,00<") || svg.includes(">70,00<"), `${variant}: amount`);
      assert.equal(/R\$\s*\d/.test(svg.match(/Avaliação sob consulta[^]*?<\/g>/)?.[0] ?? ""), false, `${variant}: no invented price`);
    });
  }
});
