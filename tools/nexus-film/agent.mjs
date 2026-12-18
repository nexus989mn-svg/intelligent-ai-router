// Filme em código (Lemo-Opuscar) para a Nexus. Roda no GitHub Actions (ver .github/workflows/nexus-film.yml).
// 1. pega o pedido na Nexus  2. a IA da Nexus escreve o index.html do filme no estilo escolhido
// 3. testa alguns quadros (se der erro, a IA corrige, até 4 vezes)  4. renderiza o MP4 e devolve para a Nexus.
// Variáveis: JOB_ID e JOB_TOKEN (vêm da Nexus no disparo), LIB (pasta da biblioteca Lemo-Opuscar), NEXUS_URL (opcional).
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || process.env.NEXUS_GATEWAY_TOKEN || "";
const JOB = process.env.JOB_ID || "";
const LIB = process.env.LIB || "";
const SIZE = process.env.FILM_SIZE || "1280x720";
const TRIES = Number(process.env.FILM_TRIES || 4);

const auth = { Authorization: `Bearer ${TOKEN}`, "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) nexus-film/1.0" };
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

const run = (args, timeoutMs) =>
  new Promise((ok) =>
    execFile("node", args, { cwd: LIB, timeout: timeoutMs, maxBuffer: 8 << 20 }, (err, stdout, stderr) =>
      ok({ ok: !err, out: `${stdout}\n${stderr}`.trim() }),
    ),
  );

/** Pega o HTML da resposta da IA (bloco ```html ou o documento inteiro). */
export function extractHtml(text) {
  const fence = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(text);
  const body = fence ? fence[1] : text;
  const i = body.search(/<!doctype html|<html[\s>]/i);
  const j = body.toLowerCase().lastIndexOf("</html>");
  return i >= 0 && j > i ? body.slice(i, j + 7) : null;
}

export function contract(seconds, size) {
  const [w, h] = size.split("x");
  return [
    "Você escreve filmes curtos feitos inteiramente em código, para a biblioteca Lemo-Opuscar.",
    "Devolva SÓ um arquivo index.html completo, num bloco ```html. Nada de explicação.",
    "Contrato obrigatório da página:",
    `- window.DUR = ${seconds}; (duração em segundos)`,
    "- window.render = (t) => { ... } desenha o quadro no segundo t. Determinístico: sem Date.now(), sem Math.random() (use mulberry/hash de /core/lib.js), sem estado de um quadro para o outro. Qualquer quadro pode ser desenhado sozinho e fora de ordem.",
    "- window.READY = true depois que tudo carregou (fontes). Defina render e DUR ANTES de READY.",
    `- Desenhe num <canvas> 2D do tamanho da janela (innerWidth x innerHeight; o render é ${w}x${h}). Layout a partir desse tamanho.`,
    "- Biblioteca opcional: <script type=module> import { mulberry, hash, vnoise, clamp, lerp, seg, ss, eio, eo, ei, back, spring } from '/core/lib.js'. seg(t,a,b) vai de 0 a 1 entre a e b; ss/eio/eo/ei/back/spring são curvas de 0 a 1. Use caminho absoluto, nunca ../",
    "- Nada da internet: sem imagens, vídeos, fontes ou scripts externos, sem fetch. Fontes do sistema (sans-serif, serif, monospace).",
    "- Sem áudio. Textos na tela em português do Brasil, curtos e legíveis (tempo de leitura suficiente).",
    "- Sem erro de JavaScript: um erro na página derruba o render.",
    "Siga o estilo abaixo no visual, ritmo e composição, adaptado ao tema pedido.",
  ].join("\n");
}

async function ask(messages) {
  const j = await api("POST", { op: "ai", messages });
  return String(j.content ?? "");
}

async function main() {
  if (!TOKEN || !JOB || !LIB) throw new Error("faltam JOB_TOKEN, JOB_ID ou LIB");
  const job = await api("GET");
  const seconds = Math.max(8, Math.min(90, Number(job.seconds) || 30));
  const styleFile = path.join(LIB, "styles", String(job.style).replace(/[^a-z0-9-]/g, ""), "STYLE.md");
  if (!fs.existsSync(styleFile)) throw new Error(`estilo não encontrado: ${job.style}`);
  const style = fs.readFileSync(styleFile, "utf8").slice(0, 9000);
  const dir = path.join(LIB, "films", `nexus-${JOB.slice(0, 8)}`);
  fs.mkdirSync(dir, { recursive: true });

  const messages = [
    { role: "system", content: `${contract(seconds, SIZE)}\n\n<estilo>\n${style}\n</estilo>` },
    { role: "user", content: `Tema do filme: ${job.topic}\nDuração: ${seconds} segundos.` },
  ];
  let okHtml = false;
  for (let i = 1; i <= TRIES && !okHtml; i++) {
    await stage("escrevendo", { attempt: i });
    const answer = await ask(messages);
    const html = extractHtml(answer);
    messages.push({ role: "assistant", content: html ? `\`\`\`html\n${html}\n\`\`\`` : answer.slice(0, 4000) });
    if (!html) {
      messages.push({ role: "user", content: "Não veio um index.html completo. Devolva o arquivo inteiro num bloco ```html." });
      continue;
    }
    fs.writeFileSync(path.join(dir, "index.html"), html);
    await stage("testando", { attempt: i });
    const t = [0.5, seconds / 2, seconds - 0.5].map((x) => x.toFixed(2));
    const check = await run(["core/render/still.mjs", dir, ...t, "--size", SIZE], 240_000);
    if (check.ok) okHtml = true;
    else
      messages.push({
        role: "user",
        content: `O teste dos quadros falhou:\n${check.out.slice(-1500)}\nCorrija e devolva o index.html completo.`,
      });
  }
  if (!okHtml) throw new Error("a IA não conseguiu um filme que rode sem erro");

  await stage("renderizando");
  const out = path.join(dir, "out", "film.mp4");
  const r = await run(["core/render/video.mjs", dir, "--fps", "24", "--workers", "2", "--size", SIZE, "--out", out], 40 * 60_000);
  if (!r.ok || !fs.existsSync(out)) throw new Error(`render falhou: ${r.out.slice(-600)}`);
  await stage("enviando");
  await api("PUT", new Uint8Array(fs.readFileSync(out)), { "Content-Type": "video/mp4" });
  console.log("filme entregue");
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1])))
  main().catch(async (e) => {
    console.error(e);
    await api("POST", { stage: "falhou", error: String(e.message || e).slice(0, 500) }).catch(() => {});
    process.exit(1);
  });
