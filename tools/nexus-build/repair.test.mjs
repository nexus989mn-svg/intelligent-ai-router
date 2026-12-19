import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { apply, fixLoop, qualityGate, createStatusQueue } from "./build.mjs";

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-repair-"));
  fs.mkdirSync(path.join(dir, "src"));
  fs.writeFileSync(path.join(dir, "src/App.tsx"), "original\n");
  return dir;
}
const quiet = async () => {};

test("arquivos idênticos e JSON inválido não contam como correção", () => {
  const dir = fixture();
  try {
    assert.deepEqual(apply([{ path: "src/App.tsx", content: "original" }, { path: "broken.json", content: "{" }], dir), []);
    assert.deepEqual(apply([{ path: "src/App.tsx", content: "corrigido" }], dir), ["src/App.tsx"]);
    assert.deepEqual(apply([{ path: "../fora.ts", content: "não" }], dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("erro de build sem alteração termina pendente na primeira tentativa", async () => {
  const dir = fixture();
  let requests = 0;
  try {
    const result = await fixLoop({}, "testes", {
      dir, stage: quiet, event: quiet,
      check: async () => ({ ok: false, log: "src/App.tsx: TS1005" }),
      ask: async () => { requests++; return [{ path: "src/App.tsx", content: "original" }]; },
      apply: (files) => apply(files, dir),
    });
    assert.equal(result.ok, false);
    assert.match(result.log, /TS1005/);
    assert.equal(requests, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("eventos de correção e conclusão são enviados em ordem sem sobreposição", async () => {
  const sent = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const queue = createStatusQueue(async (body) => {
    sent.push(body);
    if (body === "corrigindo") await gate;
  });
  const first = queue("corrigindo");
  const second = queue("arquivo alterado");
  const third = queue("verificado");
  await Promise.resolve();
  assert.deepEqual(sent, ["corrigindo"]);
  release();
  await Promise.all([first, second, third]);
  assert.deepEqual(sent, ["corrigindo", "arquivo alterado", "verificado"]);
});

test("resposta sem alterações muda de rota e pode corrigir o erro real", async () => {
  const dir = fixture();
  const targets = [];
  let checks = 0;
  try {
    const result = await fixLoop({}, "testes", {
      dir, stage: quiet, event: quiet,
      check: async () => ({ ok: ++checks === 2, log: "src/App.tsx: TS1005" }),
      ask: async (_job, _prompt, options) => { targets.push(options.strong); return [{ path: "src/App.tsx", content: options.strong ? "corrigido" : "original" }]; },
      apply: (files) => apply(files, dir),
    });
    assert.equal(result.ok, true);
    assert.deepEqual(targets, [false, "codex"]);
    assert.equal(checks, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("mesmo erro após alterações muda de abordagem e para sem repetir indefinidamente", async () => {
  const dir = fixture();
  const targets = [];
  try {
    const result = await fixLoop({}, "testes", {
      dir, stage: quiet, event: quiet,
      check: async () => ({ ok: false, log: "src/App.tsx: TS1005" }),
      ask: async (_job, prompt, options) => { targets.push(options.strong); if (targets.length > 1) assert.match(prompt, /Mude a abordagem/); return [{ path: "src/App.tsx", content: String(targets.length) }]; },
      apply: (files) => apply(files, dir),
    });
    assert.equal(result.ok, false);
    assert.deepEqual(targets, [false, "codex"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("correção só passa depois de executar a verificação novamente", async () => {
  const dir = fixture();
  let checks = 0;
  try {
    const result = await fixLoop({}, "testes", {
      dir, stage: quiet, event: quiet,
      check: async () => ({ ok: ++checks === 2, log: "src/App.tsx: TS1005" }),
      ask: async () => [{ path: "src/App.tsx", content: "corrigido" }],
      apply: (files) => apply(files, dir),
    });
    assert.equal(result.ok, true);
    assert.equal(checks, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("conferência com cinco problemas e resposta vazia nunca fica pronta", async () => {
  const dir = fixture();
  try {
    const result = await qualityGate({ type: "landing" }, { ok: true, fixes: [] }, [], {
      dir, stage: quiet, event: quiet,
      inspect: async () => ["360px: conteúdo estoura", "390px: conteúdo estoura", "768px: conteúdo estoura", "1440px: conteúdo estoura", "menu não abre"],
      ask: async () => [], apply: () => [],
    });
    assert.equal(result.ok, false);
    assert.match(result.log, /menu não abre/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("última rodada precisa refazer a inspeção visual, não apenas conferir código", async () => {
  const dir = fixture();
  let inspections = 0;
  try {
    const result = await qualityGate({ type: "landing" }, { ok: true, fixes: [] }, [], {
      dir, stage: quiet, event: quiet,
      inspect: async () => [`Erro visual ${++inspections}: menu não abre`],
      ask: async () => [{ path: "src/App.tsx", content: String(inspections) }],
      apply: (files) => apply(files, dir), check: async () => ({ ok: true, fixes: [] }),
    });
    assert.equal(result.ok, false);
    assert.equal(inspections, 4);
    assert.match(result.log, /Erro visual 4/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("conferência aprova quando a nova inspeção confirma a correção", async () => {
  const dir = fixture();
  let inspections = 0;
  try {
    const result = await qualityGate({ type: "landing" }, { ok: true, fixes: [] }, [], {
      dir, stage: quiet, event: quiet,
      inspect: async () => ++inspections === 1 ? ["menu não abre"] : [],
      ask: async () => [{ path: "src/App.tsx", content: "corrigido" }],
      apply: (files) => apply(files, dir), check: async () => ({ ok: true, fixes: [] }),
    });
    assert.equal(result.ok, true);
    assert.equal(inspections, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});