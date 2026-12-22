import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBlueprint, validateBlueprint } from "./engine-free.mjs";

const good = {
  name: "Jogo da Memória",
  summary: "Jogo de pares com cartas.",
  kind: "jogo",
  theme: { mode: "dark", accent: "#ff5a7a", font: "Outfit" },
  storage: "navegador",
  pieces: [
    { id: "app", title: "Tela", does: "App monta o tabuleiro e o placar usando board e regras", files: ["src/App.tsx", "src/app.css"], depends: ["tabuleiro", "regras"], test: "browser" },
    { id: "tabuleiro", title: "Tabuleiro", does: "Board({cards,onFlip}) desenha as cartas e chama onFlip(i)", files: ["src/Board.tsx"], depends: ["regras"], test: "browser" },
    { id: "regras", title: "Regras", does: "newGame(n), flip(state,i) → state; pares, jogadas e fim de jogo", files: ["src/game.ts", "src/game.test.ts"], depends: [], test: "unit" },
  ],
  acceptance: [{ name: "Começar", steps: [{ do: "click", text: "Começar" }, { do: "expect", text: "Jogadas: 0" }, { do: "press", key: "Space" }] }],
};

test("desenho bom: peças em ordem de construção, app por último", () => {
  const { bp, errors } = validateBlueprint(good);
  assert.deepEqual(errors, []);
  assert.deepEqual(bp.pieces.map((p) => p.id), ["regras", "tabuleiro", "app"]);
  assert.equal(bp.acceptance[0].steps[2].key, " ");
});

test("arquivos perigosos, repetidos ou fora de src são recusados", () => {
  const g = structuredClone(good);
  g.pieces[1].files = ["../../etc/passwd.ts", "src/main.tsx", "src/game.ts", "src/Board.tsx"];
  const { bp, errors } = validateBlueprint(g);
  assert.ok(errors.some((e) => /passwd/.test(e)));
  assert.ok(errors.some((e) => /main\.tsx/.test(e)));
  assert.ok(errors.some((e) => /já é da peça/.test(e)));
  assert.ok(bp.pieces.find((p) => p.id === "tabuleiro").files.includes("src/Board.tsx"));
  assert.ok(!bp.pieces.some((p) => p.files.some((f) => f.includes(".."))));
});

test("sem lógica testada, sem app, círculo e roteiro sem prova viram erro", () => {
  const g = structuredClone(good);
  g.pieces = [
    { id: "aa", title: "A", does: "componente A que usa B para mostrar algo", files: ["src/A.tsx"], depends: ["bb"], test: "browser" },
    { id: "bb", title: "B", does: "componente B que usa A para mostrar algo", files: ["src/B.tsx"], depends: ["aa"], test: "browser" },
  ];
  g.acceptance = [{ name: "x", steps: [{ do: "click", text: "Ok" }] }];
  const { errors } = validateBlueprint(g);
  for (const want of [/círculo/, /Falta a peça final/, /test "unit"/, /expect/]) assert.ok(errors.some((e) => want.test(e)), String(want));
});

test("a Nexus recusa o desenho ruim e pede de novo", async () => {
  const answers = ['{"pieces":[{"id":"x","files":["src/App.tsx"]}]}', JSON.stringify(good)];
  const prompts = [];
  const { bp } = await makeBlueprint({ brief: "jogo da memória" }, { askText: async (_s, u) => (prompts.push(u), answers.shift()), event() {} });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /recusada/);
  assert.equal(bp.pieces.at(-1).id, "app");
});
