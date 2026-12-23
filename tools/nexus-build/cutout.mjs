// V59 — Recorte: a foto do objeto que vira "ferramenta" na imersão sai SEM FUNDO (IA de recorte que roda
// na própria máquina, sem custo). Depois a Nexus confere: recorte vazio, que comeu o objeto ou que não
// tirou o fundo é descartado (a etapa fica só com a anotação). Nunca entra foto quadrada no lugar.
import fs from "node:fs";
import path from "node:path";

import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const runWorker = (input, output) =>
  new Promise((ok) => execFile(process.execPath, [path.join(HERE, "cutout-worker.mjs"), input, output], { timeout: 120_000, cwd: HERE }, (err, _o, errText) => ok(err ? String(errText || err.message).slice(0, 120) : "")));

/** Recorta uma foto. Devolve { file, why } — file nulo quando o recorte não ficou bom. */
export async function cutoutImage(src, outFile) {
  const sharp = (await import("sharp")).default;
  // a IA de recorte lê PNG/JPG: converte antes (webp/avif)
  const input = await sharp(src).rotate().resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const tmp = `${outFile.replace(/\.png$/, "")}-entrada.png`;
  fs.writeFileSync(tmp, input);
  const cut = `${outFile}.cut.png`;
  const err = await runWorker(tmp, cut);
  fs.rmSync(tmp, { force: true });
  if (err || !fs.existsSync(cut)) return { file: null, why: `o recorte falhou${err ? ` (${err})` : ""}` };
  const png = fs.readFileSync(cut);
  fs.rmSync(cut, { force: true });
  // conferência: quanto da imagem sobrou e se o fundo saiu de verdade
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let solid = 0, edgeSolid = 0, edge = 0, sum = 0, sum2 = 0;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++) {
      const a = data[(y * info.width + x) * 4 + 3];
      if (a > 128) {
        solid++;
        const i = (y * info.width + x) * 4, v = (data[i] + data[i + 1] + data[i + 2]) / 3;
        sum += v;
        sum2 += v * v;
      }
      if (x < 3 || y < 3 || x >= info.width - 3 || y >= info.height - 3) (edge++, a > 128 && edgeSolid++);
    }
  const cover = solid / (info.width * info.height);
  if (cover < 0.03) return { file: null, why: "o recorte apagou o objeto" };
  const std = Math.sqrt(Math.max(0, sum2 / solid - (sum / solid) ** 2));
  if (std < 6) return { file: null, why: "o recorte não achou objeto (só fundo liso)" };
  if (cover > 0.92 || edgeSolid / Math.max(1, edge) > 0.6) return { file: null, why: "o fundo não saiu (foto sem objeto separado)" };
  // corta a sobra transparente e limita o tamanho
  const out = await sharp(png).trim({ threshold: 1 }).resize({ width: 520, height: 520, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  fs.writeFileSync(outFile, out);
  return { file: outFile, why: "" };
}

/** Recorta as ferramentas da imersão (site.json) e aponta para os recortes. */
export async function cutoutImmersionTools(spec, publicDir, log = () => {}) {
  let ok = 0, bad = 0;
  const done = new Map();
  for (const sec of spec?.sections ?? []) {
    if (sec.type !== "immersion") continue;
    for (const st of sec.stages ?? []) {
      const src = st.tool?.src;
      if (!src) continue;
      if (/-recorte\.png$/.test(src)) continue;
      if (!done.has(src)) {
        const from = path.join(publicDir, src.replace(/^\/+/, ""));
        if (!fs.existsSync(from)) { done.set(src, { file: null, why: "foto não encontrada" }); }
        else {
          const name = `${path.basename(src).replace(/\.[^.]+$/, "")}-recorte.png`;
          const res = await cutoutImage(from, path.join(path.dirname(from), name));
          done.set(src, res.file ? { file: `${path.dirname(src)}/${name}`.replace(/^\.\//, ""), why: "" } : res);
        }
      }
      const r = done.get(src);
      if (r.file) { st.tool = { ...st.tool, src: r.file }; ok++; }
      else { log(`Recorte da ferramenta "${st.label || st.title}": ${r.why}; a etapa fica só com a anotação.`); delete st.tool; bad++; }
    }
  }
  return { ok, bad };
}
