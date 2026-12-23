import test from "node:test";
import assert from "node:assert/strict";
import { validateSpec, SECTION_TYPES } from "./engine.mjs";

const base = (sections) => ({
  brand: { name: "Traço & Papel", tagline: "Papelaria" }, seo: { title: "Traço & Papel", description: "Papelaria em Santo André" },
  theme: { mode: "light", bg: "#f4efe4", surface: "#ffffff", text: "#1d2420", muted: "#5d584d", accent: "#2e933c", accentText: "#ffffff", fontDisplay: "Fraunces", fontBody: "DM Sans", radius: 14, grain: false },
  contact: { whatsapp: "5511936200449" }, sections,
});

test("V59: imersão e loja estão no catálogo", () => {
  assert.ok(SECTION_TYPES.includes("immersion"));
  assert.ok(SECTION_TYPES.includes("shop"));
});

test("V59: imersão sem foto do resultado é recusada; com foto passa", () => {
  const media = ["assets/resultado.webp", "assets/lapis.webp"];
  const st = [{ title: "Esboce", text: "Grafite macio.", tool: "lápis", label: "grafite 2B" }, { title: "Contorne", text: "Caneta fina.", tool: "caneta" }, { title: "Pinte", text: "Lápis de cor.", tool: "lápis de cor" }];
  const bad = validateSpec(base([{ type: "immersion", id: "ritual", title: "Veja nascer", stages: st, result: { src: "", alt: "x" } }]), { media });
  assert.ok(bad.errors.some((e) => /result/.test(e)));
  const ok = validateSpec(base([{ type: "immersion", id: "ritual", title: "Veja nascer", stages: st, result: { src: "assets/resultado.webp", alt: "Desenho" }, items: [{ label: "Lápis", media: { src: "assets/lapis.webp", alt: "Lápis" } }] }]), { media });
  const sec = ok.spec.sections.find((s) => s.type === "immersion");
  assert.equal(sec.result.src, "assets/resultado.webp");
  assert.equal(sec.stages.length, 3);
  assert.equal(sec.items[0].label, "Lápis");
});

test("V59: loja aceita itens com e sem preço", () => {
  const r = validateSpec(base([{ type: "shop", id: "loja", title: "Loja", items: [{ name: "Lápis", price: "R$ 6,90", media: { src: "", alt: "" } }, { name: "Caderno", price: "consulte", media: { src: "", alt: "" } }] }]), { media: [] });
  const sec = r.spec.sections.find((s) => s.type === "shop");
  assert.equal(sec.items[0].price, "R$ 6,90");
  assert.equal(sec.items[1].price, undefined);
});
