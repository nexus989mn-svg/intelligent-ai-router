import { test } from "node:test";
import assert from "node:assert/strict";
import { completeApp, fillOrder, makeApp, sqlFor, validateApp } from "./engine-app.mjs";

const good = {
  app: { name: "Oficina", tagline: "Ordens de serviço" },
  theme: { accent: "#ff6a00" },
  entities: [
    { key: "ordens", label: "Ordens", singular: "Ordem", access: "own", fields: [{ key: "titulo", label: "Título", type: "text", required: true }, { key: "cliente", label: "Cliente", type: "ref", ref: "clientes" }, { key: "valor", label: "Valor", type: "money" }] },
    { key: "clientes", label: "Clientes", singular: "Cliente", access: "team", fields: [{ key: "nome", label: "Nome", type: "text", required: true }, { key: "email", label: "E-mail", type: "email" }] },
  ],
  dashboard: { cards: [{ entity: "ordens", kind: "sum", field: "valor", label: "Total" }], recent: "ordens" },
};

test("descrição boa passa sem erro e cadastra na ordem certa", () => {
  const { spec, errors } = validateApp(good);
  assert.deepEqual(errors, []);
  assert.deepEqual(fillOrder(spec).map((e) => e.key), ["clientes", "ordens"]);
});

test("nomes perigosos ou reservados nunca chegam no SQL", () => {
  const bad = structuredClone(good);
  bad.entities[0].key = "ordens; drop table profiles;--";
  bad.entities[1].fields[0].key = "id";
  bad.entities[1].fields.push({ key: "x'); delete from auth.users;--", label: "X", type: "text" });
  const { spec, errors } = validateApp(bad);
  assert.ok(errors.length >= 1);
  const sql = sqlFor(completeApp(spec));
  assert.doesNotMatch(sql, /drop table profiles|delete from auth/i);
  for (const e of spec.entities) {
    assert.match(e.key, /^[a-z][a-z0-9_]{1,39}$/);
    for (const f of e.fields) assert.match(f.key, /^[a-z][a-z0-9_]{1,39}$/);
  }
});

test("aspas nas opções são escapadas e toda tabela tem RLS", () => {
  const g = structuredClone(good);
  g.entities[1].fields.push({ key: "tipo", label: "Tipo", type: "select", options: ["Pessoa física", "D'Ávila"] });
  const sql = sqlFor(completeApp(validateApp(g).spec));
  assert.match(sql, /'D''Ávila'/);
  assert.equal((sql.match(/enable row level security/g) ?? []).length, 2);
  assert.equal((sql.match(/revoke all on public\.\w+ from anon/g) ?? []).length, 2);
});

test("ref para entidade que não existe vira erro e não quebra o banco", () => {
  const g = structuredClone(good);
  g.entities[0].fields[1].ref = "fantasma";
  const { spec, errors } = validateApp(g);
  assert.ok(errors.some((e) => /fantasma/.test(e)));
  assert.doesNotMatch(sqlFor(spec), /fantasma/);
});

test("a Nexus recusa a resposta ruim e pede de novo", async () => {
  const answers = ['{"entities":[{"key":"tabela1","label":"Tabela 1","fields":[{"key":"a","type":"xyz"}]}]}', JSON.stringify(good)];
  const prompts = [];
  const { spec } = await makeApp({ brief: "oficina" }, { askText: async (_s, u) => (prompts.push(u), answers.shift()), event() {} });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /recusada/);
  assert.equal(spec.entities.length, 2);
});

test("visual e painel do jeito que o cliente pediu, com o que não existe recusado", () => {
  const g = structuredClone(good);
  g.theme = { mode: "light", accent: "#00a86b", font: "Comic Sans", radius: 99, density: "compact", style: "minimal", layout: "topbar", form: "modal" };
  g.entities[0].fields.push({ key: "status", label: "Status", type: "select", options: ["Aberta", "Fechada"] });
  g.entities[0].views = ["board", "calendar"];
  g.entities[0].board = "status";
  g.entities[0].icon = "foguete";
  g.dashboard = { widgets: [{ type: "kpi", entity: "ordens", kind: "sum", field: "valor", label: "Total" }, { type: "donut", entity: "ordens", by: "status", label: "Por status" }, { type: "pizza3d", entity: "ordens", label: "x" }, { type: "agenda", entity: "ordens", label: "Agenda" }] };
  const { spec, errors } = validateApp(g);
  assert.equal(spec.theme.mode, "light");
  assert.equal(spec.theme.layout, "topbar");
  assert.equal(spec.theme.form, "modal");
  assert.equal(spec.theme.radius, 24);
  assert.equal(spec.theme.font, "Inter");
  assert.deepEqual(spec.entities[0].views, ["board"]);
  assert.equal(spec.dashboard.widgets.length, 2);
  for (const want of [/Comic Sans/, /foguete/, /pizza3d/, /calendar/, /agenda/]) assert.ok(errors.some((e) => want.test(e)), `faltou erro para ${want}`);
});

test("exemplos da demonstração: realistas e do tipo certo", () => {
  const g = structuredClone(good);
  g.entities[1].samples = [{ nome: "Teste 1" }, { nome: "Oficina do Zé", email: "ze@oficina.com" }];
  g.entities[0].samples = [{ titulo: "Troca de óleo", cliente: 1, valor: "abc" }, { titulo: "Revisão completa", cliente: 0, valor: 480 }];
  const { spec, errors } = validateApp(g);
  assert.ok(errors.some((e) => /genérico/.test(e)));
  assert.ok(errors.some((e) => /número/.test(e)));
  assert.equal(spec.entities[1].samples.length, 1);
  assert.equal(spec.entities[0].samples[1].valor, 480);
  assert.equal(spec.entities[0].samples[1].cliente, 0);
});

test("sem painel nem visões, a Nexus monta um completo", () => {
  const g = structuredClone(good);
  g.dashboard = {};
  g.entities[0].fields.push({ key: "status", label: "Status", type: "select", options: ["Aberta", "Fechada"] }, { key: "prazo", label: "Prazo", type: "date" });
  const spec = completeApp(validateApp(g).spec);
  assert.deepEqual(spec.entities[0].views, ["table", "board", "calendar"]);
  assert.equal(spec.entities[0].icon, "layers");
  assert.equal(spec.entities[1].icon, "users");
  const types = spec.dashboard.widgets.map((w) => w.type);
  for (const t of ["kpi", "line", "donut", "agenda", "recent"]) assert.ok(types.includes(t), t);
});

test("tela sob medida só com descrição e nome seguro", () => {
  const g = structuredClone(good);
  g.pages = [{ key: "mapa_mesas", label: "Mesas", icon: "utensils", brief: "Mapa das mesas do salão com status livre/ocupada" }, { key: "x", brief: "curto" }, { key: "clientes", brief: "repete a chave de uma entidade existente" }];
  const { spec, errors } = validateApp(g);
  assert.deepEqual(spec.pages.map((p) => p.component), ["MapaMesasPage"]);
  assert.equal(errors.length, 2);
});
