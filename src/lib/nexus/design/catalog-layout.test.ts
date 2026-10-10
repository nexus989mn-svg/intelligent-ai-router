import { describe, expect, it } from "bun:test";
import { catalogLayout, catalogPageItems, catalogColumns } from "./catalog-layout";
import { parseBrief } from "./brief";
import { composeSvg } from "./composer.server";
import type { ArtDirection } from "./director.server";

const direction: ArtDirection = {
  concept: "Coleção editorial", palette: ["#FAFAF7", "#202020", "#CF334F"], typography: "Serif + sans",
  layout: "lookbook editorial assimétrico", styleWords: ["editorial"], recipe: ["ritmo visual da referência"],
  pages: [], negative: "watermark", titleFamily: "Georgia, serif", bodyFamily: "Arial, sans-serif",
};

describe("instruction-led catalogs", () => {
  it("preserves the entire brief, including layout instructions without section labels", () => {
    const spec = parseBrief("Criar catálogo com grade de duas colunas, sem foto", { niche: "moda", kind: "catalog" });
    expect(spec.notes).toContain("grade de duas colunas");
    expect(catalogLayout(spec, direction)).toBe("product-grid");
  });
  it("keeps contiguous item order with no omissions or duplicates", () => {
    const spec = parseBrief("catálogo", { kind: "catalog", items: ["A", "B", "C", "D", "E"], pages: 3 });
    expect([1, 2, 3].flatMap((page) => catalogPageItems(spec, page))).toEqual(spec.items);
  });
  it("supports explicit three-column grids without changing the page count", () => {
    const spec = parseBrief("grade de 3 colunas", { kind: "catalog", pages: 2 });
    expect(catalogColumns(spec, "product-grid", 6)).toBe(3);
    expect(spec.pages).toBe(2);
  });
  it("does not route barber catalogs through a poster or put text on a full-page image", () => {
    const spec = parseBrief("Catálogo em tabela de serviços", {
      kind: "catalog", niche: "barbearia", brand: "Navalha Nobre", pages: 1,
      items: ["Corte clássico R$ 45,00", "Barba completa R$ 35,00"], contacts: ["@navalhanobre"],
    });
    const svg = composeSvg(spec, direction, { page: 1, label: "Serviços", prompt: "" }, 896, 1280, "data:image/png;base64,AAAA");
    expect(svg).toContain('data-layout="service-list"');
    expect(svg).toContain('data-content="Corte clássico R$ 45,00"');
    expect(svg).not.toContain("linearGradient");
    expect(svg).not.toContain('height="1280" preserveAspectRatio="xMidYMid slice"');
  });
  it("fits long copy and rejects overcrowding rather than truncating mandatory text", () => {
    const spec = parseBrief("catálogo sem foto", { kind: "catalog", brand: "Coleção & Companhia", pages: 1, items: ["Camisa em linho natural com mangas longas e acabamento artesanal R$ 189,90"], copy: ["Coleção feita para acompanhar todos os seus momentos"], contacts: ["@colecao"] });
    const svg = composeSvg(spec, direction, { page: 1, label: "Coleção", prompt: "" }, 896, 1280);
    expect(svg).toContain('data-content="Coleção &amp; Companhia"');
    expect(svg).toContain('data-content="Coleção feita para acompanhar todos os seus momentos"');
    expect(() => composeSvg({ ...spec, items: Array(50).fill("Produto obrigatório com descrição longa") }, direction, { page: 1, label: "Coleção", prompt: "" }, 896, 1280)).toThrow();
  });
});