import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { dedupeSpecMedia, forceBrandName, optimizeAssets, parseLogoAnswer, rewriteRefs, thumbnails } from "./media.mjs";

const m = (src) => ({ src, alt: "x" });
test("fotos não se repetem: troca por foto sem uso e a logo nunca vira foto de seção", () => {
  const spec = {
    sections: [
      { type: "hero-layers", id: "a", background: m("assets/a.webp") },
      { type: "split-media", id: "b", media: m("assets/a.webp") },
      { type: "horizontal-gallery", id: "c", items: [{ title: "1", media: m("assets/b.webp") }, { title: "2", media: m("assets/logo.png") }, { title: "3", media: m("assets/b.webp") }, { title: "4", media: m("assets/c.webp") }] },
    ],
  };
  const { changes } = dedupeSpecMedia(spec, ["a.webp", "b.webp", "c.webp", "d.webp", "logo.png"], "logo.png");
  const all = JSON.stringify(spec).match(/[a-z]+\.(webp|png)/g);
  assert.ok(changes >= 2);
  assert.ok(!all.includes("logo.png"), "logo saiu das seções");
  assert.equal(new Set(all).size, all.length, `sem repetição: ${all}`);
});

test("sem fotos sobrando: item repetido sai da galeria (mantém pelo menos 2)", () => {
  const spec = { sections: [{ type: "horizontal-gallery", id: "c", items: [1, 2, 3, 4].map((i) => ({ title: String(i), media: m("assets/a.webp") })) }] };
  dedupeSpecMedia(spec, ["a.webp", "b.webp"], "");
  const items = spec.sections[0].items;
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((x) => x.media.src).sort(), ["assets/a.webp", "assets/b.webp"]);
});

test("nome lido da logo substitui o nome inventado em todo o texto", () => {
  const spec = { brand: { name: "Atelier de Confeitaria", tagline: "Alta confeitaria" }, seo: { title: "Atelier de Confeitaria | Bolos", description: "x" }, sections: [{ type: "text-reveal", id: "t", text: "No Atelier de Confeitaria cada bolo é único" }] };
  forceBrandName(spec, "Doce Matinê");
  assert.equal(spec.brand.name, "Doce Matinê");
  assert.equal(spec.sections[0].text, "No Doce Matinê cada bolo é único");
  assert.match(spec.seo.title, /^Doce Matinê/);
});

test("resposta da IA sobre a logo", () => {
  assert.deepEqual(parseLogoAnswer('ok {"logos":[{"n":3,"name":"Doce  Matinê"}],"photos":[1,2]}', 4), { logoIndex: 2, name: "Doce Matinê" });
  assert.equal(parseLogoAnswer('{"logos":[{"n":9,"name":"X"}]}', 4), null);
  assert.equal(parseLogoAnswer("nada", 4), null);
});

test("foto pesada vira WebP leve e o código do projeto é atualizado", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-media-"));
  fs.mkdirSync(path.join(dir, "public", "assets"), { recursive: true });
  fs.mkdirSync(path.join(dir, "src", "content"), { recursive: true });
  const noise = Buffer.alloc(2400 * 1800 * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = ((i % 7200) / 30 + Math.random() * 60) & 255;
  await sharp(noise, { raw: { width: 2400, height: 1800, channels: 3 } }).png().toFile(path.join(dir, "public", "assets", "bolo.png"));
  fs.writeFileSync(path.join(dir, "src", "content", "site.json"), JSON.stringify({ a: "assets/bolo.png" }));
  const before = fs.statSync(path.join(dir, "public", "assets", "bolo.png")).size;
  const map = await optimizeAssets(dir, ["bolo.png"]);
  assert.deepEqual(map, { "bolo.png": "bolo.webp" });
  const after = fs.statSync(path.join(dir, "public", "assets", "bolo.webp")).size;
  assert.ok(after < before / 2, `${before} → ${after}`);
  assert.equal((await sharp(path.join(dir, "public", "assets", "bolo.webp")).metadata()).width, 1800);
  assert.equal(rewriteRefs(dir, map), 1);
  assert.match(fs.readFileSync(path.join(dir, "src", "content", "site.json"), "utf8"), /bolo\.webp/);
  const th = await thumbnails([path.join(dir, "public", "assets", "bolo.webp")]);
  assert.ok(th[0].b64.length < 400_000);
});

test("cenas sob medida: foto citada como texto não repete nem usa a logo; galeria do kit perde o repetido", () => {
  const spec = {
    sections: [
      { type: "custom", id: "v", component: "Vitrine", props: { images: ["assets/a.webp", "assets/logo.webp", "assets/a.webp"], hero: { src: "assets/b.webp" } } },
      { type: "horizontal-gallery", id: "g", items: ["a", "b", "c", "d"].map((x) => ({ title: x, media: m(`assets/${x}.webp`) })) },
    ],
  };
  dedupeSpecMedia(spec, ["a.webp", "b.webp", "c.webp", "d.webp", "e.webp", "f.webp", "logo.webp"], "logo.webp");
  const scene = spec.sections[0].props;
  const inScene = [...scene.images, scene.hero.src];
  assert.equal(new Set(inScene).size, inScene.length, inScene.join());
  assert.ok(!inScene.some((x) => x.includes("logo")));
  const gal = spec.sections[1].items.map((i) => i.media.src);
  assert.equal(new Set(gal).size, gal.length, gal.join());
  assert.ok(!gal.some((x) => inScene.includes(x)), `${gal.join()} | ${inScene.join()}`);
  assert.ok(gal.length >= 2);
});

test("stripInventedFacts tira horário/endereço que o cliente não deu", async () => {
  const { stripInventedFacts } = await import("./media.mjs");
  const spec = { brand: { city: "Santo André, SP" }, contact: { hours: "Terça a Domingo das 18h às 23h", address: "Rua das Flores, 120" }, sections: [{ type: "location", address: "Santo André, SP", hours: "18h às 23h" }] };
  const r = stripInventedFacts(spec, "pizzaria em Santo André, WhatsApp 5511936200449");
  assert.equal(spec.contact.hours, "");
  assert.equal(spec.contact.address, "Santo André, SP");
  assert.equal(spec.sections[0].address, "Santo André, SP");
  assert.equal(spec.sections[0].hours, "");
  assert.equal(r.length, 3);
  const ok = { brand: {}, contact: { hours: "Seg a Sex 18h às 23h", address: "Rua Coronel Oliveira, 45" }, sections: [] };
  stripInventedFacts(ok, "abrimos seg a sex das 18h às 23h, ficamos na Rua Coronel Oliveira 45");
  assert.equal(ok.contact.hours, "Seg a Sex 18h às 23h");
  assert.equal(ok.contact.address, "Rua Coronel Oliveira, 45");
});

test("stripForeignNames tira nome de referência estudada do texto do site", async () => {
  const { stripForeignNames } = await import("./media.mjs");
  const spec = { brand: { name: "Forno di Napoli" }, sections: [{ type: "about", title: "Feito como na Diferenciadus", media: { src: "assets/diferenciadus.png" } }] };
  assert.equal(stripForeignNames(spec, ["Diferenciadus-site-painel", "Diferenciadus", "risko.vexion.site"], "Forno di Napoli"), 1);
  assert.equal(spec.sections[0].title, "Feito como na Forno di Napoli");
  assert.equal(spec.sections[0].media.src, "assets/diferenciadus.png");
});

test("ajuste rápido troca só textos/valores, nunca tipo/componente", async () => {
  const { applyQuickEdits } = await import("./build.mjs");
  const spec = { theme: { accent: "#ff6600" }, sections: [{ type: "hero-split", id: "hero", cta: "Conheça a Fermentação" }, { type: "custom", component: "Conheça" }] };
  const n = applyQuickEdits(spec, [{ find: "Conheça a Fermentação", replace: "Ver o cardápio" }, { find: "#ff6600", replace: "#c0392b" }, { find: "hero", replace: "x" }]);
  assert.equal(spec.sections[0].cta, "Ver o cardápio");
  assert.equal(spec.theme.accent, "#c0392b");
  assert.equal(spec.sections[0].type, "hero-split");
  assert.equal(spec.sections[1].component, "Conheça");
  assert.equal(n, 2);
});
