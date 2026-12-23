import test from "node:test";
import assert from "node:assert/strict";
import { completeSpec, contrast, makeSpec, parseJson, specGuide, validateSpec } from "./engine.mjs";

const good = () => ({
  brand: { name: "Maison Étoile", tagline: "Confeitaria de autor", city: "Santo André" },
  seo: { title: "Maison Étoile", description: "Doces de autor" },
  theme: { mode: "dark", bg: "#0e0c0b", surface: "#1a1614", text: "#f5efe8", muted: "#b8aea4", accent: "#d4a24c", fontDisplay: "Fraunces", fontBody: "Manrope", radius: 16 },
  contact: { whatsapp: "11936200449", instagram: "@maisonetoile" },
  sections: [
    { type: "hero-layers", id: "inicio", nav: "Início", title: "Doces que contam histórias", cta: "Encomendar", background: { src: "assets/hero.png", alt: "bolo" } },
    { type: "text-reveal", id: "manifesto", text: "Cada camada é pensada para virar memória na sua mesa de domingo" },
    { type: "scroll-story", id: "como", nav: "Como fazemos", title: "Do forno à sua mesa", steps: [1, 2, 3].map((i) => ({ title: `Passo real ${i}`, text: "Massa feita no dia", media: { src: "hero.png", alt: "" } })) },
    { type: "horizontal-gallery", id: "vitrine", nav: "Vitrine", title: "Nossa vitrine", items: [1, 2, 3, 4].map((i) => ({ title: `Entremet ${["Noir", "Rouge", "Blanc", "Vert"][i - 1]}`, media: { src: "assets/nao-existe.png", alt: "" } })) },
    { type: "feature-grid", id: "porque", nav: "Diferenciais", title: "Por que nós", items: [{ title: "Chocolate belga", text: "Origem rastreada" }, { title: "Frutas da estação", text: "Compradas no dia" }, { title: "Entrega", text: "Em Santo André" }] },
    { type: "contact", id: "contato", nav: "Contato", title: "Faça sua encomenda" },
  ],
});
const ctx = { media: ["assets/hero.png"], facts: "Confeitaria Maison Étoile, WhatsApp 11936200449, Instagram @maisonetoile" };

test("plano bom passa; foto inexistente é apagada e o modelo é avisado", () => {
  const v = validateSpec(good(), ctx);
  assert.equal(v.spec.contact.whatsapp, "5511936200449");
  assert.equal(v.spec.sections[2].steps[0].media.src, "assets/hero.png"); // nome solto vira assets/
  assert.equal(v.spec.sections[3].items[0].media.src, "");
  assert.ok(v.errors.some((e) => /nao-existe/.test(e)));
});

test("a Nexus apaga contato inventado e recusa texto genérico e tipo desconhecido", () => {
  const g = good();
  g.contact = { whatsapp: "5511999998888", instagram: "@outro", email: "x@y.com" };
  g.sections[4].items[0] = { title: "Item 1", text: "Descrição curta." };
  g.sections.push({ type: "carrossel-3d", id: "x" });
  const v = validateSpec(g, ctx);
  assert.equal(v.spec.contact.whatsapp, "");
  assert.equal(v.spec.contact.instagram, "");
  assert.equal(v.spec.contact.email, "");
  assert.ok(v.errors.some((e) => /não foi informado/.test(e)));
  assert.ok(v.errors.some((e) => /genérico/.test(e)));
  assert.ok(v.errors.some((e) => /tipo desconhecido/.test(e)));
});

test("cores ilegíveis são corrigidas e o texto do botão escolhe preto ou branco", () => {
  const g = good();
  g.theme = { mode: "dark", bg: "#111111", text: "#222222", muted: "#1a1a1a", accent: "#1d4ed8", fontDisplay: "Comic Sans" };
  const t = validateSpec(g, ctx).spec.theme;
  assert.ok(contrast(t.text, t.bg) >= 7);
  assert.ok(contrast(t.muted, t.bg) >= 4.5);
  assert.equal(t.accentText, "#ffffff");
  assert.equal(t.fontDisplay, "Playfair Display");
});

test("estrutura: sem abertura nem cena, a Nexus completa", () => {
  const g = good();
  g.sections = g.sections.filter((x) => !/hero|scroll|horizontal/.test(x.type));
  const v = validateSpec(g, ctx);
  assert.ok(v.errors.some((e) => /primeira seção/.test(e)));
  assert.ok(v.errors.some((e) => /cena assinatura/.test(e)));
  const c = completeSpec(v.spec);
  assert.match(c.sections[0].type, /^hero-/);
  assert.ok(c.sections.some((x) => x.type === "scroll-story"));
});

test("lê JSON no meio de texto e cercas de código", () => {
  assert.deepEqual(parseJson('Aqui está:\n```json\n{"a":{"b":"}"}}\n```\nobrigado'), { a: { b: "}" } });
  assert.equal(parseJson("sem json"), null);
});

test("makeSpec: recusa a 1ª resposta errada, aceita a 2ª e nunca pede código", async () => {
  const calls = [];
  const bad = good();
  bad.sections = [{ type: "feature-grid", id: "a", title: "x", items: [] }];
  const answers = [`isto não é json`, JSON.stringify(bad), JSON.stringify(good())];
  const r = await makeSpec({ brief: "confeitaria", plan: "", media: ctx.media, facts: ctx.facts }, {
    askText: async (system, user) => {
      calls.push({ system, user });
      return answers.shift();
    },
  });
  assert.equal(calls.length, 3);
  assert.match(calls[1].user, /recusada pela conferência/);
  assert.match(calls[0].system, /Você NÃO escreve código/);
  assert.equal(r.spec.brand.name, "Maison Étoile");
  assert.ok(specGuide().includes("scroll-story"));
});

import { specRank } from "./engine.mjs";
test("V49: plano completo com 4 avisos vale mais que plano de 3 seções", () => {
  const full = { spec: { sections: Array.from({ length: 11 }, () => ({})) }, errors: ["a", "b", "c", "d"] };
  const tiny = { spec: { sections: Array.from({ length: 3 }, () => ({})) }, errors: ["x", "y"] };
  assert.ok(specRank(full) < specRank(tiny));
});
