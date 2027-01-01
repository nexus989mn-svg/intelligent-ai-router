// V59.5 — Gerador 3D com IA GRÁTIS. Mesmo caminho do Meshy/Tripo (imagem → vários ângulos → malha → textura),
// usando modelos abertos que rodam de graça no Hugging Face (fila e limite por dia):
// Hunyuan3D-2 (Tencent), TRELLIS (Microsoft) e TripoSR (Tripo/Stability). Se um estiver cheio, tenta o próximo.
// Depois a Nexus confere a malha (vazia, achatada, sem textura) e otimiza para web (menos triângulos, textura webp).
import fs from "node:fs";
import path from "node:path";

export const SPACES = [
  // V85: TRELLIS.2 da Microsoft (dez/2025), líder de qualidade entre os abertos, entra PRIMEIRO. Regex
  // flexível no endpoint: se o Space mudar o nome, ele só pula pros de reserva (nunca quebra a geração).
  { id: "microsoft/TRELLIS.2", name: "TRELLIS.2", main: /image.?to.?3d|gen.?3d|generate/i, after: /extract.?glb|glb|export/i },
  { id: "tencent/Hunyuan3D-2", name: "Hunyuan3D-2", main: /^\/?generation_all$/, alt: /^\/?shape_generation$/ },
  { id: "trellis-community/TRELLIS", name: "TRELLIS", main: /^\/?image_to_3d$/, after: /^\/?extract_glb$/ },
  { id: "stabilityai/TripoSR", name: "TripoSR", main: /^\/?generate$/ },
  // V86: mais um Space grátis do HF como reserva (1 chamada imagem→glb). Se estiver fora do ar ou mudar o
  // endpoint, ele só pula (como os outros). Nunca é pago — é Space grátis, igual aos de cima.
  { id: "stabilityai/stable-fast-3d", name: "Stable-Fast-3D", main: /run|generate|image.?to.?3d/i },
];

/** acha o primeiro arquivo .glb (ou .obj) numa resposta do Gradio, em qualquer profundidade */
export function findModelUrl(data) {
  const seen = new Set();
  const walk = (v) => {
    if (!v || seen.has(v)) return null;
    if (typeof v === "string") return /\.(glb|gltf|obj)(\?|$)/i.test(v) && /^(https?:|\/)/.test(v) ? v : null;
    if (typeof v !== "object") return null;
    seen.add(v);
    for (const k of ["url", "path", "value"]) {
      const x = v[k];
      if (typeof x === "string" && /\.(glb|gltf|obj)(\?|$)/i.test(x)) return x;
    }
    // .glb com textura vem depois da malha branca: prefere a última que tiver "textured"/"texture" no nome
    const found = (Array.isArray(v) ? v : Object.values(v)).map(walk).filter(Boolean);
    return found.find((u) => /textur/i.test(u)) ?? found[found.length - 1] ?? null;
  };
  return walk(data);
}

/** monta os argumentos do endpoint pelos NOMES dos parâmetros (resiste a mudança de ordem no Space) */
export function argsFor(params, image) {
  const args = {};
  for (const p of params ?? []) {
    const n = String(p.parameter_name ?? p.label ?? "").toLowerCase();
    const comp = String(p.component ?? "").toLowerCase();
    // V86: reconhece mais formatos de campo de imagem (Image, ImageEditor, imageslider, campo "foto/img"…).
    // Antes só pegava component === "image" exato, aí muitos Spaces recebiam a imagem vazia e a textura
    // saía errada ("não reconhece a imagem"). Segue excluindo os slots de múltiplas vistas (mv_, back…).
    if ((comp.includes("image") || /^(image|img|imagem|imagen|photo|foto|input_image)s?$/.test(n)) && !/mv_|multi|back|left|right/.test(n)) args[p.parameter_name] = image;
    else if (/rembg|remove|background/.test(n)) args[p.parameter_name] = true;
    else if (/randomize/.test(n)) args[p.parameter_name] = false;
    else if (/^seed$/.test(n)) args[p.parameter_name] = 1234;
    else if (/caption|prompt|text/.test(n) && comp !== "image") args[p.parameter_name] = p.parameter_has_default ? p.parameter_default : "";
  }
  return args;
}

const withTimeout = (p, ms, what) => {
  let t;
  const limit = new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what}: passou de ${Math.max(1, Math.round(ms / 60000))} min na fila grátis`)), ms); });
  return Promise.race([p, limit]).finally(() => clearTimeout(t));
};

/** imagem → .glb, tentando cada modelo grátis. deps.connect permite testar sem rede. */
export async function generate3D(imageFile, outFile, { token = process.env.HF_TOKEN, log = () => {}, connect, timeoutMs = 9 * 60_000, spaces = SPACES } = {}) {
  const gradio = connect ? null : await import("@gradio/client");
  const open = connect ?? ((id) => gradio.Client.connect(id, token ? { hf_token: token } : {}));
  const blob = new Blob([fs.readFileSync(imageFile)], { type: /\.png$/i.test(imageFile) ? "image/png" : "image/jpeg" });
  const fileArg = connect ? blob : gradio.handle_file(blob);
  for (const sp of spaces) {
    try {
      log(`${sp.name}: entrando na fila grátis do Hugging Face`);
      const app = await withTimeout(open(sp.id), 90_000, sp.name);
      const api = await app.view_api();
      const names = Object.keys(api?.named_endpoints ?? {});
      const ep = names.find((n) => sp.main.test(n)) ?? names.find((n) => sp.alt?.test(n));
      if (!ep) { log(`${sp.name}: o Space mudou (sem o endpoint esperado); pulo`); continue; }
      let res = await withTimeout(app.predict(ep, argsFor(api.named_endpoints[ep].parameters, fileArg)), timeoutMs, sp.name);
      let url = findModelUrl(res?.data);
      const afterEp = sp.after && names.find((n) => sp.after.test(n));
      if (!url && afterEp) {
        res = await withTimeout(app.predict(afterEp, {}), timeoutMs, sp.name);
        url = findModelUrl(res?.data);
      }
      if (!url) { log(`${sp.name}: terminou sem devolver o arquivo 3D; pulo`); continue; }
      const r = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
      if (!r.ok) { log(`${sp.name}: não baixou o arquivo (${r.status}); pulo`); continue; }
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, Buffer.from(await r.arrayBuffer()));
      log(`${sp.name}: modelo 3D gerado`);
      return { space: sp.name, file: outFile };
    } catch (e) {
      log(`${sp.name}: ${String(e?.message ?? e).slice(0, 140)}; tento o próximo`);
    }
  }
  return null;
}

/** leitor/gravador de glTF com todas as extensões (textura webp, compressão…) */
export async function gltfIO() {
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  return new NodeIO().registerExtensions(ALL_EXTENSIONS);
}

/** confere a malha: vazia, achatada, sem textura, pesada demais */
export async function checkGlb(file) {
  const { getBounds } = await import("@gltf-transform/core");
  const doc = await (await gltfIO()).read(file);
  const root = doc.getRoot();
  let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices();
    const pos = p.getAttribute("POSITION");
    tris += idx ? idx.getCount() / 3 : (pos?.getCount() ?? 0) / 3;
  }
  const issues = [];
  if (!tris) issues.push("malha vazia");
  else if (tris < 200) issues.push(`malha pobre demais (${Math.round(tris)} triângulos)`);
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (scene && tris) {
    const { min, max } = getBounds(scene);
    const size = [0, 1, 2].map((i) => max[i] - min[i]);
    const big = Math.max(...size);
    if (!(big > 0)) issues.push("malha sem tamanho");
    else if (Math.min(...size) / big < 0.02) issues.push("malha achatada (saiu como uma folha)");
  }
  const textures = root.listTextures().length;
  const colors = root.listMeshes().some((m) => m.listPrimitives().some((p) => p.getAttribute("COLOR_0")));
  if (!textures && !colors) issues.push("sem textura nem cor");
  return { triangles: Math.round(tris), textures, issues, bytes: fs.statSync(file).size };
}

/** deixa leve para site, jogo e app: solda vértices, reduz triângulos e passa a textura para webp */
export async function optimizeGlb(file, outFile, { maxTriangles = 60_000, textureSize = 1024 } = {}) {
  const { dedup, weld, simplify, prune, textureCompress } = await import("@gltf-transform/functions");
  const { MeshoptSimplifier } = await import("meshoptimizer");
  const sharp = (await import("sharp")).default;
  const io = await gltfIO();
  const doc = await io.read(file);
  const before = (await checkGlb(file)).triangles;
  await MeshoptSimplifier.ready;
  const ratio = before > maxTriangles ? maxTriangles / before : 1;
  const steps = [dedup(), weld()];
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.01 }));
  steps.push(prune());
  await doc.transform(...steps);
  if (doc.getRoot().listTextures().length) await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [textureSize, textureSize] }));
  await io.write(outFile, doc);
  const after = await checkGlb(outFile);
  return { before, after: after.triangles, bytes: after.bytes };
}
