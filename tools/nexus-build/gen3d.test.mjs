import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { Document, NodeIO } from "@gltf-transform/core";
import sharp from "sharp";
import { argsFor, checkGlb, findModelUrl, generate3D, gltfIO, optimizeGlb } from "./gen3d.mjs";

async function sphere(file, seg = 200, flat = 1) {
  const doc = new Document();
  const buf = doc.createBuffer();
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= seg; j++) {
    const t = (i / seg) * Math.PI, p = (j / seg) * 2 * Math.PI;
    pos.push(Math.sin(t) * Math.cos(p), Math.cos(t) * flat, Math.sin(t) * Math.sin(p)); uv.push(j / seg, i / seg);
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const raw = Buffer.alloc(512 * 512 * 3); for (let i = 0; i < raw.length; i++) raw[i] = (i * 7 + (i >> 9)) % 256;
  const png = await sharp(raw, { raw: { width: 512, height: 512, channels: 3 } }).png().toBuffer();
  const tex = doc.createTexture().setImage(png).setMimeType("image/png");
  const mat = doc.createMaterial().setBaseColorTexture(tex);
  const prim = doc.createPrimitive().setMaterial(mat)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(pos)).setBuffer(buf))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(uv)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(idx)).setBuffer(buf));
  const mesh = doc.createMesh().addPrimitive(prim);
  doc.createScene().addChild(doc.createNode().setMesh(mesh));
  await new NodeIO().write(file, doc);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g3d-"));

test("V59.5: confere e otimiza o modelo (menos triângulos, textura webp)", async () => {
  const f = path.join(dir, "bola.glb");
  await sphere(f, 220);
  const c = await checkGlb(f);
  assert.equal(c.issues.length, 0);
  assert.ok(c.triangles > 90_000);
  const o = await optimizeGlb(f, path.join(dir, "bola-web.glb"), { maxTriangles: 20_000 });
  assert.ok(o.after <= 22_000 && o.after > 5_000, `triângulos depois: ${o.after}`);
  const doc = await (await gltfIO()).read(path.join(dir, "bola-web.glb"));
  assert.equal(doc.getRoot().listTextures()[0].getMimeType(), "image/webp");
});

test("V59.5: malha achatada e sem textura é recusada", async () => {
  const f = path.join(dir, "folha.glb");
  await sphere(f, 40, 0.001);
  assert.ok((await checkGlb(f)).issues.some((x) => /achatada/.test(x)));
});

test("V59.5: acha o .glb na resposta e monta os argumentos pelo nome", () => {
  assert.equal(findModelUrl([{ value: { url: "https://x.hf.space/file=white_mesh.glb" } }, { value: { url: "https://x.hf.space/file=textured_mesh.glb" } }, "<html>", {}, 1234]), "https://x.hf.space/file=textured_mesh.glb");
  const a = argsFor([{ parameter_name: "caption", component: "Textbox", parameter_has_default: true, parameter_default: null }, { parameter_name: "image", component: "Image" }, { parameter_name: "mv_image_front", component: "Image" }, { parameter_name: "check_box_rembg", component: "Checkbox" }, { parameter_name: "seed", component: "Slider" }], "IMG");
  assert.deepEqual(a, { caption: null, image: "IMG", check_box_rembg: true, seed: 1234 });
});

test("V59.5: fila cheia num modelo → tenta o próximo e baixa o arquivo", async () => {
  const glb = path.join(dir, "bola.glb");
  const srv = http.createServer((q, r) => { r.setHeader("Connection", "close"); r.end(fs.readFileSync(glb)); }).listen(0);
  await new Promise((ok) => srv.once("listening", ok));
  const port = srv.address().port;
  const img = path.join(dir, "foto.png");
  fs.writeFileSync(img, await sharp({ create: { width: 64, height: 64, channels: 3, background: "#fff" } }).png().toBuffer());
  const logs = [];
  const connect = async (id) => {
    if (id === "a") throw new Error("ZeroGPU quota exceeded");
    return { view_api: async () => ({ named_endpoints: { "/generate": { parameters: [{ parameter_name: "image", component: "Image" }] } } }), predict: async (ep, args) => ({ data: [args.image ? { url: `http://127.0.0.1:${port}/file=out.glb` } : null] }) };
  };
  const out = path.join(dir, "gerado.glb");
  const r = await generate3D(img, out, { connect, log: (m) => logs.push(m), spaces: [{ id: "a", name: "A", main: /generate/ }, { id: "b", name: "B", main: /^\/?generate$/ }] });
  srv.closeAllConnections(); srv.close();
  assert.equal(r.space, "B");
  assert.ok(fs.statSync(out).size > 1000);
  assert.ok(logs.some((l) => /quota/.test(l)));
});
