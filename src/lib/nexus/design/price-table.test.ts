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