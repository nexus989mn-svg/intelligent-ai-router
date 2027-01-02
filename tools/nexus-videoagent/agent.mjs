// Agente de video da Nexus. Roda no GitHub Actions (ver .github/workflows/nexus-videoagent.yml).
// 1. pega o pedido (roteiro + estilo)  2. a IA da Nexus divide em cenas (com personagem/cenario fixos)
// 3. gera cada cena no Kaggle HD (LTX/CogVideoX) via a Nexus  4. junta tudo num MP4 e devolve.
// Vars: JOB_ID, JOB_TOKEN (da Nexus no disparo), NEXUS_URL (opcional).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";

const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || process.env.NEXUS_GATEWAY_TOKEN || "";
const JOB = process.env.JOB_ID || "";
const W = 768, H = 512, FPS = 24;

const STYLES = {
  anime: "Japanese anime / animated manga look: crisp clean linework, expressive large eyes, vibrant saturated colors, dramatic rim lighting, dynamic shonen action, cel-shaded.",
  manhwa: "Korean manhwa / webtoon look: soft digital shading, elegant clean faces, gentle gradients, polished modern lighting.",
  ghibli: "Studio-Ghibli-like: soft watercolor palette, lush detailed natural backgrounds, warm nostalgic light, gentle motion.",
  comic: "Western superhero comic-book STYLE (Marvel/DC aesthetic only, NO copyrighted characters): bold inked outlines, dynamic heroic action poses, strong cel shading, saturated colors, dramatic low angles.",
  cinematic: "Cinematic live-action film look: photographic realism, dramatic lighting, shallow depth of field, filmic color grading, subtle grain.",
  "3d": "Pixar-like stylized 3D render: soft global illumination, appealing cartoon characters with emotional realism, polished materials.",
};

const auth = { Authorization: `Bearer ${TOKEN}`, "User-Agent": "nexus-videoagent/1.0" };
async function api(method, body, extra = {}) {
  const r = await fetch(`${NEXUS}/api/public/film/job?id=${encodeURIComponent(JOB)}`, {
    method,
    headers: { ...auth, ...(body && !(body instanceof Uint8Array) ? { "Content-Type": "application/json" } : {}), ...extra },
    body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Nexus ${method} ${r.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const stage = (s, extra = {}) => api("POST", { stage: s, ...extra }).catch((e) => console.error(e.message));
const ask = async (messages) => String((await api("POST", { op: "ai", messages })).content ?? "");

const ff = (args, timeoutMs = 180000) =>
  new Promise((ok) => execFile("ffmpeg", ["-y", "-loglevel", "error", ...args], { timeout: timeoutMs, maxBuffer: 16 << 20 }, (err, so, se) => ok({ ok: !err, out: `${so}\n${se}`.trim() })));

function parseScenes(text) {
  const fence = /```(?:json)?\s*\n?([\s\S]*?)```/i.exec(text);
  const raw = fence ? fence[1] : text;
  const i = raw.indexOf("{"), j = raw.lastIndexOf("}");
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(raw.slice(i, j + 1)); } catch { return null; }
}

async function main() {
  if (!TOKEN || !JOB) throw new Error("faltam JOB_TOKEN ou JOB_ID");
  const job = await api("GET");
  const style = STYLES[job.style] ? job.style : "cinematic";
  const styleGuide = STYLES[style];
  const seconds = Math.max(8, Math.min(60, Number(job.seconds) || 24));
  const vmodel = job.vmodel === "cog" ? "cog" : "ltx";
  const nScenes = Math.max(2, Math.min(8, Math.round(seconds / 5)));
  const perScene = Math.max(2, Math.min(6, Math.round(seconds / nScenes)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "va-"));

  await stage("roteirizando");
  const sys =
    `You are a video director. Split the user's script into exactly ${nScenes} short scenes.\n` +
    `First write "anchor": a SHORT description of the main character(s) and setting, kept IDENTICAL across every scene (for visual continuity). Never use copyrighted character names.\n` +
    `Then "scenes": an array of ${nScenes} concise ENGLISH video-generation prompts (1-2 sentences each), each describing the action/shot of that scene in order.\n` +
    `Visual style to apply to all: ${styleGuide}\n` +
    `Return STRICT JSON only: {"anchor":"...","scenes":["...", "..."]}. No extra text.`;
  let plan = null;
  for (let i = 1; i <= 3 && !plan; i++) {
    const ans = await ask([
      { role: "system", content: sys },
      { role: "user", content: `Script / roteiro:\n${job.topic}` },
    ]);
    const p = parseScenes(ans);
    if (p && Array.isArray(p.scenes) && p.scenes.length) plan = p;
  }
  if (!plan) throw new Error("a IA nao conseguiu dividir o roteiro em cenas");
  const anchor = String(plan.anchor ?? "").slice(0, 400);
  const scenes = plan.scenes.slice(0, nScenes).map((s) => String(s).slice(0, 500));

  const clips = [];
  for (let k = 0; k < scenes.length; k++) {
    await stage("gerando cena", { attempt: k + 1, total: scenes.length });
    const prompt = `${styleGuide} ${anchor} ${scenes[k]}. No on-screen text, no watermark, no logos.`.slice(0, 900);
    let got = null;
    for (let t = 1; t <= 2 && !got; t++) {
      const res = await api("POST", { op: "scene", prompt, model: vmodel, seconds: perScene }).catch((e) => ({ error: String(e.message || e) }));
      if (res && res.ok && res.url) got = res.url;
      else if (t === 2) console.error(`cena ${k + 1} falhou: ${res?.error ?? "sem url"}`);
    }
    if (!got) continue; // cena falhou: segue com as que deram certo
    const dl = await fetch(got);
    if (!dl.ok) continue;
    const raw = path.join(dir, `raw-${k}.mp4`);
    fs.writeFileSync(raw, new Uint8Array(await dl.arrayBuffer()));
    // normaliza tamanho/fps pra poder juntar sem dor
    const norm = path.join(dir, `clip-${k}.mp4`);
    const n = await ff(["-i", raw, "-vf", `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=${FPS},format=yuv420p`, "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-an", norm]);
    if (n.ok && fs.existsSync(norm)) clips.push(norm);
  }
  if (!clips.length) throw new Error("nenhuma cena foi gerada (o Kaggle HD esta ligado?)");

  await stage("montando");
  const listFile = path.join(dir, "list.txt");
  fs.writeFileSync(listFile, clips.map((c) => `file '${c}'`).join("\n"));
  const out = path.join(dir, "final.mp4");
  const cat = await ff(["-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", out], 300000);
  if (!cat.ok || !fs.existsSync(out)) {
    // fallback: re-encoda no concat
    const cat2 = await ff(["-f", "concat", "-safe", "0", "-i", listFile, "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", out], 600000);
    if (!cat2.ok || !fs.existsSync(out)) throw new Error(`juntar falhou: ${cat2.out.slice(-400)}`);
  }

  await stage("enviando", { scenes: clips.length });
  await api("PUT", new Uint8Array(fs.readFileSync(out)), { "Content-Type": "video/mp4" });
  console.log(`video entregue (${clips.length} cenas)`);
}

main().catch(async (e) => {
  console.error(e);
  await api("POST", { stage: "falhou", error: String(e.message || e).slice(0, 500) }).catch(() => {});
  process.exit(1);
});
