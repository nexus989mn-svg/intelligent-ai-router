// Agente de imagem da Nexus. Roda no GitHub Actions (ver .github/workflows/nexus-imageagent.yml).
// 1. pega o pedido (roteiro + estilo + nº de imagens)  2. a IA da Nexus divide em cenas (personagem fixo)
// 3. gera cada cena no Kaggle (notebook 1, com IP-Adapter se houver referência)  4. marca como pronto.
// As imagens já ficam salvas na Nexus (meta.images) a cada cena. Vars: JOB_ID, JOB_TOKEN, NEXUS_URL (opcional).

const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || process.env.NEXUS_GATEWAY_TOKEN || "";
const JOB = process.env.JOB_ID || "";

const STYLES = {
  anime: "Japanese anime / animated manga look: crisp clean linework, expressive large eyes, vibrant saturated colors, dramatic rim lighting, cel-shaded.",
  manhwa: "Korean manhwa / webtoon look: soft digital shading, elegant clean faces, gentle gradients, polished modern lighting.",
  ghibli: "Studio-Ghibli-like: soft watercolor palette, lush detailed natural backgrounds, warm nostalgic light.",
  comic: "Western superhero comic-book STYLE (Marvel/DC aesthetic only, NO copyrighted characters): bold inked outlines, dynamic heroic poses, strong cel shading, saturated colors, dramatic low angles.",
  cinematic: "Cinematic photographic look: photorealism, dramatic lighting, shallow depth of field, filmic color grading, fine detail.",
  "3d": "Pixar-like stylized 3D render: soft global illumination, appealing characters with emotional realism, polished materials.",
};

const auth = { Authorization: `Bearer ${TOKEN}`, "User-Agent": "nexus-imageagent/1.0" };
async function api(method, body) {
  const r = await fetch(`${NEXUS}/api/public/film/job?id=${encodeURIComponent(JOB)}`, {
    method,
    headers: { ...auth, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Nexus ${method} ${r.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const stage = (s, extra = {}) => api("POST", { stage: s, ...extra }).catch((e) => console.error(e.message));
const ask = async (messages) => String((await api("POST", { op: "ai", messages })).content ?? "");

function parsePlan(text) {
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
  const n = Math.max(1, Math.min(8, Number(job.count) || 4));
  const model = ["sdxl", "real", "flux"].includes(job.imodel) ? job.imodel : "sdxl";

  await stage("roteirizando");
  const sys =
    `You are a visual storyboard director. Split the user's script into exactly ${n} scenes.\n` +
    `First write "anchor": a SHORT description of the main character(s) and setting, kept IDENTICAL across every scene (for continuity). Never use copyrighted character names.\n` +
    `Then "scenes": an array of ${n} concise ENGLISH image-generation prompts (1-2 sentences each), each describing the shot/pose/background of that scene in order.\n` +
    `Visual style for all: ${styleGuide}\n` +
    (job.has_ref ? `A reference image of the character will be provided, so keep the character's appearance consistent and describe actions/angles, not a new face.\n` : "") +
    `Return STRICT JSON only: {"anchor":"...","scenes":["...", "..."]}. No extra text.`;
  let plan = null;
  for (let i = 1; i <= 3 && !plan; i++) {
    const ans = await ask([
      { role: "system", content: sys },
      { role: "user", content: `Script / roteiro:\n${job.topic}` },
    ]);
    const p = parsePlan(ans);
    if (p && Array.isArray(p.scenes) && p.scenes.length) plan = p;
  }
  if (!plan) throw new Error("a IA não conseguiu dividir o roteiro em cenas");
  const anchor = String(plan.anchor ?? "").slice(0, 400);
  const scenes = plan.scenes.slice(0, n).map((s) => String(s).slice(0, 500));

  let ok = 0;
  for (let k = 0; k < scenes.length; k++) {
    await stage("gerando cena", { attempt: k + 1, total: scenes.length });
    const prompt = `${styleGuide} ${anchor} ${scenes[k]}. No on-screen text, no watermark, no logos.`.slice(0, 900);
    const res = await api("POST", { op: "scene_img", prompt, model }).catch((e) => ({ error: String(e.message || e) }));
    if (res && res.ok && res.url) ok++;
    else console.error(`cena ${k + 1} falhou: ${res?.error ?? "sem url"}`);
  }
  if (!ok) throw new Error("nenhuma imagem gerada (o Kaggle está ligado?)");

  await api("POST", { op: "imgdone" });
  console.log(`agente de imagem: ${ok}/${scenes.length} cenas geradas`);
}

main().catch(async (e) => {
  console.error(e);
  await api("POST", { stage: "falhou", error: String(e.message || e).slice(0, 500) }).catch(() => {});
  process.exit(1);
});
