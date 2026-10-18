import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { designDeliveryStatus, publicDesignStatus } from "./delivery";
import { parseBrief, validateDesignContent } from "./brief";

describe("Designer direct delivery", () => {
  it("delivers every generated image without mandatory quality approval", () => {
    assert.equal(designDeliveryStatus([{ url: "https://example.com/catalog.png" }], 1), "completed");
  });
  it("exposes existing quality-review images without rerunning generation", () => {
    assert.equal(publicDesignStatus({ status: "review", stage: "awaiting_final_review", spec: { pages: 1 } }, [{ url: "https://example.com/catalog.png" }]), "completed");
  });
  it("preserves explicit direction interception", () => {
    assert.equal(publicDesignStatus({ status: "review", stage: "awaiting_review" }, []), "review");
  });
  it("does not claim delivery when images are absent", () => {
    assert.equal(designDeliveryStatus([{ url: null }], 1), "failed");
    assert.equal(designDeliveryStatus([{ url: "https://example.com/a.png" }, { url: null }], 2), "partial");
  });
});

describe("actual n8n catalog input", () => {
  const brief = "Material: catálogo de serviços / tabela de preços\nNicho: barbearia\nTítulo: Catálogo de Serviços – Barbearia\nProposta: Perfeito! Vou enviar a proposta para produção.";
  it("does not infer a brand from the next line or print conversation metadata", () => {
    const spec = parseBrief(brief, { pages: 1 });
    assert.equal(spec.brand, undefined);
    assert.deepEqual(spec.copy, ["Catálogo de Serviços – Barbearia"]);
    assert.deepEqual(spec.items, []);
  });
  it("reports missing items instead of creating the blank catalog shown by the caller", () => {
    assert.equal(validateDesignContent(parseBrief(brief))?.code, "design_items_required");
  });
  it("preserves nested structured items and client copy literally", () => {
    const spec = parseBrief(brief, { spec: { brand: "Navalha Nobre", items: ["Corte clássico R$ 45,00", "Barba R$ 35,00"], copy: ["Perfeito!"], pages: 1 } });
    assert.equal(validateDesignContent(spec), null);
    assert.equal(spec.brand, "Navalha Nobre");
    assert.deepEqual(spec.items, ["Corte clássico R$ 45,00", "Barba R$ 35,00"]);
    assert.deepEqual(spec.copy, ["Perfeito!"]);
  });
});