// Gerador 3D do PAINEL rodando na máquina do GitHub (ver .github/workflows/nexus-mesh3d.yml).
// Por que aqui e não no servidor da Nexus: o servidor roda em Cloudflare Workers, que não aguenta
// ficar minutos esperando na fila do TRELLIS.2. Aqui o agente SEGURA a fila o tempo que precisar e o
// pedido SOBREVIVE a você sair da tela. Reaproveita o mesmo gen3d.mjs (TRELLIS.2 primeiro).
import fs from "node:fs";
import path from "node:path";
import { generate3D, checkGlb } from "./gen3d.mjs";

const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || "";
const JOB = process.env.JOB_ID || "";
const auth = { Authorization: `Bearer ${TOKEN}`, "User-Agent": "nexus-mesh3d/1.0" };

async function api(method, body, query = "", extra = {}) {
  const r = await fetch(`${NEXUS}/api/public/film/job?id=${encodeURIComponent(JOB)}${query}`, {
    method,
    headers: { ...auth, ...(body && !(body instanceof Uint8Array) ? { "Content-Type": "application/json" } : {}), ...extra },
    body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined,
  });
  if (query.includes("asset=")) {
    if (!r.ok) throw new Error(`Nexus ${query} ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  const text = await r.text();
  if (!r.ok) throw new Error(`Nexus ${method} ${r.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const stage = (s) => api("POST", { op: "mesh3d_stage", stage: String(s).slice(0, 60) }).catch((e) => console.error(e.message));

async function main() {
  const spec = await api("GET", null, "&asset=mesh3d-spec"); // { name, ext, hfToken? }
  const ext = /^(png|jpg|jpeg|webp)$/i.test(spec?.ext || "") ? spec.ext.toLowerCase() : "png";
  const dir = path.join(process.env.RUNNER_TEMP || "/tmp", "mesh3d");
  fs.mkdirSync(dir, { recursive: true });
  const imgPath = path.join(dir, `input.${ext}`);
  const outPath = path.join(dir, "model.glb");

  await stage("baixando a foto");
  const img = await api("GET", null, "&asset=mesh3d-image");
  fs.writeFileSync(imgPath, img);

  await stage("na fila do TRELLIS.2");
  const r = await generate3D(imgPath, outPath, {
    token: spec?.hfToken || process.env.HF_TOKEN || undefined,
    timeoutMs: 20 * 60_000, // segura a fila por bastante tempo
    log: (m) => stage(m),
  });
  if (!r) throw new Error("Nenhum motor 3D grátis devolveu o modelo (fila/cota). Tente de novo mais tarde.");

  let faces = null;
  try { const c = await checkGlb(outPath); faces = c?.faces ?? c?.number_of_faces ?? null; } catch {}

  await stage("salvando o modelo");
  const bytes = new Uint8Array(fs.readFileSync(outPath));
  await api(
    "PUT",
    bytes,
    `&part=mesh3d&engine=${encodeURIComponent(r.space || "trellis-2")}${faces ? `&faces=${faces}` : ""}`,
    { "Content-Type": "application/octet-stream" },
  );
  console.log("modelo 3D entregue:", r.space, faces, "faces");
}

main().catch(async (e) => {
  const msg = String(e?.message ?? e).slice(0, 300);
  console.error(msg);
  await api("POST", { op: "mesh3d_failed", error: msg }).catch(() => {});
  process.exit(1);
});
