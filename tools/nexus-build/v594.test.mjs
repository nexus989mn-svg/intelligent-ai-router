import test from "node:test";
import assert from "node:assert/strict";
import { compareTokens, copiedTheme, studyBrief } from "./copy-app.mjs";
import { validateApp } from "./engine-app.mjs";

const tk = { bg: "#f1f5f9", surface: "#ffffff", text: "#0f172a", muted: "#64748b", line: "#e2e8f0", accent: "#0ea5e9", radius: 6, font: "Poppins", layout: "sidebar", mode: "light", side: "#1e293b", sideText: "#cbd5e1", dense: true };

test("V59.4: visual medido vira tema copiado e passa na conferência do motor", () => {
  const theme = copiedTheme(tk);
  const { spec } = validateApp({ app: { name: "AutoFix" }, theme, entities: [{ key: "clientes", label: "Clientes", access: "team", fields: [{ key: "nome", label: "Nome", type: "text" }, { key: "cidade", label: "Cidade", type: "text" }] }] });
  assert.equal(spec.theme.font, "Poppins");
  assert.equal(spec.theme.accent, "#0ea5e9");
  assert.equal(spec.theme.layout, "sidebar");
  assert.equal(spec.theme.palette.side, "#1e293b");
  assert.equal(spec.theme.style, "solid");
});

test("V59.4: sem cópia, fonte fora da lista continua recusada", () => {
  const { spec, errors } = validateApp({ app: { name: "X" }, theme: { font: "Poppinz Fake" }, entities: [] });
  assert.equal(spec.theme.font, "Inter");
  assert.ok(errors.some((e) => /theme.font/.test(e)));
});

test("V59.4: comparação acusa só diferença que conta", () => {
  assert.deepEqual(compareTokens(tk, { ...tk, bg: "#f2f6fa" }), []);
  assert.equal(compareTokens(tk, { ...tk, accent: "#6d5efc", layout: "topbar" }).length, 2);
});

test("V59.4: o estudo vira instrução com telas, colunas e números", () => {
  const b = studyBrief({ url: "http://x", screens: [{ url: "http://x/c", title: "Clientes", nav: [{ text: "Clientes" }], tables: [{ headers: ["Nome", "Cidade"], rows: [] }], forms: [], kpis: [{ label: "Ativos", value: "264" }] }] });
  assert.match(b, /colunas: Nome \| Cidade/);
  assert.match(b, /Ativos = 264/);
});
