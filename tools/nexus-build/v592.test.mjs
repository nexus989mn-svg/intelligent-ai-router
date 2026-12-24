import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyEdits, editDropsAnchor, jsAnchors } from "./build.mjs";

test("V59.2: acha os ids que o JavaScript usa", () => {
  const ids = jsAnchors([`const menu=$('#menu'),pen=$('#pen');function sync(){b.href=q('#whatsapp').href}`, `document.getElementById("hero")`]);
  assert.deepEqual(ids.sort(), ["hero", "menu", "pen", "whatsapp"]);
});

test("V59.2: troca que apaga id usado pelo JS é recusada; esconder mantendo o id passa", () => {
  const anchors = ["menu", "whatsapp"];
  assert.deepEqual(editDropsAnchor({ find: "<button id=menu aria-expanded=false>Menu</button>", replace: "<span>ícones</span>" }, anchors), ["menu"]);
  assert.deepEqual(editDropsAnchor({ find: "<button id=menu>Menu</button>", replace: '<button id=menu style="display:none"></button>' }, anchors), []);
  assert.deepEqual(editDropsAnchor({ find: '<a id="whatsapp" href="x">WhatsApp</a>', replace: '<a id="whatsapp" href="x" aria-label="WhatsApp"><svg/></a>' }, anchors), []);
});

test("V59.2: aplica sobre o original, recusa trecho repetido e o que quebra o JS", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "v592-"));
  const html = '<header><a id="whatsapp" href="w">WhatsApp</a><button id=menu>Menu</button></header><p>Menu</p>';
  fs.writeFileSync(path.join(dir, "index.html"), html);
  const original = new Map([["index.html", html]]);
  let r = applyEdits(dir, [{ file: "index.html", find: "Menu", replace: "" }, { file: "index.html", find: "<button id=menu>Menu</button>", replace: "" }], ["menu", "whatsapp"], original);
  assert.equal(r.n, 0);
  assert.equal(r.missed.length, 2);
  assert.match(r.missed[0], /mais de uma vez/);
  assert.match(r.missed[1], /#menu/);
  assert.equal(fs.readFileSync(path.join(dir, "index.html"), "utf8"), html);
  r = applyEdits(dir, [{ file: "index.html", find: "<button id=menu>Menu</button>", replace: '<button id=menu style="display:none"></button>' }], ["menu", "whatsapp"], original);
  assert.equal(r.n, 1);
  assert.match(fs.readFileSync(path.join(dir, "index.html"), "utf8"), /id=menu style="display:none"><\/button>/);
  applyEdits(dir, [], ["menu"], original);
  assert.equal(fs.readFileSync(path.join(dir, "index.html"), "utf8"), html);
});

test("V59.3: apagar o código que faz o botão funcionar também é recusado", () => {
  const anchors = ["menu"];
  assert.deepEqual(editDropsAnchor({ find: "const menu=$('#menu'),nav=$('nav');", replace: "const nav=$('nav');" }, anchors), ["menu"]);
  assert.deepEqual(editDropsAnchor({ find: "header{gap:20px}", replace: "header{gap:10px}" }, anchors), []);
});
