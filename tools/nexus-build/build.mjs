// "Criar projeto" da Nexus. Roda numa máquina do GitHub (ver .github/workflows/nexus-build.yml).
// 1. pega o pedido e o plano aprovado  2. parte de um projeto aprovado parecido ou do modelo base
// 3. a IA da Nexus constrói etapa por etapa  4. instala, compila e testa; se der erro, corrige (até 6 voltas)
// 5. auditoria de segurança (scanner do Security Lab) e correção do que for grave
// 6. prints no celular e no computador  7. ensina à Nexus o que aprendeu com os erros  8. devolve o ZIP.
import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || "";
const JOB = process.env.JOB_ID || "";
const WORK = process.env.BUILD_DIR || path.join(process.env.RUNNER_TEMP || "/tmp", "projeto");
const FIX_TRIES = Number(process.env.BUILD_TRIES || 6);

const auth = { Authorization: `Bearer ${TOKEN}`, "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) nexus-build/1.0" };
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
const stage = (s, extra = {}) => api("POST", { stage: s.slice(0, 40), ...extra }).catch((e) => console.error(e.message));
/** linha do tempo ao vivo no chat da Nexus */
const event = (kind, text, extra = {}) => api("POST", { op: "event", kind, text, ...extra }).catch((e) => console.error(e.message));

function sh(cmd, args, opts = {}) {
  return new Promise((ok) =>
    execFile(cmd, args, { cwd: WORK, timeout: opts.timeout ?? 600_000, maxBuffer: 32 << 20, env: { ...process.env, CI: "1" } }, (err, stdout, stderr) =>
      ok({ ok: !err, out: `${stdout}\n${stderr}`.trim() }),
    ),
  );
}

// ---------- partes puras (testadas) ----------

/** Caminho seguro dentro do projeto: nada de ../, absoluto, .git, node_modules ou lockfile. */
export function safePath(p) {
  const clean = String(p || "").trim().replace(/^\.?\//, "").replace(/\\/g, "/");
  if (!clean || clean.length > 200 || clean.startsWith("/") || clean.split("/").some((s) => s === ".." || s === ".git" || s === "node_modules"))
    return null;
  if (/(^|\/)(package-lock\.json|\.env)$/.test(clean)) return null;
  return clean;
}

/** Arquivos da resposta da IA: blocos "=== FILE: caminho ===" … "=== END ===" (ou ```lang caminho). */
export function parseFiles(text) {
  const out = [];
  const re = /^=== FILE: (.+?) ===\s*\n([\s\S]*?)\n=== END ===/gm;
  for (const m of String(text).matchAll(re)) {
    const p = safePath(m[1]);
    if (p) out.push({ path: p, content: stripFence(m[2]) });
  }
  if (out.length) return out;
  const fence = /```[a-z]*[ \t]+(?:path=|file=)?["']?([\w./@-]+\.\w+)["']?[^\n]*\n([\s\S]*?)```/g;
  for (const m of String(text).matchAll(fence)) {
    const p = safePath(m[1]);
    if (p) out.push({ path: p, content: m[2] });
  }
  return out;
}
function stripFence(s) {
  const m = /^\s*```[^\n]*\n([\s\S]*?)\n```\s*$/.exec(s);
  return m ? m[1] : s;
}

/** Arquivos de texto do projeto, sem dependências nem saída de build. */
export function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git", "shots", "dist-preview"].includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}
const TEXT = /\.(tsx?|jsx?|css|html|json|md|sql|mjs|cjs|svg|txt|example)$/i;

/** Contexto para a IA: árvore + conteúdo dos arquivos que importam (cabe em ~60 mil caracteres). */
export function pickContext(dir, focus = [], limit = 60_000) {
  const files = listFiles(dir).filter((f) => TEXT.test(f) || f.endsWith(".env.example"));
  const score = (f) =>
    (focus.some((x) => f === x) ? 0 : 10) + (/^src\/(App|main)\.|styles\.css|lib\/site|package\.json/.test(f) ? 1 : 3) + (f.startsWith("src/") ? 0 : 2);
  let used = 0;
  const parts = [];
  for (const f of [...files].sort((a, b) => score(a) - score(b))) {
    const c = fs.readFileSync(path.join(dir, f), "utf8");
    if (used + c.length > limit) continue;
    used += c.length;
    parts.push(`=== FILE: ${f} ===\n${c}\n=== END ===`);
  }
  return `Arquivos do projeto:\n${files.join("\n")}\n\n${parts.join("\n\n")}`;
}

// ---------- trava contra cópia (mesma conta de src/lib/nexus/build-ref.ts) ----------
export function normLine(line) {
  const l = String(line).trim().replace(/\s+/g, " ");
  if (l.length < 25 || /^(import |export \* from|\/\/|\/\*|\*|<!--|"use )/.test(l)) return null;
  return l;
}
export function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
const CODE_RE = /\.(tsx?|jsx?|vue|svelte|css|scss|html|astro)$/i;
/** Linhas do projeto novo iguais às das referências (fora as do modelo base). */
export function copyCheck(dir, refPrints, basePrints) {
  const ref = new Set(refPrints);
  const base = new Set(basePrints);
  let total = 0;
  let same = 0;
  const byFile = {};
  for (const f of listFiles(dir).filter((f) => CODE_RE.test(f) && !f.startsWith("public/"))) {
    for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
      const n = normLine(line);
      if (!n) continue;
      const h = fnv(n);
      if (base.has(h)) continue;
      total++;
      if (ref.has(h)) {
        same++;
        byFile[f] = (byFile[f] ?? 0) + 1;
      }
    }
  }
  const files = Object.entries(byFile).sort((a, b) => b[1] - a[1]).map(([f]) => f);
  return { total, same, ratio: total ? same / total : 0, files };
}
function printsOf(dir) {
  const out = [];
  for (const f of listFiles(dir).filter((f) => CODE_RE.test(f)))
    for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
      const n = normLine(line);
      if (n) out.push(fnv(n));
    }
  return out;
}

export function rules(job) {
  const kind =
    job.type === "landing"
      ? [
          "Projeto: landing page (Vite + React + TypeScript, CSS puro em src/styles.css, gsap disponível).",
          "Dados do negócio em src/lib/site.ts. Visual cinematográfico de verdade: tipografia forte, ritmo, animação ligada ao negócio, mas o texto e o botão de contato aparecem mesmo sem animação.",
          "Responsivo (celular primeiro), acessível (contraste, foco visível, alt nas imagens), respeita prefers-reduced-motion.",
          "WhatsApp: use whatsappLink() de src/lib/site.ts.",
        ]
      : [
          "Projeto: sistema com login e painel (Vite + React + TypeScript + react-router-dom + Supabase).",
          "Login já existe (src/pages/Login.tsx, src/auth). Páginas novas entram em src/pages e no MENU de src/components/Layout.tsx e nas rotas de src/App.tsx.",
          "Cada tabela nova vai num arquivo SQL NOVO em supabase/migrations (002_..., 003_...), com RLS ligado e políticas por dono (auth.uid()). Nunca desligue RLS.",
          "Dados vêm do Supabase (supabase de src/lib/supabase.ts pode ser null: mostre como configurar). Sem dados inventados; listas vazias mostram estado vazio.",
          "Valide toda entrada de formulário. Nada de chave secreta no front.",
        ];
  return [
    "Você é um desenvolvedor sênior construindo um projeto real que vai ser entregue a um cliente.",
    ...kind,
    "Textos da interface em português do Brasil. Não invente avaliações, números, preços, endereços ou telefones que não estejam no pedido.",
    "O site também roda numa subpasta (prévia): arquivos de public/ sempre com `${import.meta.env.BASE_URL}assets/nome` (nunca \"/assets/...\" fixo)" + (job.type === "sistema" ? " e mantenha basename={import.meta.env.BASE_URL.replace(/\\/$/, \"\") || \"/\"} no BrowserRouter." : "."),
    "Não adicione dependências novas a menos que seja indispensável (se adicionar, devolva o package.json inteiro).",
    "Formato da resposta, OBRIGATÓRIO: para cada arquivo criado ou alterado, o conteúdo COMPLETO assim:",
    "=== FILE: caminho/do/arquivo ===",
    "(conteúdo inteiro do arquivo)",
    "=== END ===",
    "Nada fora desses blocos. Nunca devolva arquivo pela metade ou com '...'.",
    ...(job.lessons?.length ? ["", "Lições de projetos anteriores (siga):", ...job.lessons.map((l) => `- ${l}`)] : []),
    ...(job.studies?.length
      ? [
          "",
          "Estudos de técnica de projetos de referência. Aprenda a FORMA de fazer (organização, sistema visual, movimento, desempenho) e crie uma solução PRÓPRIA para este cliente: não repita textos, estrutura de seções, nomes de classes nem trechos de código.",
          ...job.studies.map((st) => `## ${st.name}\n${st.study}`),
        ]
      : []),
    ...(job.visual ? ["", "Direção visual (estudo das fotos de referência do cliente; siga o estilo, não copie):", job.visual] : []),
    ...(job.generated?.length
      ? ["", `Mídias criadas para este site (em public/assets/, use com \`\${import.meta.env.BASE_URL}assets/nome\`; vídeo com <video autoplay muted loop playsinline> e poster, áudio com <audio controls>): ${job.generated.join(", ")}`]
      : []),
    ...(job.skills ? ["", job.skills] : []),
  ].join("\n");
}

// ---------- IA ----------
async function ask(job, user, { strong = false } = {}) {
  const messages = [
    { role: "system", content: rules(job) },
    { role: "user", content: user },
  ];
  for (let i = 0; i < 3; i++) {
    try {
      const r = await api("POST", { op: "ai", messages, strong });
      const files = parseFiles(r.content || "");
      if (files.length) return files;
      messages.push({ role: "assistant", content: String(r.content || "").slice(0, 2000) }, {
        role: "user",
        content: "Faltou o formato. Devolva os arquivos nos blocos === FILE: caminho === … === END ===.",
      });
    } catch (e) {
      console.error("IA:", e.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  return [];
}

function applyLive(files, label) {
  const touched = apply(files);
  if (touched.length) {
    const first = files.find((f) => touched.includes(f.path));
    event("file", `${label}: ${touched.length} arquivo(s)`, { files: touched, path: first?.path, code: first?.content?.slice(0, 2500) });
  }
  return touched;
}

function apply(files) {
  const touched = [];
  for (const f of files) {
    if (f.path.endsWith(".json")) {
      try {
        JSON.parse(f.content);
      } catch {
        console.error("JSON inválido ignorado:", f.path);
        continue;
      }
    }
    const full = path.join(WORK, f.path);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, f.content.endsWith("\n") ? f.content : `${f.content}\n`);
    touched.push(f.path);
  }
  return touched;
}

async function unzipTo(bytes, dir) {
  const z = path.join(path.dirname(dir), "base.zip");
  fs.writeFileSync(z, bytes);
  fs.mkdirSync(dir, { recursive: true });
  await new Promise((ok) => execFile("unzip", ["-q", "-o", z, "-d", dir], () => ok()));
  fs.rmSync(z);
  const kids = fs.readdirSync(dir);
  if (kids.length === 1 && fs.statSync(path.join(dir, kids[0])).isDirectory()) {
    const inner = path.join(dir, kids[0]);
    for (const k of fs.readdirSync(inner)) fs.renameSync(path.join(inner, k), path.join(dir, k));
    fs.rmdirSync(inner);
  }
  fs.rmSync(path.join(dir, "shots"), { recursive: true, force: true });
}

async function check() {
  const pkg = JSON.parse(fs.readFileSync(path.join(WORK, "package.json"), "utf8"));
  const inst = await sh("npm", ["install", "--no-audit", "--no-fund"], { timeout: 600_000 });
  if (!inst.ok) return { ok: false, log: `npm install falhou:\n${inst.out.slice(-4000)}` };
  const b = await sh("npm", ["run", "build"]);
  if (!b.ok) return { ok: false, log: `npm run build falhou:\n${b.out.slice(-6000)}` };
  if (pkg.scripts?.test) {
    const t = await sh("npm", ["test"]);
    if (!t.ok) return { ok: false, log: `npm test falhou:\n${t.out.slice(-6000)}` };
  }
  return { ok: true, log: "" };
}

/** Arquivos citados no erro (para a IA olhar primeiro). */
export function filesInLog(log, known) {
  return known.filter((f) => log.includes(f)).slice(0, 12);
}

async function fixLoop(job, label) {
  const fixes = [];
  for (let i = 1; i <= FIX_TRIES; i++) {
    const r = await check();
    if (r.ok) {
      event("test", "Compilou e passou nos testes");
      return { ok: true, fixes };
    }
    await stage(`${label}: corrigindo (${i})`);
    event("fix", `Erro encontrado, corrigindo (tentativa ${i})`, { code: r.log.split("\n").filter((l) => /error|erro|failed|TS\d+/i.test(l)).slice(0, 8).join("\n").slice(0, 1500), path: "erro" });
    const focus = filesInLog(r.log, listFiles(WORK));
    // Codex (lógica e correção) só quando as IAs da Nexus não resolveram
    const strong = (job.strong ? i >= 2 : i >= 4) ? "codex" : false;
    const files = await ask(job, `${pickContext(WORK, focus)}\n\nO projeto não passou:\n${r.log}\n\nCorrija a causa. Devolva só os arquivos alterados.`, { strong });
    const touched = applyLive(files, "Correção");
    fixes.push({ error: r.log.split("\n").filter((l) => /error|erro|failed|cannot|not found|TS\d+/i.test(l)).slice(0, 6).join("\n").slice(0, 800), files: touched });
  }
  const last = await check();
  return { ok: last.ok, fixes, log: last.log };
}

// ---------- auditoria (scanner do Security Lab) ----------
async function audit() {
  const local = path.join(HERE, "node_modules", ".bin", "tsx");
  const r = fs.existsSync(local)
    ? await sh(local, [path.join(HERE, "audit.ts"), WORK], { timeout: 300_000 })
    : await sh("npx", ["--yes", "tsx", path.join(HERE, "audit.ts"), WORK], { timeout: 300_000 });
  try {
    const start = r.out.indexOf('{"findings"');
    return JSON.parse(r.out.slice(start >= 0 ? start : r.out.indexOf("{")));
  } catch {
    console.error("auditoria:", r.out.slice(-500));
    event("info", `A auditoria de segurança não rodou: ${r.out.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 200)}`);
    return null;
  }
}

// ---------- prints ----------
export async function screenshots(job) {
  const shots = [];
  const server = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore" });
  try {
    for (let i = 0; i < 30; i++) {
      const ok = await fetch("http://127.0.0.1:4173/").then((r) => r.ok, () => false);
      if (ok) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const pages = job.type === "landing" ? ["/"] : ["/login"];
    for (const [name, vp] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      for (const p of pages) {
        await page.goto(`http://127.0.0.1:4173${p}`, { waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(1200);
        const png = await page.screenshot({ fullPage: true, type: "png" });
        fs.mkdirSync(path.join(WORK, "shots"), { recursive: true });
        fs.writeFileSync(path.join(WORK, "shots", `${name}.png`), png);
        shots.push({ name, png, errors });
      }
      await ctx.close();
    }
    await browser.close();
  } finally {
    server.kill();
  }
  return shots;
}

async function zipProject() {
  const out = path.join(path.dirname(WORK), "projeto.zip");
  fs.rmSync(out, { force: true });
  await new Promise((ok, no) =>
    execFile("zip", ["-qr", out, ".", "-x", "node_modules/*", "dist/*", "dist-preview/*", ".env"], { cwd: WORK }, (e) => (e ? no(e) : ok())),
  );
  return new Uint8Array(fs.readFileSync(out));
}

let installed = false;
/** publica a prévia e reenvia todos os arquivos; cache em memória nunca prova persistência no Storage */
async function publishPreview(job, label) {
  if (!job.preview_base) return false;
  try {
    if (!installed) {
      const inst = await sh("npm", ["install", "--no-audit", "--no-fund"], { timeout: 600_000 });
      installed = inst.ok;
      if (!inst.ok) return false;
    }
    const b = await sh("npx", ["vite", "build", "--base", job.preview_base, "--outDir", "dist-preview", "--emptyOutDir"]);
    if (!b.ok) return false;
    const dir = path.join(WORK, "dist-preview");
    previewHtml(dir);
    const files = listFiles(dir);
    if (!files.includes("index.html")) throw new Error("Vite não gerou dist-preview/index.html");
    if (!files.length || files.length > 400) throw new Error(`Quantidade inválida de arquivos da prévia: ${files.length}`);

    // Confere os assets referenciados no HTML antes de publicar.
    const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    const refs = [...indexHtml.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map((m) => m[1])
      .filter((u) => !/^https?:\/\//i.test(u) && /\.(?:m?js|css)(?:[?#]|$)/i.test(u));
    for (const ref of refs) {
      const clean = decodeURIComponent(ref.split(/[?#]/)[0]).replace(/^\//, "");
      const parts = clean.split("/");
      const assetIndex = parts.indexOf("assets");
      const asset = assetIndex >= 0 ? parts.slice(assetIndex).join("/") : "";
      if (!asset || !fs.existsSync(path.join(dir, asset))) {
        throw new Error(`Arquivo referenciado não existe no build: ${ref}`);
      }
    }

    let total = 0;
    let sent = 0;
    for (const f of files) {
      const buf = fs.readFileSync(path.join(dir, f));
      total += buf.length;
      if (total > 45 * 1024 * 1024) throw new Error("Prévia ultrapassou 45 MB; nenhum build parcial será marcado como pronto");
      // Sempre reenvia: não usa cache de processo para presumir que o Supabase ainda tem o arquivo.
      const uploaded = await api("PUT", new Uint8Array(buf), `&part=site&path=${encodeURIComponent(f)}`, { "Content-Type": "application/octet-stream" });
      if (!uploaded || uploaded.ok !== true) throw new Error(`Storage não confirmou o arquivo: ${f}`);
      sent++;
    }
    if (sent !== files.length) throw new Error(`Upload incompleto: ${sent}/${files.length}`);

    // Habilita temporariamente a URL para validar a leitura real pelo endpoint público.
    await api("POST", { op: "preview", ok: true, files: sent });
    const checkUrl = new URL(job.preview_base, `${NEXUS}/`);
    checkUrl.searchParams.set("_preview_check", String(Date.now()));
    const check = await fetch(checkUrl, { headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } });
    const checkType = check.headers.get("content-type") || "";
    const checkBody = check.ok ? await check.text() : "";
    if (!check.ok || !checkType.includes("text/html") || !/<!doctype html|<html[\s>]/i.test(checkBody)) {
      await api("POST", { op: "preview", ok: false, files: 0 }).catch(() => {});
      throw new Error(`Prévia não confirmou leitura do index.html (${check.status}, ${checkType || "sem Content-Type"})`);
    }

    // Verifica pela rota pública se os arquivos realmente podem ser lidos do Storage.
    // Isso detecta upload aceito pela API, mas ausente/inacessível na URL consumida pelo iframe.
    for (let i = 0; i < files.length; i += 8) {
      const batch = files.slice(i, i + 8);
      const results = await Promise.all(batch.map(async (file) => {
        const assetUrl = new URL(file.split("/").map(encodeURIComponent).join("/"), checkUrl);
        const response = await fetch(assetUrl, { headers: { "Cache-Control": "no-cache", Pragma: "no-cache" } });
        if (!response.ok) throw new Error(`Arquivo não pode ser lido pela prévia: ${file} (HTTP ${response.status})`);
        const bytes = await response.arrayBuffer();
        if (!bytes.byteLength) throw new Error(`Arquivo vazio na prévia: ${file}`);
        if (file.endsWith(".js") || file.endsWith(".mjs")) {
          const type = response.headers.get("content-type") || "";
          if (!type.includes("javascript")) throw new Error(`MIME incorreto para ${file}: ${type || "ausente"}`);
        }
        return true;
      }));
      if (results.some((ok) => !ok)) throw new Error("Verificação de leitura incompleta");
    }
    event("preview", `Prévia atualizada: ${label} (${files.length} arquivos, ${sent} enviados e confirmados no Storage)`);
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  } catch (e) {
    console.error("prévia:", e.message);
    return false;
  }
}

/** Diagnóstico da prévia. Não reescreve os bundles do Vite: módulos e chunks devem ser servidos como arquivos. */
export const PREVIEW_GUARD = `<script>(function(){
"use strict";
var errors=[],limit=12;
function memoryStorage(){var data=Object.create(null);return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(data,k)?data[k]:null},setItem:function(k,v){data[String(k)]=String(v)},removeItem:function(k){delete data[String(k)]},clear:function(){data=Object.create(null)},key:function(i){return Object.keys(data)[i]||null},get length(){return Object.keys(data).length}}}
["localStorage","sessionStorage"].forEach(function(n){try{var s=window[n];s.setItem("__nexus_probe__","1");s.removeItem("__nexus_probe__")}catch(e){try{Object.defineProperty(window,n,{value:memoryStorage(),configurable:true})}catch(_){}}});
function show(){var b=document.getElementById("nexus-preview-error");if(!b){b=document.createElement("section");b.id="nexus-preview-error";b.setAttribute("role","alert");b.style.cssText="position:fixed;inset:auto 8px 8px;z-index:2147483647;background:#2b0b0b;color:#fff;font:12px/1.45 monospace;padding:12px;border-radius:9px;border:2px solid #ff5555;max-height:45vh;overflow:auto;white-space:pre-wrap;box-shadow:0 4px 24px #0008";(document.body||document.documentElement).appendChild(b)}b.textContent="A prévia encontrou um erro. Envie esta mensagem à Nexus:\\n\\n"+errors.join("\\n")}
function add(s){s=String(s||"Erro desconhecido").slice(0,500);if(errors.length<limit&&errors.indexOf(s)<0){errors.push(s);show()}}
window.addEventListener("error",function(e){var target=e.target;if(target&&target!==window){add("Falha ao carregar recurso: "+(target.src||target.href||target.tagName));return}add((e.message||"Erro JavaScript")+(e.filename?"\\n"+e.filename+":"+e.lineno+":"+e.colno:""))},true);
window.addEventListener("unhandledrejection",function(e){var r=e.reason;add("Promise rejeitada: "+(r&&r.stack||r&&r.message||r))});
window.addEventListener("securitypolicyviolation",function(e){add("Bloqueio de segurança: "+e.violatedDirective+" ("+e.blockedURI+")")});
window.addEventListener("load",function(){setTimeout(function(){var root=document.getElementById("root");if(root&&!root.children.length)add("A página carregou, mas o aplicativo não apareceu em #root. Verifique os módulos e os recursos do site.")},5000)});
})();</script>`;

/** Converte o entrypoint Vite em uma página autocontida. Recursos incompatíveis abortam a publicação, nunca geram uma prévia parcialmente quebrada. */
export function inlinePreviewHtml(dir) {
  const file = path.join(dir, "index.html");
  let html = fs.readFileSync(file, "utf8");
  if (!/<html[\\s>]/i.test(html) || !/<body[\\s>]/i.test(html)) throw new Error("index.html inválido");
  // O bundle principal do Vite é inline; recusa chunks restantes em vez de publicar uma página que pode ficar branca.
  const scripts = [...html.matchAll(/<script\\b([^>]*)src=["']([^"']+)["'][^>]*>\\s*<\\/script>/gi)];
  for (const m of scripts) {
    const src = m[2];
    if (/^(?:https?:)?\\/\\//i.test(src)) throw new Error("Prévia autocontida: script externo não permitido: " + src);
    const rel = decodeURIComponent(src.split(/[?#]/)[0]).replace(/^\\//, "");
    const target = path.resolve(dir, rel);
    if (!target.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(target)) throw new Error("Bundle da prévia ausente: " + src);
    const js = fs.readFileSync(target, "utf8");
    if (/(^|[;{}\\n])\\s*import\\s*(?:["'{(])/m.test(js)) throw new Error("O bundle ainda depende de chunks JavaScript separados: " + src);
    html = html.replace(m[0], '<script type="module">\\n' + js.replace(/<\\/script/gi, "<\\\\/script") + "\\n</script>");
  }
  const styles = [...html.matchAll(/<link\\b(?=[^>]*rel=["']stylesheet["'])[^>]*href=["']([^"']+)["'][^>]*>/gi)];
  for (const m of styles) {
    const href=m[1];
    if (/^(?:https?:)?\\/\\//i.test(href)) throw new Error("Prévia autocontida: folha externa não permitida: " + href);
    const rel=decodeURIComponent(href.split(/[?#]/)[0]).replace(/^\\//,"");
    const target=path.resolve(dir,rel);
    if (!target.startsWith(path.resolve(dir)+path.sep)||!fs.existsSync(target)) throw new Error("CSS da prévia ausente: "+href);
    const css=fs.readFileSync(target,"utf8");
    html=html.replace(m[0], '<style>\\n'+css.replace(/<\\/style/gi,"<\\\\/style")+"\\n</style>");
  }
  if (/<script\\b[^>]*\\bsrc=|<link\\b[^>]*\\brel=["']stylesheet["'][^>]*\\bhref=/i.test(html)) throw new Error("A prévia ainda referencia scripts ou CSS externos");
  if (!html.includes("nexus-preview-error")) html=html.replace(/<head([^>]*)>/i, '<head$1><meta http-equiv="Cache-Control" content="no-store, no-cache, must-revalidate">'+PREVIEW_GUARD);
  fs.writeFileSync(file,html);
  return {html, bytes:Buffer.byteLength(html)};
}

/** Mantém o index e os bundles do Vite intactos. Só injeta o diagnóstico e desativa cache na página. */
export function previewHtml(dir) {
  return inlinePreviewHtml(dir);
}

async function generateImages(job) {
  const list = (job.images ?? []).slice(0, 6);
  const out = [];
  for (const im of list) {
    const label = im.kind === "video" ? "vídeo" : im.kind === "audio" ? "narração" : "imagem";
    await stage(`gerando ${label}: ${im.name}`);
    try {
      const r = await api("POST", { op: "image", name: im.name, prompt: im.prompt, kind: im.kind ?? "image" });
      if (!r?.base64) continue;
      const dest = path.join(WORK, "public", "assets", r.file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(r.base64, "base64"));
      out.push(r.file);
      event("image", `${label[0].toUpperCase()}${label.slice(1)} criada pela Nexus: ${r.file}`, { files: [`public/assets/${r.file}`] });
    } catch (e) {
      event("info", `Não consegui gerar ${im.name} (${String(e.message).slice(0, 80)}); sigo sem ela.`);
    }
  }
  return out;
}

async function main() {
  const job = await api("GET");
  console.log(`=== Projeto ${job.id} (${job.type}) ${job.base ? "a partir de projeto aprovado" : "a partir do modelo base"}`);
  fs.rmSync(WORK, { recursive: true, force: true });
  if (job.base) {
    await stage("abrindo projeto aprovado");
    await unzipTo(await api("GET", null, "&asset=base"), WORK);
  } else fs.cpSync(path.join(HERE, "templates", job.type), WORK, { recursive: true });
  for (const name of job.assets ?? []) {
    const bytes = await api("GET", null, `&asset=file&name=${encodeURIComponent(name)}`);
    const dest = path.join(WORK, "public", "assets", name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
  }
  event("step", job.base ? "Abrindo o projeto anterior para ajustar" : `Começando: ${job.plan?.name ?? "projeto"}`);
  if (!job.base && job.images?.length) {
    event("step", `Criando ${job.images.length} mídia(s) com as ferramentas da Nexus${job.references?.length ? " (guiadas pelas suas fotos de referência)" : ""}`);
    job.generated = await generateImages(job);
  }
  const assetNote = job.assets?.length ? `\nFotos do cliente para usar no site, em public/assets/ (use com \`\${import.meta.env.BASE_URL}assets/nome\`): ${job.assets.join(", ")}` : "";
  const plan = typeof job.plan === "string" ? job.plan : JSON.stringify(job.plan, null, 2);
  const steps = job.changes
    ? [{ title: "Ajustes pedidos", detail: job.changes }]
    : (job.plan?.steps ?? [{ title: "Construir", detail: job.brief }]);

  for (const [i, s] of steps.entries()) {
    await stage(`etapa ${i + 1}/${steps.length}: ${s.title}`);
    event("step", `Etapa ${i + 1}/${steps.length}: ${s.title}`);
    const files = await ask(
      job,
      `Pedido do cliente:\n${job.brief}\n\nPlano aprovado:\n${plan}${assetNote}\n\n${job.base ? "Este projeto partiu de um trabalho aprovado de outro cliente: troque TODO o conteúdo (nomes, textos, contatos, imagens) pelo deste pedido e mantenha só a qualidade e a estrutura.\n\n" : ""}${pickContext(WORK)}\n\nAgora faça a etapa ${i + 1} de ${steps.length}: ${s.title}\n${s.detail ?? ""}`,
      // divisão: Claude no visual/texto, Codex na lógica/dados
      { strong: job.strong ? (s.who === "logic" ? "codex" : "claude") : false },
    );
    applyLive(files, s.title);
    console.log(`etapa ${i + 1}: ${files.length} arquivo(s)`);
    await publishPreview(job, `etapa ${i + 1}/${steps.length}`);
  }

  await stage("instalando e testando");
  let res = await fixLoop(job, "testes");
  let copyInfo = null;
  const fixes = [...res.fixes];

  // revisão de qualidade por outra IA (Gemini no Puter): compara com o plano e as skills e melhora
  if (res.ok) {
    await stage("revisão de qualidade");
    event("step", "Revisão de qualidade por outra IA");
    const files = await ask(
      job,
      `Pedido do cliente:\n${job.brief}\n\nPlano aprovado:\n${plan}\n\n${pickContext(WORK)}\n\nVocê é o revisor. Confira se o projeto cumpre o plano e as skills (visual, responsivo, acessibilidade, desempenho, textos sem dado inventado). Corrija o que estiver abaixo do nível de um trabalho profissional. Se estiver tudo bom, devolva só o arquivo src/App.tsx sem mudanças.`,
      { strong: "review" },
    );
    if (applyLive(files, "Revisão").length) {
      const again = await fixLoop(job, "pós-revisão");
      fixes.push(...again.fixes);
      res = again;
    }
  }

  if (res.ok && !job.base && job.fingerprint?.length) {
    const basePrints = printsOf(path.join(HERE, "templates", job.type));
    let c = copyCheck(WORK, job.fingerprint, basePrints);
    console.log(`trava contra cópia: ${c.same}/${c.total} linhas iguais às referências`);
    for (let round = 1; round <= 2 && c.same >= 15 && c.ratio > 0.12; round++) {
      await stage(`refazendo partes copiadas (${round})`);
      const files = await ask(
        job,
        `${pickContext(WORK, c.files.slice(0, 6))}\n\nEstes arquivos ficaram parecidos demais com um projeto de referência (${Math.round(c.ratio * 100)}% das linhas iguais): ${c.files.slice(0, 6).join(", ")}.\nReescreva-os com solução e código PRÓPRIOS (outra estrutura, outros nomes, outra forma de animar), mantendo o que eles fazem para este cliente. Devolva só os arquivos alterados.`,
        { strong: "claude" },
      );
      if (!applyLive(files, "Reescrita própria").length) break;
      res = await fixLoop(job, "pós-reescrita");
      fixes.push(...res.fixes);
      c = copyCheck(WORK, job.fingerprint, basePrints);
    }
    copyInfo = { same: c.same, total: c.total, ratio: Math.round(c.ratio * 1000) / 10 };
  }

  await stage("auditoria de segurança");
  event("step", "Auditoria de segurança");
  let auditResult = await audit();
  const grave = (auditResult?.findings ?? []).filter((f) => ["critica", "alta"].includes(f.severity) && f.confirmed);
  if (grave.length) {
    await stage("corrigindo segurança");
    const files = await ask(
      job,
      `${pickContext(WORK, grave.map((f) => f.file))}\n\nA auditoria de segurança achou:\n${grave
        .slice(0, 15)
        .map((f) => `- [${f.severity}] ${f.title} em ${f.file}:${f.line ?? "?"} → ${f.fix}`)
        .join("\n")}\n\nCorrija todos. Devolva só os arquivos alterados.`,
      { strong: "codex" },
    );
    if (applyLive(files, "Segurança").length) {
      const again = await fixLoop(job, "pós-segurança");
      fixes.push(...again.fixes);
      res = again;
      auditResult = (await audit()) ?? auditResult;
    }
  }
  if (auditResult) await api("POST", { op: "audit", ...auditResult, copy: copyInfo }).catch((e) => console.error(e.message));

  if (res.ok) {
    await stage("tirando prints");
    try {
      for (const s of await screenshots(job)) await api("PUT", new Uint8Array(s.png), `&part=shot-${s.name}`, { "Content-Type": "image/png" });
    } catch (e) {
      console.error("prints:", e.message);
    }
  }

  // prévia final (já com correções, revisão e segurança)
  if (res.ok) await publishPreview(job, "versão final");

  if (fixes.length) {
    await stage("aprendendo com os erros");
    try {
      const r = await api("POST", {
        op: "ai",
        messages: [
          {
            role: "system",
            content:
              'Transforme erros corrigidos em regras curtas para não repetir em projetos futuros. Responda só JSON: {"lessons":["regra 1","regra 2"]} (no máximo 4, cada uma com até 200 caracteres, geral e não ligada a este cliente).',
          },
          { role: "user", content: JSON.stringify(fixes).slice(0, 12_000) },
        ],
      });
      const m = /\{[\s\S]*\}/.exec(r.content || "");
      const lessons = m ? JSON.parse(m[0]).lessons : [];
      if (Array.isArray(lessons) && lessons.length) await api("POST", { op: "lessons", lessons });
    } catch (e) {
      console.error("lições:", e.message);
    }
  }

  if (!res.ok)
    fs.writeFileSync(
      path.join(WORK, "LEIA-ME-ERRO-DE-BUILD.md"),
      `# O projeto ainda não compila\n\nA Nexus tentou corrigir ${FIX_TRIES} vezes. Último erro:\n\n\`\`\`\n${(res.log || "").slice(-4000)}\n\`\`\`\n`,
    );
  event("done", res.ok ? "Pronto: compilou, passou nos testes e a prévia está no ar" : "Entregue, mas ainda com erro de build");
  await stage("empacotando");
  await api("PUT", await zipProject(), "", { "Content-Type": "application/zip", "x-build-ok": res.ok ? "1" : "0" });
  console.log(res.ok ? "=== Pronto: compilou e passou nos testes" : "=== Entregue com erro de build (veja o LEIA-ME)");
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch(async (e) => {
    console.error(e);
    await stage("falhou", { error: String(e.message || e).slice(0, 300) });
    process.exit(1);
  });
