import test from "node:test";
import assert from "node:assert/strict";
import { ensureScenes, parseScenes, sceneDirectorGuide, sceneGuide, validateSpec } from "./engine.mjs";
import { sceneJumps } from "./build.mjs";

test("diretor de cena: nomes viram PascalCase únicos, fotos só as que existem, roteiro curto é recusado", () => {
  const out = parseScenes(
    { scenes: [
      { name: "caixa de presente", description: "A caixa fechada solta o laço, a tampa sobe e o bolo aparece por dentro.", media: ["assets/bolo.png", "assets/nao-existe.png"] },
      { name: "Caixa de Presente", description: "Outra caixa com laço que abre de outro jeito ao rolar a página." },
      { name: "x", description: "curto" },
    ] },
    ["assets/bolo.png"],
    [],
  );
  assert.deepEqual(out.map((s) => s.name), ["CaixaDePresente", "CaixaDePresente2"]);
  assert.deepEqual(out[0].media, ["assets/bolo.png"]);
});

test("diretor e guia pedem fidelidade ao pedido e cobrem as técnicas (sem catálogo fixo)", () => {
  assert.match(sceneDirectorGuide(), /Nunca troque por algo mais simples/);
  assert.match(sceneDirectorGuide({ learned: [{ name: "FumacaForno", doc: "fumaça" }] }), /FumacaForno/);
  const g = sceneGuide({ scene: { name: "CaixaDePresente", request: "caixa que abre", description: "roteiro", technique: "", interaction: "scroll-pin", media: [], mobile: "" }, brief: "x" });
  for (const must of ["src/kit/custom/CaixaDePresente.tsx", "useScene", "prefers-reduced-motion", "Carrossel 3D", "pular para o fim", "transform, opacity"]) assert.ok(g.includes(must), must);
});

test("cena criada sempre entra no site, depois da seção indicada", () => {
  const spec = { sections: [{ type: "hero-split", id: "inicio" }, { type: "faq", id: "duvidas" }] };
  const out = ensureScenes(spec, [{ name: "CaixaDePresente", after: "hero", example: { title: "Abra" } }, { name: "Carrossel3D", after: "duvidas", example: {} }]);
  assert.deepEqual(out.sections.map((s) => s.id), ["inicio", "caixa-de-presente", "duvidas", "carrossel3d"]);
  assert.equal(out.sections[1].component, "CaixaDePresente");
  // já estava: não duplica
  assert.equal(ensureScenes(out, [{ name: "CaixaDePresente" }]).sections.length, 4);
});

test("logo do cliente vai para o cabeçalho só se o arquivo existir", () => {
  const raw = { brand: { name: "Maison" }, theme: {}, contact: {}, sections: [] };
  assert.equal(validateSpec(raw, { media: ["assets/logo.webp"], logo: "logo.webp" }).spec.brand.logo, "assets/logo.webp");
  assert.equal(validateSpec(raw, { media: [], logo: "logo.webp" }).spec.brand.logo, undefined);
});

test("detector de cena que pula para o fim", () => {
  assert.equal(sceneJumps([0, 0, 0, 0, 0, 4, 6, 0, 0, 0, 0, 0]), true); // tudo em 2 passos
  assert.equal(sceneJumps([0, 0, 0, 0, 0, 0, 10, 0]), true);
  assert.equal(sceneJumps([0, 0, 1, 1, 3, 4, 2, 4, 5, 4, 1, 0]), false); // avança aos poucos
  assert.equal(sceneJumps([1, 3, 3, 3, 3, 3, 2, 2, 2, 4, 5, 4]), false);
  assert.equal(sceneJumps([0, 0, 0, 1, 0]), false); // pouca informação: não acusa
});
