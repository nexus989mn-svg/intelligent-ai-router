import test from "node:test";
import assert from "node:assert/strict";
import { createServer, isPersonal, sign, textOf, verify } from "./server.mjs";
import { remoteAuthState } from "./session.mjs";

test("assinatura: só a Nexus (com o segredo) manda comandos, e pedido velho é recusado", () => {
  const raw = JSON.stringify({ number: "x" });
  const ts = Date.now();
  const h = { "x-nexus-ts": String(ts), "x-nexus-sig": sign("segredo", ts, raw) };
  assert.equal(verify("segredo", h, raw), true);
  assert.equal(verify("outro", h, raw), false);
  assert.equal(verify("segredo", h, raw + " "), false);
  assert.equal(verify("segredo", h, raw, ts + 6 * 60_000), false);
});

test("só conversa individual e texto vira atendimento", () => {
  assert.equal(isPersonal("5511999999999@s.whatsapp.net"), true);
  assert.equal(isPersonal("120363@g.us"), false);
  assert.equal(isPersonal("status@broadcast"), false);
  assert.equal(textOf({ message: { conversation: "oi" } }), "oi");
  assert.equal(textOf({ message: { extendedTextMessage: { text: "link" } } }), "link");
  assert.equal(textOf({ message: { imageMessage: { caption: "foto" } } }), "foto");
  assert.equal(textOf({ message: { audioMessage: {} } }), "");
});

test("sessão vai e volta do banco sem perder as chaves (reconecta sem QR)", async () => {
  let saved = "";
  const a = remoteAuthState(null, (s) => (saved = s));
  await a.state.keys.set({ "pre-key": { "1": { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5]) } } });
  const json = a.flush();
  const b = remoteAuthState(json, () => {});
  const got = await b.state.keys.get("pre-key", ["1", "2"]);
  assert.deepEqual([...got["1"].public], [1, 2, 3]);
  assert.equal(got["2"], undefined);
  assert.equal(b.state.creds.registrationId, a.state.creds.registrationId);
  await b.state.keys.set({ "pre-key": { "1": null } });
  assert.deepEqual(await b.state.keys.get("pre-key", ["1"]), {});
  void saved;
});

test("servidor: saúde aberta (sem dado pessoal); comando sem assinatura é recusado", async () => {
  const s = createServer().listen(0);
  const port = s.address().port;
  const h = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
  assert.equal(h.ok, true);
  assert.equal(typeof h.numbers, "number");
  const r = await fetch(`http://127.0.0.1:${port}/connect`, { method: "POST", body: JSON.stringify({ number: "00000000-0000-0000-0000-000000000000" }) });
  assert.equal(r.status, 401);
  s.close();
});
