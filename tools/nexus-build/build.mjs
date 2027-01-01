// "Criar projeto" da Nexus. Roda numa máquina do GitHub (ver .github/workflows/nexus-build.yml).
// 1. pega o pedido e o plano aprovado  2. parte de um projeto aprovado parecido ou do modelo base
// 3. a IA da Nexus constrói etapa por etapa  4. instala, compila e testa; se der erro, tenta corrigir (até 3 rodadas)
// 5. auditoria de segurança (scanner do Security Lab) e correção do que for grave
// 6. prints no celular e no computador  7. ensina à Nexus o que aprendeu com os erros  8. devolve o ZIP.
import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CLIENT_LESSONS, ensureScenes, learnGuide, makeSpec, parseJson, parseReview, parseScenes, readSceneFiles, reviewerGuide, sceneDirectorGuide, sceneGuide, setSiteRules, usesEngine, writeComponents, writeSpec } from "./engine.mjs";
import { cutoutImmersionTools } from "./cutout.mjs";
import { compareTokens, copiedTheme, studyBrief, studySystem, tokenProbe } from "./copy-app.mjs";
import { checkGlb, generate3D, optimizeGlb } from "./gen3d.mjs";
import { CAP_VERSION, apkHasSite, appIcon, run as runIn, setVersion, storeAssets, webDirOf, writeIcons } from "./android.mjs";
import { MECHANICS_SYSTEM, makeGame, playtest, readGame, usesGameEngine, wantsGame3D, writeGame } from "./engine-game.mjs";
import { DESIGN_LOGIC, IDENTITY_SYSTEM, MODEL3D_SYSTEM, collectFonts, collectPalette, isVivid, REMIX_SYSTEM, collectContacts, collectImages, collectTexts, flattenRoot, leftovers, makeStaticProject, mirrorSite, replaceColors, replaceEverywhere, stripSecretsAndTests } from "./remix.mjs";
import { LOGO_PROMPT, optimizeAssets, parseLogoAnswer, parsePhotoCaptions, rewriteRefs, thumbnails } from "./media.mjs";
import { makeBlueprint, pieceComponent, pieceGuide, similarLearned, usesFreeEngine, writeFreeBase } from "./engine-free.mjs";
import { customPageGuide, dropCustomPage, fillOrder, makeApp, sampleValue, usesAppEngine, writeApp, writeCustomRegistry } from "./engine-app.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || "";
const JOB = process.env.JOB_ID || "";
const WORK = process.env.BUILD_DIR || path.join(process.env.RUNNER_TEMP || "/tmp", "projeto");
// V73: teto de tentativas de conserto. Era 3 (limitava demais). Agora 12, e o loop é por PROGRESSO:
// enquanto derrubar erro, continua até zerar; só desiste se travar de verdade. Dá pra subir com BUILD_TRIES.
const FIX_TRIES = Number(process.env.BUILD_TRIES || 12);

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
// V57.1: cada linha da linha do tempo diz QUAL agente da equipe está trabalhando (aparece na tela)
let AGENT = "";
export const setAgent = (name) => {
  AGENT = name;
};
const event = (kind, text, extra = {}) => api("POST", { op: "event", kind, text, ...(AGENT ? { agent: AGENT } : {}), ...extra }).catch((e) => console.error(e.message));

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

// V35: padrão de qualidade. O que o dono reclamou vira regra fixa e é conferido em qualityIssues().
export const QUALITY = {
  common: [
    "- Ícones de rede SEMPRE os oficiais de src/components/BrandIcons.tsx: WhatsApp = <WhatsAppIcon />, Instagram = <InstagramIcon />. Proibido ícone de telefone em botão de WhatsApp e proibido mostrar Instagram só como texto \"@perfil\" (sempre ícone + link para o perfil).",
    "- Telefone na tela sempre formatado com phoneDisplay() de src/lib/site.ts: (11) 93620-0449. Nunca números colados.",
    "- Português correto (acentos, crase, maiúsculas). Revise cada texto antes de devolver.",
    "- Nada de espaço vazio: nenhuma seção com buraco grande sem conteúdo; conteúdo nunca fica invisível esperando animação (sem JS ou com prefers-reduced-motion tudo aparece).",
  ],
  landing: [
    "- Cabeçalho com MENU de navegação: links para as seções (Início, a vitrine/serviços, sobre, contato…) e botão de contato; no celular vira botão de menu (aria-expanded) que abre a lista.",
    "- Cinematográfico de verdade: pelo menos UMA cena de rolagem ligada ao negócio com gsap + ScrollTrigger (pin/scrub: camadas, revelação, transformação), transições entre seções, tipografia display grande, ritmo de seções alternando (tela cheia, grade, faixa, citação). Lista de cards um embaixo do outro NÃO é cinematográfico.",
    "- Hero de tela cheia com imagem/vídeo, título forte e chamada principal visível sem rolar.",
  ],
  sistema: [
    "- Menu lateral (no celular, gaveta) com TODAS as páginas, começando pelo Painel (dashboard) com indicadores, gráfico ou lista recente vindos do banco.",
    "- Visual premium também no painel: tipografia, espaçamento, estados vazios bonitos, carregamento e erro tratados.",
  ],
};
QUALITY.landing = [...QUALITY.landing, ...QUALITY.common];
QUALITY.sistema = [...QUALITY.sistema, ...QUALITY.common];

export function rules(job, over = {}) {
  // V55: cada agente da equipe recebe as SUAS skills e os SEUS estudos (não tudo para todos)
  if (over.skills !== undefined || over.studies !== undefined) job = { ...job, ...(over.skills !== undefined ? { skills: over.skills } : {}), ...(over.studies !== undefined ? { studies: over.studies } : {}) };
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
    "Você é um diretor de arte e desenvolvedor sênior construindo um projeto real que vai ser entregue a um cliente exigente. Capricho vale mais que velocidade: entregue o nível de um estúdio premiado, nunca um modelo genérico.",
    ...kind,
    "",
    "PADRÃO DE QUALIDADE (obrigatório, a Nexus confere antes de entregar):",
    ...QUALITY[job.type === "sistema" ? "sistema" : "landing"],
    ...(job.direction ? ["", "DIREÇÃO DE ARTE aprovada para este projeto (siga à risca):", job.direction] : []),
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
          "Estudos de projetos de referência. Aprenda a codar NESTA qualidade: pode reaproveitar a montagem e o estilo do código (organização, sistema visual, movimento, desempenho) e, a partir dele, criar ideias novas e melhores para este cliente. NUNCA leve as informações da referência (nome, textos, fotos, contatos, preços): tudo isso vem deste pedido.",
          ...job.studies.map((st) => `## ${st.name}\n${st.study}${st.techniques ? `\n\nCódigo de movimento desta referência (pode reaproveitar a montagem: gsap/ScrollTrigger, pin, scrub, camadas, transições; adapte e melhore para este cliente, com o conteúdo DELE):\n\`\`\`\n${st.techniques}\n\`\`\`` : ""}`),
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
/** Mostra na linha do tempo qual IA escreveu e avisa quando foi um modelo fraco. */
function noteModel(job, r) {
  if (!r?.model) return;
  job.models = job.models ?? new Set();
  if (job.models.has(r.model)) return;
  job.models.add(r.model);
  event("info", r.weak ? `Atenção: esta parte foi escrita por ${r.model}, um modelo mais fraco que o Claude (o Puter está sem cota ou fora). O resultado pode ficar abaixo do esperado.` : `IA usada: ${r.model}`);
}

/** Pede texto livre (sem arquivos) à IA forte. */
async function askText(job, system, user, strong = "claude") {
  try {
    const r = await api("POST", { op: "ai", messages: [{ role: "system", content: system }, { role: "user", content: user }], strong });
    noteModel(job, r);
    return String(r.content || "").trim();
  } catch (e) {
    console.error("IA:", e.message);
    return "";
  }
}
async function ask(job, user, { strong = false, skills, studies, puter = false } = {}) {
  const messages = [
    { role: "system", content: rules(job, { skills, studies }) },
    { role: "user", content: user },
  ];
  for (let i = 0; i < 3; i++) {
    try {
      const r = await api("POST", { op: "ai", messages, strong, ...(puter ? { puter: true } : {}) });
      noteModel(job, r);
      const files = parseFiles(r.content || "");
      // V57.5: quem escreveu (para a Nexus decidir se confia no código ou monta com peças testadas)
      if (files.length) return Object.assign(files, { model: r.model, weak: Boolean(r.weak) });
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
  const touched = apply(files, WORK);
  if (touched.length) {
    const first = files.find((f) => touched.includes(f.path));
    event("file", `${label}: ${touched.length} arquivo(s)`, { files: touched, path: first?.path, code: first?.content?.slice(0, 2500) });
  }
  return touched;
}

export function apply(files, dir = WORK) {
  const touched = [];
  const root = path.resolve(dir);
  for (const f of files) {
    if (!f || typeof f.path !== "string" || typeof f.content !== "string") continue;
    if (f.path.endsWith(".json")) {
      try {
        JSON.parse(f.content);
      } catch {
        console.error("JSON inválido ignorado:", f.path);
        continue;
      }
    }
    const full = path.resolve(root, f.path);
    if (full !== root && !full.startsWith(root + path.sep)) {
      console.error("Caminho de correção fora do projeto ignorado:", f.path);
      continue;
    }
    if (fs.existsSync(full) && fs.readFileSync(full, "utf8") === (f.content.endsWith("\n") ? f.content : `${f.content}\n`)) continue;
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

// V70: a saída do vite/rolldown termina com a PILHA (node_modules), que não ajuda a consertar.
// Este filtro tira a pilha e mantém as MENSAGENS de erro reais (arquivo + "Could not resolve ..."),
// pra o auto-conserto ter o que corrigir e pra aparecer no log o erro de verdade.
export function buildErr(out) {
  const kept = String(out || "")
    .split("\n")
    .filter((l) => !/^\s*at\s|node_modules[\\/]|aggregateBindingErrorsIntoJsError|unwrapBindingResult|errors:\s*\[Getter/.test(l));
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(-4500);
}

async function check() {
  const pkg = JSON.parse(fs.readFileSync(path.join(WORK, "package.json"), "utf8"));
  const inst = await sh("npm", ["install", "--no-audit", "--no-fund"], { timeout: 600_000 });
  if (!inst.ok) return { ok: false, log: `npm install falhou:\n${buildErr(inst.out)}` };
  const b = await sh("npm", ["run", "build"]);
  if (!b.ok) return { ok: false, log: `npm run build falhou:\n${buildErr(b.out)}` };
  // V62.8: o script "test" padrão do npm é um placeholder que SEMPRE falha (echo "no test specified" && exit 1).
  // Um site copiado/remixado vem com ele; rodar isso reprovava a cópia à toa. Só roda teste de verdade.
  const testScript = String(pkg.scripts?.test ?? "");
  const hasRealTest = testScript && !/no test specified/i.test(testScript);
  if (hasRealTest) {
    const t = await sh("npm", ["test"]);
    if (!t.ok) return { ok: false, log: `npm test falhou:\n${t.out.slice(-6000)}` };
  }
  return { ok: true, log: "" };
}

/** Arquivos citados no erro (para a IA olhar primeiro). */
export function filesInLog(log, known) {
  return known.filter((f) => log.includes(f)).slice(0, 12);
}

export async function fixLoop(job, label, options = {}) {
  // compilar/testar é do Corretor; depois a linha do tempo volta para quem estava trabalhando
  const prevAgent = AGENT;
  setAgent("Corretor");
  try {
    return await fixLoopInner(job, label, options);
  } finally {
    setAgent(prevAgent);
  }
}
async function fixLoopInner(job, label, options = {}) {
  const fixes = [];
  const dir = options.dir ?? WORK;
  const runCheck = options.check ?? check;
  const runStage = options.stage ?? stage;
  const runEvent = options.event ?? event;
  const runAsk = options.ask ?? ask;
  const runApply = options.apply ?? ((files, name) => applyLive(files, name));
  const maxTries = options.maxTries ?? FIX_TRIES;
  // V73: conta os erros que sobraram, pra saber se a tentativa PROGREDIU (derrubou erro).
  const contaErros = (log) => String(log).split("\n").filter((l) => /\berror\b|\bTS\d+\b|failed|cannot|not assignable|expected|is not/i.test(l)).length;
  let previousError = "";
  let errosAntes = Infinity; // quantos erros havia na rodada passada
  let semProgresso = 0; // rodadas seguidas SEM derrubar nenhum erro
  for (let i = 1; i <= maxTries; i++) {
    const r = await runCheck();
    if (r.ok) {
      runEvent("test", "Compilou e passou nos testes");
      return { ok: true, fixes };
    }
    const erros = contaErros(r.log);
    if (erros < errosAntes) semProgresso = 0; else semProgresso += 1; // derrubou erro? zera o contador de travamento
    errosAntes = erros;
    await runStage(`${label}: corrigindo (${i})`);
    runEvent("fix", `Erro encontrado, corrigindo (tentativa ${i}) — ${erros} erro(s) a resolver`, { code: r.log.split("\n").filter((l) => /error|erro|failed|TS\d+/i.test(l)).slice(0, 8).join("\n").slice(0, 1500), path: "erro" });
    const focus = filesInLog(r.log, listFiles(dir));
    // V73: Codex (o mais forte em lógica) entra assim que TRAVA (não derrubou erro) ou repete o mesmo erro.
    const sameError = previousError === r.log;
    const strong = sameError || semProgresso >= 1 || (job.strong ? i >= 2 : i >= 4) ? "codex" : false;
    const approach = sameError || semProgresso >= 1 ? "\n\nAs tentativas anteriores NÃO zeraram os erros. Troque a abordagem e ataque a causa raiz — um erro por vez, do primeiro ao último, sem deixar nenhum para trás." : "";
    // V38: skill de diagnóstico (reproduzir, hipóteses, uma mudança por vez) só na hora de corrigir
    const diag = job.skills_fix ? `\n\nMétodo de diagnóstico (siga):\n${String(job.skills_fix).slice(0, 3200)}` : "";
    let files = await runAsk(job, `${pickContext(dir, focus)}\n\nO projeto não passou (${erros} erro(s)):\n${r.log}${approach}${diag}\n\nAntes de mudar código, decida qual hipótese explica o erro e mude uma coisa por vez. Corrija a causa raiz de TODOS os erros, sem sobrar nenhum. Não esconda erro, não desative teste, não remova funcionalidade e não use any/ignore para mascarar TypeScript. Devolva os arquivos alterados completos.`, { strong });
    let touched = runApply(files, "Correção");
    if (!touched.length) {
      const retry = await runAsk(job, `${pickContext(dir, focus)}\n\nA tentativa anterior não corrigiu nada. Resolva estes erros de forma concreta:\n${r.log}\n\nRetorne pelo menos um arquivo completo alterado no formato exigido. Não mascare nem desative testes.`, { strong: "codex" });
      touched = runApply(retry, "Correção Codex");
    }
    fixes.push({ error: r.log.split("\n").filter((l) => /error|erro|failed|cannot|not found|TS\d+/i.test(l)).slice(0, 6).join("\n").slice(0, 800), files: touched });
    if (!touched.length) semProgresso += 1; // resposta não aplicável também conta como travamento
    previousError = r.log;
    // V73: NÃO desiste mais no meio do progresso. Só para quando trava de verdade: 4 rodadas seguidas SEM
    // derrubar nenhum erro, já usando o modelo mais forte. Enquanto baixar erro, continua até zerar (ou o teto).
    if (semProgresso >= 4 && strong === "codex") return { ok: false, fixes, log: r.log };
  }
  const last = await runCheck();
  return { ok: last.ok, fixes, log: last.log };
}

// ---------- auditoria (scanner do Security Lab) ----------
export function parseAuditOutput(output) {
  const start = output.indexOf('{"findings"');
  const jsonStart = start >= 0 ? start : output.indexOf("{");
  if (jsonStart < 0) throw new Error("O scanner não retornou JSON.");
  const result = JSON.parse(output.slice(jsonStart));
  if (!result || !Array.isArray(result.findings)) throw new Error("O resultado do scanner não contém a lista de achados.");
  return result;
}

async function audit() {
  const local = path.join(HERE, "node_modules", ".bin", "tsx");
  const r = fs.existsSync(local)
    ? await sh(local, [path.join(HERE, "audit.ts"), WORK], { timeout: 300_000 })
    : await sh("npx", ["--yes", "tsx", path.join(HERE, "audit.ts"), WORK], { timeout: 300_000 });
  try {
    if (!r.ok) throw new Error(r.out.slice(-500));
    return parseAuditOutput(r.out);
  } catch (error) {
    console.error("auditoria:", r.out.slice(-500));
    event("info", `A auditoria de segurança não foi concluída: ${String(error?.message || error).slice(0, 200)}`);
    throw new Error("A auditoria de segurança não foi concluída; o projeto não pode ser aprovado.");
  }
}

// ---------- prints ----------
export async function screenshots(job) {
  const shots = [];
  const server = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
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
    killTree(server);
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
/** Corrige a expressão de base que Vite não substitui quando aparece em HTML. */
export function normalizePreviewBase(html, previewBasePath) {
  return html.replaceAll("${import.meta.env.BASE_URL}", previewBasePath);
}

export function previewHasStylesheet(html) {
  return /<style\b[^>]*>[\s\S]*?\S[\s\S]*?<\/style\s*>/i.test(html) ||
    /<link\b(?=[^>]*\brel=["']?stylesheet["']?)[^>]*>/i.test(html);
}

/** Recurso público da prévia → arquivo local compilado. */
export function localPreviewResourceExists(ref, from, dir, previewBasePath) {
  let clean;
  try {
    clean = decodeURIComponent(String(ref || "").split(/[?#]/)[0]);
  } catch {
    return false;
  }
  if (!clean || clean.endsWith("/")) return true;

  const previewBase = `${String(previewBasePath || "").replace(/\/+$/, "")}/`;
  const usesPreviewBase = previewBase.length > 1 && clean.startsWith(previewBase);
  const localPath = usesPreviewBase ? clean.slice(previewBase.length) : clean.replace(/^\/+/, "");
  const root = path.resolve(dir);
  const base = clean.startsWith("/") ? root : path.dirname(path.join(root, from));
  const candidate = path.resolve(base, localPath);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) return false;
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

/** publica a prévia e reenvia todos os arquivos; cache em memória nunca prova persistência no Storage */
async function publishPreview(job, label) {
  if (!job.preview_base) return { ok: false, error: "URL base da prévia ausente." };
  try {
    if (!installed) {
      const inst = await sh("npm", ["install", "--no-audit", "--no-fund"], { timeout: 600_000 });
      installed = inst.ok;
      // V67: devolve o ERRO real (antes era só `false` → virava "Falha sem detalhe" e o auto-conserto não tinha o que corrigir)
      if (!inst.ok) return { ok: false, error: `npm install falhou:\n${buildErr(inst.out)}` };
    }
    const b = fs.existsSync(path.join(WORK, "static-build.mjs"))
      ? await sh("node", ["static-build.mjs", "--base", job.preview_base, "--outDir", "dist-preview"])
      : await sh("npx", ["vite", "build", "--base", job.preview_base, "--outDir", "dist-preview", "--emptyOutDir"]);
    // V67/V70: devolve o erro de build de verdade (sem a pilha do node_modules) em vez de só `false`
    if (!b.ok) return { ok: false, error: `build falhou:\n${buildErr(b.out)}` };
    const dir = path.join(WORK, "dist-preview");
    previewHtml(dir);
    // V35: arquivo oculto vazio (.gitkeep) não vai para a prévia (a conferência recusava "arquivo vazio" e a prévia não subia)
    const files = listFiles(dir).filter((f) => !path.basename(f).startsWith(".") && fs.statSync(path.join(dir, f)).size > 0);
    if (!files.includes("index.html")) throw new Error("Vite não gerou dist-preview/index.html");
    if (!files.length || files.length > 400) throw new Error(`Quantidade inválida de arquivos da prévia: ${files.length}`);

    // Confere TODOS os recursos locais declarados no HTML e no CSS antes de publicar.
    // Não basta verificar JS/CSS: imagens inexistentes produzem uma página parcialmente quebrada.
    const indexPath = path.join(dir, "index.html");
    const previewBasePath = new URL(job.preview_base, `${NEXUS}/`).pathname;
    const previewBase = `${previewBasePath.replace(/\/+$/, "")}/`;
    const indexHtml = normalizePreviewBase(fs.readFileSync(indexPath, "utf8"), previewBase);
    if (indexHtml !== fs.readFileSync(indexPath, "utf8")) fs.writeFileSync(indexPath, indexHtml);
    if (!previewHasStylesheet(indexHtml)) {
      throw new Error("A prévia foi gerada sem CSS. Importe a folha de estilos global em src/main.tsx e publique novamente.");
    }
    // Reúne recursos locais do HTML e dos CSS, preservando a pasta de origem
    // para resolver corretamente URLs relativas (ex.: ../images/foto.webp).
    const resourceRefs = [];
    const addRef = (ref, from = "index.html") => resourceRefs.push({ ref: String(ref || "").trim(), from });
    for (const m of indexHtml.matchAll(/(?:src|href|poster)=["']([^"'#]+)["']/gi)) addRef(m[1]);
    for (const m of indexHtml.matchAll(/srcset=["']([^"']+)["']/gi)) {
      for (const candidate of m[1].split(",")) addRef(candidate.trim().split(/\s+/)[0]);
    }
    for (const cssFile of files.filter((f) => /\.css$/i.test(f))) {
      const css = fs.readFileSync(path.join(dir, cssFile), "utf8");
      for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) addRef(m[1], cssFile);
    }
    const missing = [];
    for (const { ref, from } of resourceRefs) {
      if (!ref || /^(?:data:|blob:|https?:|\/\/|mailto:|tel:|#|javascript:)/i.test(ref)) continue;
      // V39: "url(%23n)" dentro de SVG embutido é referência interna (#n), não arquivo
      let decoded = ref;
      try { decoded = decodeURIComponent(ref); } catch { /* fica como está */ }
      if (decoded.startsWith("#")) continue;
      // V63.1: site copiado traz JS minificado embutido; o regex pesca fragmentos de código
      // (ex.: `+i+`, `+tn(e)+`, `+tn(n.imageSrcSet)+`) como se fossem caminho. Caminho real não tem
      // +, (, ), $, crase, <, >, barra invertida, chaves nem espaço — ignora esses falsos positivos.
      if (/[+()$<>\\{}\s\u0060]/.test(decoded)) continue;
      if (!localPreviewResourceExists(ref, from, dir, previewBase)) {
        missing.push(ref);
      }
    }
    if (missing.length) {
      throw new Error(`Recursos locais ausentes no site (${missing.length}): ${missing.slice(0, 20).join(", ")}`);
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
    return { ok: true };
  } catch (e) {
    const error = String(e?.message || e).slice(0, 4000);
    console.error("prévia:", error);
    return { ok: false, error };
  }
}

/** Diagnóstico da prévia. Não reescreve os bundles do Vite: módulos e chunks devem ser servidos como arquivos. */
export const PREVIEW_GUARD = `<script>(function(){
"use strict";
var errors=[],limit=12;
function memoryStorage(){var data=Object.create(null);return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(data,k)?data[k]:null},setItem:function(k,v){data[String(k)]=String(v)},removeItem:function(k){delete data[String(k)]},clear:function(){data=Object.create(null)},key:function(i){return Object.keys(data)[i]||null},get length(){return Object.keys(data).length}}}
["localStorage","sessionStorage"].forEach(function(n){try{var s=window[n];s.setItem("__nexus_probe__","1");s.removeItem("__nexus_probe__")}catch(e){try{Object.defineProperty(window,n,{value:memoryStorage(),configurable:true})}catch(_){}}});
function show(){var b=document.getElementById("nexus-preview-error");if(!b){b=document.createElement("section");b.id="nexus-preview-error";b.setAttribute("role","alert");b.style.cssText="position:relative;display:block;box-sizing:border-box;margin:12px auto 8px;max-width:min(1200px,calc(100% - 16px));z-index:1;background:#2b0b0b;color:#fff;font:12px/1.45 monospace;padding:12px;border-radius:9px;border:2px solid #ff5555;max-height:45vh;overflow:auto;white-space:pre-wrap;box-shadow:0 4px 24px #0008";(document.body||document.documentElement).appendChild(b)}b.textContent="A prévia encontrou um erro. Envie esta mensagem à Nexus:\\n\\n"+errors.join("\\n")}
function add(s){s=String(s||"Erro desconhecido").slice(0,500);if(errors.length<limit&&errors.indexOf(s)<0){errors.push(s);show()}}
window.addEventListener("error",function(e){var target=e.target;if(target&&target!==window){add("Falha ao carregar recurso: "+(target.src||target.href||target.tagName));return}add((e.message||"Erro JavaScript")+(e.filename?"\\n"+e.filename+":"+e.lineno+":"+e.colno:""))},true);
window.addEventListener("unhandledrejection",function(e){var r=e.reason;add("Promise rejeitada: "+(r&&r.stack||r&&r.message||r))});
window.addEventListener("securitypolicyviolation",function(e){add("Bloqueio de segurança: "+e.violatedDirective+" ("+e.blockedURI+")")});
window.addEventListener("load",function(){setTimeout(function(){var root=document.getElementById("root");var vazio=root&&!(root.innerText||"").replace(/\\s+/g,"")&&!root.querySelector("img,svg,canvas,input,button,a");if(vazio)add("A página carregou, mas nada apareceu na tela. Pode ser a rota que não bate com o endereço servido (basename), o app.json incompleto, ou um erro de JavaScript ao iniciar.")},5000)});
})();</script>`;

/** Prévia em página única (como na V28), sem o erro "Unexpected token '<'".
 * O CSS entra num <style>. O JS NÃO entra como texto dentro do HTML: entra em base64 e roda via Blob,
 * assim nenhum trecho do código (ex.: "<!--", "<script", "</script") é lido pelo navegador como HTML.
 * Se o site tiver mais de um arquivo JS (partes carregadas sob demanda), mantém os arquivos separados.
 */
export function previewHtml(dir) {
  const file = path.join(dir, "index.html");
  let html = fs.readFileSync(file, "utf8");
  // V58.1: HTML minificado pode omitir <html>/<head> (é válido em HTML5); a prévia completa em vez de recusar
  if (!/<!doctype\s+html|<html[\s>]|<head[\s>]/i.test(html)) throw new Error("index.html inválido");
  if (!/<head[\s>]/i.test(html)) {
    html = /<html\b[^>]*>/i.test(html) ? html.replace(/<html\b[^>]*>/i, (m) => `${m}<head></head>`) : html.replace(/^(\s*<!doctype[^>]*>)?/i, (m) => `${m}<html><head></head>`);
  }
  if (html.includes("nexus-preview-error")) return { html, bytes: Buffer.byteLength(html) };
  const local = (href) => {
    const rel = decodeURIComponent(href.replace(/^https?:\/\/[^/]+/, "")).split(/[?#]/)[0];
    const parts = rel.split("/").filter(Boolean);
    const i = parts.indexOf("assets");
    const f = i >= 0 ? path.join(dir, ...parts.slice(i)) : null;
    return f && fs.existsSync(f) ? f : null;
  };
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (m) => {
    const href = /href=["']([^"']+)["']/i.exec(m)?.[1];
    const f = href && local(href);
    return f ? `<style>${fs.readFileSync(f, "utf8").replace(/<\/style/gi, "<\\/style")}</style>` : m;
  });
  const assetsDir = path.join(dir, "assets");
  const jsCount = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).filter((n) => /\.m?js$/i.test(n)).length : 0;
  const mods = [];
  html = html.replace(/<script\b[^>]*type=["']module["'][^>]*><\/script>/gi, (m) => {
    const src = /src=["']([^"']+)["']/i.exec(m)?.[1];
    const f = src && jsCount === 1 && local(src);
    if (!f) {
      mods.push(m);
      return "";
    }
    const b64 = fs.readFileSync(f).toString("base64");
    mods.push(
      `<script type="module">const b=atob("${b64}"),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);await import(URL.createObjectURL(new Blob([u],{type:"text/javascript"})));</script>`,
    );
    return "";
  });
  // o módulo roda depois do <div id="root">
  html = html.replace(/<\/body>/i, `${mods.join("\n")}</body>`);
  html = html.replace(/<head([^>]*)>/i, '<head$1><meta http-equiv="Cache-Control" content="no-store, no-cache, must-revalidate">' + PREVIEW_GUARD);
  fs.writeFileSync(file, html);
  return { html, bytes: Buffer.byteLength(html) };
}

// ---------- V35: qualidade ----------
/** Encerra o npx E o vite que ele abriu (senão o próximo teste enxerga o site antigo). */
function killTree(child) {
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill();
  }
}
/** Garante os ícones oficiais no projeto (ajustes partem de ZIPs antigos sem eles). */
function ensureBrandIcons(job) {
  const dest = path.join(WORK, "src", "components", "BrandIcons.tsx");
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(HERE, "templates", job.type === "sistema" ? "sistema" : "landing", "src", "components", "BrandIcons.tsx"), dest);
  }
  const site = path.join(WORK, "src", "lib", "site.ts");
  if (fs.existsSync(site) && !fs.readFileSync(site, "utf8").includes("phoneDisplay")) {
    const tpl = fs.readFileSync(path.join(HERE, "templates", "landing", "src", "lib", "site.ts"), "utf8");
    const helpers = tpl.slice(tpl.indexOf("/** Telefone para MOSTRAR"));
    if (/export const SITE\b/.test(fs.readFileSync(site, "utf8"))) fs.appendFileSync(site, `\n${helpers}`);
  }
}

/** Conferência por código: o que o dono já reclamou não pode voltar. */
export function qualityIssues(dir, type) {
  const all = listFiles(dir)
    .filter((f) => /^src\/.*\.(tsx|jsx|ts|js)$/.test(f) && !/BrandIcons|\.test\.|vite-env/.test(f))
    .map((f) => ({ f, t: fs.readFileSync(path.join(dir, f), "utf8") }));
  const ui = all.filter((x) => /\.(tsx|jsx)$/.test(x.f));
  const code = ui.map((x) => x.t).join("\n");
  const out = [];
  if (/whatsappLink\(|wa\.me\//.test(code) && !/<WhatsAppIcon\b/.test(code))
    out.push("Os botões de WhatsApp estão sem o ícone oficial: coloque <WhatsAppIcon /> (src/components/BrandIcons.tsx) em todos.");
  for (const x of ui)
    if (/whats/i.test(x.t) && /\b(Phone|PhoneCall|PhoneIcon|PhoneOutgoing)\b/.test(x.t))
      out.push(`${x.f}: ícone de telefone no WhatsApp. Troque por <WhatsAppIcon />.`);
  if (/instagram/i.test(code) && !/<InstagramIcon\b/.test(code))
    out.push("Instagram aparece sem o ícone oficial (só texto/@). Use <InstagramIcon /> com link para o perfil (instagramLink()).");
  for (const x of ui) {
    if (/\{\s*SITE\.(whatsapp|phone|telefone|tel)\s*\}/.test(x.t)) out.push(`${x.f}: telefone mostrado cru. Use {phoneDisplay()}.`);
    for (const m of x.t.matchAll(/>([^<>{}]*)</g)) if (/(?<![\d(])\d{10,13}(?!\d)/.test(m[1])) out.push(`${x.f}: número colado na tela ("${m[1].trim().slice(0, 40)}"). Formate com phoneDisplay().`);
  }
  if (type !== "sistema") {
    const navs = [...code.matchAll(/<nav\b[\s\S]*?<\/nav>/g)].map((m) => m[0]);
    if (!navs.some((n) => (n.match(/href=/g) ?? []).length >= 3 || /\.map\(/.test(n)))
      out.push("Falta o MENU no cabeçalho: <nav> com links para as seções (mínimo 3) e botão de contato.");
    if (!/aria-expanded/.test(code)) out.push("Falta o menu do celular: botão (aria-expanded) que abre a lista de seções.");
    const css = all.map((x) => x.t).join("\n") + listFiles(dir).filter((f) => /^src\/.*\.css$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
    const definedVars = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    // V45: variável definida no style do componente ({"--box": cor}) também conta; var(--x, reserva) tem reserva
    for (const m of css.matchAll(/["'](--[\w-]+)["']/g)) definedVars.add(m[1]);
    const usedVars = new Set([...css.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1]));
    const missingVars = [...usedVars].filter((name) => !definedVars.has(name));
    if (missingVars.length) out.push(`CSS incompleto: variáveis não definidas ${missingVars.join(", ")}.`);
    const scenes = (code.match(/scrollTrigger\s*:|ScrollTrigger\.create\(/g) ?? []).length;
    if (!/ScrollTrigger/.test(code) || scenes < 2)
      out.push(`Pouco cinematográfico: ${scenes} cena(s) de rolagem. Crie pelo menos 2 cenas com gsap + ScrollTrigger (uma com pin + scrub) ligadas ao negócio, além da entrada animada do topo.`);
    if (!/:hover/.test(css)) out.push("Faltam microinterações: estados de hover/foco nos botões, cards e links.");
  } else {
    const layout = all.find((x) => /Layout\.tsx$/.test(x.f))?.t ?? "";
    if (!/painel|dashboard/i.test(layout)) out.push("O menu lateral precisa começar pelo Painel (dashboard) com indicadores.");
  }
  return [...new Set(out)].slice(0, 15);
}

/** Página em branco? (quadro inteiro de uma cor só) — roda dentro do navegador. */
const BLANK_JS = `async (b64) => {
  const img = new Image();
  img.src = "data:image/jpeg;base64," + b64;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = 120; c.height = Math.max(1, Math.round(120 * img.height / img.width));
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let min = 765, max = 0;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; if (v < min) min = v; if (v > max) max = v; }
  return max - min < 30;
}`;

/** Conta elementos que mudam de estilo/classe (animação) e em que parte da página. Roda antes do site carregar. */
const MOTION_SPY = () => {
  const ids = new WeakMap();
  let n = 0;
  window.__motion = { early: new Set(), byBucket: {}, all: new Set() };
  const t0 = performance.now();
  new MutationObserver((list) => {
    for (const m of list) {
      const el = m.target;
      if (!(el instanceof Element) || el.closest("#nexus-preview-error")) continue;
      if (!ids.has(el)) ids.set(el, ++n);
      const id = ids.get(el);
      window.__motion.all.add(id);
      if (performance.now() - t0 < 2500 && window.scrollY < 50) window.__motion.early.add(id);
      const b = Math.floor((window.scrollY + innerHeight / 2) / innerHeight);
      (window.__motion.byBucket[b] ??= new Set()).add(id);
    }
  }).observe(document, { attributes: true, attributeFilter: ["style", "class"], subtree: true });
};

/** Conferência visual: abre o site como um visitante e confere responsividade, menu do celular, movimento e tela vazia. */
export async function visualIssues(job) {
  const out = [];
  const port = 4300 + Math.floor(Math.random() * 600);
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
  const landing = job.type !== "sistema";
  try {
    for (let i = 0; i < 30; i++) {
      if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const url = `http://127.0.0.1:${port}${landing ? "/" : "/login"}`;
    const open = async (vp, spy = false) => {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 800, isMobile: vp.width < 800 });
      if (spy) await ctx.addInitScript(MOTION_SPY);
      const page = await ctx.newPage();
      const errors = [];
      const failedResources = new Set();
      page.on("pageerror", (e) => errors.push(e.message));
      // V39: fonte do Google fora do ar não quebra a página (cai na fonte reserva); só recurso do próprio site conta
      const optional = (u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u);
      page.on("requestfailed", (r) => { if (!optional(r.url())) failedResources.add(`${r.url()} — ${r.failure()?.errorText ?? "falha de rede"}`); });
      page.on("response", (r) => { if (r.status() >= 400 && !optional(r.url())) failedResources.add(`${r.status()} ${r.url()}`); });
      await page.goto(url, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(1200);
      const broken = await page.evaluate(() => [...document.images].filter((img) => img.complete && img.naturalWidth === 0 && (img.getAttribute("src") || "").trim() && (img.currentSrc || img.src)).map((img) => img.currentSrc || img.src)).catch(() => []);
      for (const src of broken) failedResources.add(`Imagem não carregou: ${src}`);
      return { ctx, page, errors, failedResources };
    };

    // 0) tela vazia / quebrada ao iniciar: o app montou mas nada visível apareceu (rota que não bate com o
    // endereço servido, app.json incompleto, erro de JavaScript no boot). Nunca pode ser entregue assim.
    {
      const { ctx, page, errors } = await open({ width: 1280, height: 800 });
      await page.waitForTimeout(800);
      const vazio = await page
        .evaluate(() => {
          const r = document.getElementById("root");
          const visivel = (document.body.innerText || "").trim().length > 0 || !!document.querySelector("#root img, #root svg, #root canvas, #root input, #root button, #root a");
          return !visivel && (!r || r.children.length <= 1);
        })
        .catch(() => true);
      if (vazio) out.push("A página abriu em branco (nada visível na tela). Verifique se a rota bate com o endereço servido (basename no BrowserRouter), se o app.json está completo e se não há erro de JavaScript ao iniciar.");
      for (const e of errors.slice(0, 2)) out.push(`Erro de JavaScript ao iniciar: ${e.slice(0, 220)}`);
      await ctx.close();
    }

    // 1) responsividade: nada pode estourar para o lado
    for (const w of [360, 390, 768, 1440]) {
      const { ctx, page, errors, failedResources } = await open({ width: w, height: w < 800 ? 800 : 900 });
      const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
      let worst = null;
      const cut = new Set();
      for (let y = 0; y < Math.min(h, 30000); y += 500) {
        await page.evaluate((v) => window.scrollTo(0, v), y).catch(() => {});
        await page.waitForTimeout(60);
        const o = await page
          .evaluate(() => {
            const vw = document.documentElement.clientWidth;
            const sw = document.documentElement.scrollWidth;
            const bad = [...document.querySelectorAll("body *")]
              .filter((e) => {
                const r = e.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && r.right > vw + 2 && getComputedStyle(e).position !== "fixed" && !e.closest("[aria-hidden='true']");
              })
              .slice(0, 4)
              .map((e) => `<${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className ? ` class="${e.className.split(" ")[0]}"` : ""}> "${(e.textContent || "").trim().slice(0, 25)}"`);
            return { vw, sw, bad };
          })
          .catch(() => null);
        if (o && o.sw > o.vw + 2 && (!worst || o.sw > worst.sw)) worst = o;
        // V59.3: texto cortado / cabeçalho quebrado (só o que continua depois da animação de entrada)
        const a = await page.evaluate(layoutProbe).catch(() => []);
        if (a.length) {
          await page.waitForTimeout(500);
          const again = new Set(await page.evaluate(layoutProbe).catch(() => []));
          for (const x of a) if (again.has(x)) cut.add(x);
        }
      }
      for (const x of [...cut].slice(0, 4)) out.push(x);
      if (worst) out.push(`Em ${w}px de largura a página estoura para o lado (${worst.sw}px de ${worst.vw}px): ${worst.bad.join(", ")}. Ajuste o layout (quebra de linha, grid, rolagem horizontal intencional com snap), sem esconder com overflow.`);
      for (const e of errors.slice(0, 2)) out.push(`Erro no navegador (${w}px): ${e.slice(0, 200)}`);
      for (const e of [...failedResources].slice(0, 12)) out.push(`Recurso quebrado (${w}px): ${e.slice(0, 260)}`);
      if (landing && w === 1440) {
        const links = await page.evaluate(() => [...document.querySelectorAll("header a, header button")].filter((e) => e.getBoundingClientRect().width > 0).length).catch(() => 0);
        if (links < 4) out.push("No computador o cabeçalho mostra só o nome: o menu com as seções tem que aparecer.");
      }
      await ctx.close();
    }

    // 2) menu do celular: abre em tela cheia e fecha
    if (landing) {
      const { ctx, page } = await open({ width: 390, height: 844 });
      const btn = page.locator("header [aria-expanded], [aria-expanded][aria-controls]").first();
      if (await btn.count().catch(() => 0)) {
        await btn.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(800);
        const m = await page
          .evaluate(() => {
            const vw = innerWidth, vh = innerHeight;
            const links = [...document.querySelectorAll("a, button")].filter((e) => {
              const r = e.getBoundingClientRect();
              const st = getComputedStyle(e);
              return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw && st.visibility !== "hidden" && Number(st.opacity) > 0.2 && !e.closest("header > a:first-child");
            });
            // o painel do menu é o bloco fixo/absoluto que contém MAIS links visíveis (não o cabeçalho com o botão)
            const count = new Map();
            for (const l of links) {
              let el = l.parentElement;
              while (el && el !== document.body) {
                const st = getComputedStyle(el);
                if (st.position === "fixed" || st.position === "absolute") { count.set(el, (count.get(el) ?? 0) + 1); break; }
                el = el.parentElement;
              }
            }
            let panel = null;
            for (const [el, n] of count) if (!panel || n > (count.get(panel) ?? 0)) panel = el;
            const r = panel ? panel.getBoundingClientRect() : null;
            const expanded = document.querySelector("[aria-expanded]")?.getAttribute("aria-expanded");
            return { count: links.length, w: r ? r.width / vw : 0, h: r ? r.height / vh : 0, expanded };
          })
          .catch(() => null);
        if (!m || m.expanded !== "true" || m.count < 3) out.push("No celular o botão de menu não abre a lista de seções (aria-expanded e links visíveis).");
        else if (m.w < 0.9 || m.h < 0.6)
          out.push(`No celular o menu abre pela metade (${Math.round(m.w * 100)}% da largura, ${Math.round(m.h * 100)}% da altura): faça abrir em tela cheia, fundo opaco, links grandes e botão de fechar visível.`);
        // fecha como uma pessoa faria: botão "fechar" visível, o próprio botão de menu, ou Esc
        const isOpen = () => page.evaluate(() => document.querySelector("[aria-expanded]")?.getAttribute("aria-expanded") === "true").catch(() => false);
        const tries = [
          () => page.getByRole("button", { name: /fechar|close|×|✕|menu/i }).last().click({ timeout: 2000 }),
          () => btn.click({ timeout: 2000 }),
          () => page.keyboard.press("Escape"),
        ];
        for (const t of tries) {
          if (!(await isOpen())) break;
          await t().catch(() => {});
          await page.waitForTimeout(600);
        }
        if (m && m.expanded === "true" && (await isOpen())) out.push("No celular o menu abre mas não fecha (precisa de botão de fechar visível, Esc e fechar ao tocar num link).");
      }
      await ctx.close();
    }

    // 3) movimento e tela vazia, rolando como um visitante (celular e computador)
    for (const [name, vp] of [["celular", { width: 390, height: 844 }], ["computador", { width: 1440, height: 900 }]]) {
      const { ctx, page, failedResources, errors } = await open(vp, true);
      await page.waitForTimeout(1800);
      const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
      const blanks = [];
      for (let y = 0; y < Math.min(h, 40000); y += Math.round(vp.height / 2)) {
        await page.evaluate((v) => window.scrollTo(0, v), y).catch(() => {});
        await page.waitForTimeout(220);
        const shot = await page.screenshot({ type: "jpeg", quality: 40 }).catch(() => null);
        if (shot && (await page.evaluate(`(${BLANK_JS})(${JSON.stringify(shot.toString("base64"))})`).catch(() => false))) blanks.push(Math.round((y / Math.max(h, 1)) * 100));
      }
      if (blanks.length)
        out.push(`No ${name}, ao rolar, a tela fica vazia em ${blanks.length} ponto(s) (perto de ${blanks.slice(0, 4).join("%, ")}% da página): conteúdo escondido esperando animação ou seção sem nada.`);
      for (const e of [...failedResources].slice(0, 12)) out.push(`Recurso quebrado (${name}): ${e.slice(0, 260)}`);
      for (const e of errors.slice(0, 4)) out.push(`Erro JavaScript (${name}): ${e.slice(0, 260)}`);
      if (landing) {
        const mv = await page
          .evaluate(() => ({
            early: window.__motion?.early.size ?? 0,
            all: window.__motion?.all.size ?? 0,
            scenes: Object.values(window.__motion?.byBucket ?? {}).filter((s) => s.size >= 2).length,
            css: document.getAnimations().length,
          }))
          .catch(() => ({ early: 0, all: 0, scenes: 0, css: 0 }));
        if (mv.early < 2 && mv.css === 0) out.push(`No ${name} a primeira tela não tem entrada animada (título, imagem e botões surgindo em sequência).`);
        if (mv.all < 8 || mv.scenes < 3)
          out.push(`No ${name} quase nada se mexe ao rolar (${mv.all} elementos animados, ${mv.scenes} trecho(s) com movimento). Crie cenas de rolagem (gsap + ScrollTrigger com pin/scrub, camadas, revelações, parallax) ao longo da página toda, não só no topo.`);
      }
      await ctx.close();
    }
    await browser.close();
  } catch (e) {
    console.error("conferência visual:", e.message);
    out.push(`A conferência visual não conseguiu ser executada: ${String(e?.message ?? e).slice(0, 300)}`);
  } finally {
    killTree(server);
  }
  return [...new Set(out)];
}

/** Direção de arte antes de escrever código (conceito, cena de rolagem, tipografia, paleta, ritmo). */
async function artDirection(job, plan) {
  setAgent("Diretor de arte");
  const file = path.join(WORK, "DIRECAO-DE-ARTE.md");
  const previous = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  await stage("direção de arte");
  event("step", job.changes ? "Revendo a direção de arte com o seu pedido" : "Direção de arte (antes de escrever código)");
  const text = await askText(
    job,
    [
      "Você é o diretor de arte de um estúdio premiado de sites cinematográficos. Escreva a DIREÇÃO DE ARTE que o desenvolvedor vai seguir à risca.",
      "Responda em markdown, até 3500 caracteres, com: 1) conceito visual em uma frase; 2) a cena de rolagem assinatura (o que o visitante vê no começo, o que muda ao rolar, estado final, ligada ao negócio); 3) tipografia (2 fontes do Google Fonts) e escala; 4) paleta com códigos; 5) ordem das seções com o ritmo de cada uma (tela cheia, grade, faixa…) e como o menu leva a cada uma; 6) microinterações; 7) como fica no celular.",
      "Padrão obrigatório:",
      ...QUALITY[job.type === "sistema" ? "sistema" : "landing"],
      ...(job.studies?.length ? ["", "Aprenda com estes estudos de técnica (a forma de fazer, sem copiar):", ...job.studies.map((st) => `## ${st.name}\n${st.study.slice(0, 3000)}${st.techniques ? `\nComo a referência anima (código):\n${st.techniques.slice(0, 3500)}` : ""}`)] : []),
      ...(job.visual ? ["", `Estilo das fotos de referência: ${job.visual}`] : []),
      ...(job.skills ? ["", job.skills.slice(0, 6000)] : []),
    ].join("\n"),
    `Pedido do cliente:\n${job.brief}\n\nPlano:\n${plan}${job.changes ? `\n\nO cliente reprovou a versão anterior e pediu:\n${job.changes}` : ""}${previous ? `\n\nDireção anterior (melhore, não repita os erros):\n${previous.slice(0, 3000)}` : ""}${job.generated?.length ? `\n\nMídias já criadas: ${job.generated.join(", ")}` : ""}`,
  );
  if (text.length > 200) {
    fs.writeFileSync(file, `${text.replace(/^```\w*\n?|```$/g, "").trim()}\n`);
    event("file", "Direção de arte", { files: ["DIRECAO-DE-ARTE.md"], path: "DIRECAO-DE-ARTE.md", code: text.slice(0, 2500) });
  }
  job.direction = fs.existsSync(file) ? fs.readFileSync(file, "utf8").slice(0, 4000) : null;
}

/** Confere (código + navegador) e corrige até ficar no padrão. */
export async function qualityGate(job, res, fixes, options = {}) {
  let remaining = [];
  const dir = options.dir ?? WORK;
  const runStage = options.stage ?? stage;
  const runEvent = options.event ?? event;
  const runAsk = options.ask ?? ask;
  const runApply = options.apply ?? ((files, name) => applyLive(files, name));
  const runInspect = options.inspect ?? (async () => [...qualityIssues(dir, job.type), ...(await visualIssues(job))]);
  // Uma rodada inclui uma auditoria, tentativa principal e fallback.
  // Limite curto evita deixar o job girando quando os modelos repetem a resposta.
  const maxRounds = options.maxRounds ?? 3;
  for (let round = 1; round <= maxRounds && res.ok; round++) {
    await runStage(`conferência de qualidade (${round}/${maxRounds})`);
    const issues = await runInspect();
    if (!issues.length) {
      runEvent("test", "Conferência de qualidade: tudo no padrão");
      return res;
    }
    remaining = issues;
    runEvent("fix", `Conferência de qualidade: ${issues.length} problema(s), corrigindo (rodada ${round})`, { code: issues.map((x) => `- ${x}`).join("\n").slice(0, 5000), path: "qualidade" });
    const prompt = `${pickContext(dir)}\n\nA auditoria encontrou problemas reais no projeto. Corrija cada item abaixo no código, não apenas explique. Preserve as funcionalidades existentes. Não esconda erros com CSS, não desative verificações, não remova recursos e não declare concluído enquanto houver falhas. Devolva os arquivos completos alterados.\n\n${issues.map((x) => `- ${x}`).join("\n")}`;
    const primary = round % 2 ? "claude" : "codex";
    let files = await runAsk(job, prompt, { strong: primary });
    let touched = runApply(files, `Qualidade (${primary})`);
    if (!touched.length) {
      const fallback = primary === "claude" ? "codex" : "claude";
      files = await runAsk(job, `${prompt}\n\nA resposta anterior não trouxe arquivos corrigidos. Faça a correção agora e retorne arquivos completos no formato obrigatório.`, { strong: fallback });
      touched = runApply(files, `Qualidade (${fallback})`);
    }
    if (!touched.length) {
      const details = issues.map((x) => `- ${x}`).join("\n").slice(0, 5000);
      runEvent("fix", "A correção não trouxe arquivos aplicáveis. Vou reavaliar os erros e tentar outra estratégia.", { code: details, path: "qualidade" });
      continue;
    }
    const again = await fixLoop(job, "pós-qualidade", options);
    fixes.push(...again.fixes);
    res = again;
  }
  if (res.ok) {
    remaining = await runInspect();
    if (remaining.length) {
      runEvent("fix", `Reprovado: ${remaining.length} problema(s) continuam após ${maxRounds} rodadas de correção`, { code: remaining.map((x) => `- ${x}`).join("\n").slice(0, 5000), path: "qualidade" });
      return { ok: false, qualityRejected: true, fixes, log: `Conferência de qualidade reprovada:\n${remaining.join("\n")}` };
    }
  }
  return res;
}

/** No AJUSTE: precisa (re)gerar/buscar imagem? Sim se o dono falou de imagem/foto, ou se o site está sem nenhuma. */
function imagesNeeded(job) {
  // V90: além de "imagem/foto", reconhece reclamação de qualidade visual (deformada, esticada, borrada…)
  // e pedido de troca, pra "troca essa imagem" / "tá deformada, faz outra" SEMPRE regerar a imagem.
  if (/imag|foto|bombom|gener|banner|visual|deform|estica|borrad|distorc|pixelad|esquisit|horrend|outra foto|outra imag/i.test(String(job.changes || ""))) return true;
  try {
    const dir = path.join(WORK, "public", "assets");
    return !(fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /\.(png|jpe?g|webp|gif|avif)$/i.test(f)));
  } catch {
    return false;
  }
}

async function generateImages(job) {
  const list = (job.images?.length ? job.images : job.plan?.images ?? []).slice(0, 6);
  const out = [];
  for (const im of list) {
    const label = im.kind === "video" ? "vídeo" : im.kind === "audio" ? "narração" : "imagem";
    await stage(`gerando ${label}: ${im.name}`);
    let done = false;
    try {
      const r = await api("POST", { op: "image", name: im.name, prompt: im.prompt, kind: im.kind ?? "image" });
      if (r?.base64) {
        const dest = path.join(WORK, "public", "assets", r.file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, Buffer.from(r.base64, "base64"));
        out.push(r.file);
        event("image", `${label[0].toUpperCase()}${label.slice(1)} criada pela Nexus: ${r.file}`, { files: [`public/assets/${r.file}`] });
        done = true;
      }
    } catch (e) {
      event("info", `Não consegui gerar ${im.name} (${String(e.message).slice(0, 80)})`);
    }
    // RESERVA: gerador de imagem fora do ar (ou sem resultado) → busca uma foto livre (CC0) na internet pelo tema,
    // em vez de entregar o site sem imagem. Vídeo/áudio não têm essa reserva.
    if (!done && (im.kind ?? "image") === "image") {
      const file = await fetchFreeImage(job, im).catch(() => null);
      if (file) { out.push(file); done = true; }
    }
    if (!done && (im.kind ?? "image") === "image") event("info", `Não gerei nem achei foto livre para ${im.name}; sigo sem ela.`);
  }
  return out;
}

/** Reserva quando o gerador de imagem cai: pega uma foto livre (CC0/domínio público/BY) na internet, pelo tema do pedido. */
async function fetchFreeImage(job, im) {
  const clean = (s) => String(s || "").replace(/[^a-zA-Zà-úÀ-Ú0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const subject = clean(im.prompt).slice(0, 6).join(" "); // prompt é em inglês: ótimo para buscar
  const niche = clean(job.plan?.name || job.plan?.summary || job.brief).slice(0, 4).join(" ");
  for (const terms of [subject, `${niche} ${subject}`.trim(), niche].filter(Boolean)) {
    const q = encodeURIComponent(terms);
    try {
      const res = await (await fetch(`https://api.openverse.org/v1/images/?q=${q}&license=cc0,pdm,by&page_size=12&mature=false`, { headers: { "User-Agent": "Nexus IA (site builder)" } })).json();
      const hit = (res?.results ?? []).find((x) => (x.width ?? 0) >= 800 && /^https?:/.test(x.url ?? ""));
      if (!hit) continue;
      const got = await fetch(hit.url, { headers: { "User-Agent": "Nexus IA (site builder)" } });
      if (!got.ok) continue;
      const ext = (hit.url.match(/\.(jpe?g|png|webp)(?:\?|$)/i)?.[1] || "jpg").toLowerCase();
      const file = `${String(im.name).toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40)}.${ext}`;
      const dest = path.join(WORK, "public", "assets", file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(await got.arrayBuffer()));
      event("image", `${im.name}: gerador de imagem fora do ar → usei uma foto livre da internet (${String(hit.license).toUpperCase()}): "${String(hit.title || "foto").slice(0, 60)}"`, { files: [`public/assets/${file}`] });
      return file;
    } catch {
      /* tenta o próximo conjunto de termos */
    }
  }
  return null;
}

// ---------- V39: motor de sites ----------
function engineMedia() {
  const dir = path.join(WORK, "public", "assets");
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /\.(png|jpe?g|webp|avif|gif|mp4|webm|svg)$/i.test(n)).map((n) => `assets/${n}`) : [];
}
function engineDeps(job) {
  return {
    askText: (system, user) => askText(job, system, user, "claude"),
    event,
    log: (m) => console.log(m),
  };
}
function engineContext(job, plan) {
  const facts = [job.brief, plan, job.changes].filter(Boolean).join("\n");
  const studies = (job.studies ?? [])
    .map((st) => `## ${st.name}\n${String(st.study).slice(0, 1600)}`)
    .join("\n\n");
  const notes = photoNotesText(job);
  const recent = (job.recent_layouts ?? []).filter((l) => Array.isArray(l?.types) && l.types.length);
  const variety = recent.length
    ? [
        "",
        "SITES QUE A NEXUS JÁ FEZ (este tem que ter OUTRA CARA — não repita a mesma sequência de seções, o mesmo tipo de topo, as mesmas fontes nem a mesma paleta):",
        ...recent.slice(0, 6).map((l) => `- ${l.name}: ${l.types.join(" → ")} | fontes ${(l.fonts ?? []).join(" + ")} | ${l.palette ?? ""}`),
        "Escolha outra abertura (se os outros abriram com hero-layers, use hero-split ou uma cena sob medida), outra ordem e outros tipos de seção do catálogo, e um par de fontes diferente que combine com ESTE negócio.",
      ].join("\n")
    : "";
  const ctxBrief = (b) => (variety ? `${b}${variety}` : b);
  return {
    brief: ctxBrief(notes ? `${job.brief}\n\n${notes}\nUse em cada seção a foto cujo conteúdo combina com o texto dela.` : job.brief),
    plan,
    direction: job.direction,
    studies,
    library: job.library,
    media: engineMedia(),
    facts,
    components: landingComponents(job),
    mustUse: job.mustUse,
    logo: job.logo ?? null,
    // V55: redator da equipe + o que o roteiro decidiu
    opening: job.opening ?? null,
    writer: job.agent_skills?.redator ?? "",
    avoid: job.avoid ?? [],
    lessons: teamLessons(job),
  };
}
/** Peças do kit de sites que a Nexus já aprendeu (e a que está aprendendo agora). */
const landingComponents = (job) => (job.components ?? []).filter((c) => c.target === "landing" && c.name && c.code);

/** Modo aprender: a IA mais forte escreve UMA peça nova a partir de um site estudado; o site de teste usa a peça
 *  e passa por todos os testes (compilação, navegador, celular, segurança). Só então a peça é guardada no kit. */
async function learnComponent(job) {
  const L = job.learn ?? {};
  const base = String(L.name || "Cena").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("").slice(0, 28) || "Cena";
  let name = /^[A-Z]/.test(base) ? base : `Cena${base}`;
  const taken = new Set((job.components ?? []).map((c) => c.name));
  for (let i = 2; taken.has(name); i++) name = `${base}${i}`;
  await stage(`aprendendo: ${name}`);
  event("step", `Aprendendo com ${L.ref_name ?? "a referência"}: a IA mais forte escreve a peça ${name} uma vez; depois qualquer modelo só usa`);
  const files = await ask(job, learnGuide({ name, study: L.study, techniques: L.techniques, sourceUrl: L.source_url }), { strong: "claude" });
  const code = files.find((f) => f.path === `src/kit/custom/${name}.tsx`);
  const meta = files.find((f) => f.path === `src/kit/custom/${name}.json`);
  if (!code) throw new Error("A IA não entregou o componente no formato certo.");
  let info = {};
  try {
    info = JSON.parse(meta?.content ?? "{}");
  } catch {}
  const comp = { target: "landing", name, code: code.content, doc: String(info.doc ?? `Cena aprendida de ${L.ref_name ?? "referência"}`).slice(0, 600), scene: Boolean(info.scene), example: info.example && typeof info.example === "object" ? info.example : {} };
  job.components = [...(job.components ?? []), comp];
  job.learning = comp;
  job.mustUse = name;
  writeComponents(WORK, landingComponents(job));
  applyLive([code], `Peça nova: ${name}`);
}

/** Depois que tudo passou: a peça entra no kit (guardada na Nexus) para os próximos projetos. */
async function rememberComponents(job) {
  const out = [];
  if (job.learning) {
    // a versão que passou nos testes (pode ter sido consertada no caminho)
    const file = path.join(WORK, "src", "kit", "custom", `${job.learning.name}.tsx`);
    if (fs.existsSync(file)) out.push({ ...job.learning, code: fs.readFileSync(file, "utf8"), source: job.learn?.ref_name ?? null });
  }
  // V55: cena sob medida que passou em TUDO (navegador, conferência, segurança) entra na biblioteca da Nexus
  if (job.type === "landing" && job.scenesPassed)
    for (const c of projectScenes(job)) {
      if (learnedScenes(job).some((l) => l.name === c.name) && c.plan?.reuse) continue; // reusada: já está lá
      if (c.plan?.composed) continue; // montada com peças que já estão no kit
      const file = path.join(WORK, "src", "kit", "custom", `${c.name}.tsx`);
      if (fs.existsSync(file)) out.push({ target: "landing", name: c.name, code: fs.readFileSync(file, "utf8"), doc: c.doc, scene: true, example: c.example ?? {}, source: job.plan?.name ?? null });
    }
  if (job.type === "sistema") {
    for (const p of readApp()?.pages ?? []) {
      const file = path.join(WORK, "src", "custom", `${p.component}.tsx`);
      if (fs.existsSync(file)) out.push({ target: "sistema", name: p.component, doc: p.brief ?? p.label, code: fs.readFileSync(file, "utf8"), example: { label: p.label } });
    }
  }
  if (job.type === "livre") {
    const bp = readBlueprint();
    for (const p of bp?.pieces ?? []) if (p.id !== "app") out.push(pieceComponent(bp, p, WORK));
  }
  for (const c of out) {
    await api("POST", { op: "component", ...c }).then(
      () => event("info", `Aprendido: ${c.name} entrou no kit da Nexus (${c.target === "landing" ? "seção de site" : c.target === "livre" ? "peça do modo livre" : "tela de sistema"}) e fica disponível nos próximos projetos.`),
      (e) => console.error("componente:", e.message),
    );
  }
}
const readSpec = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(WORK, "src", "content", "site.json"), "utf8"));
  } catch {
    return null;
  }
};

// ---------- V45: cenas sob medida (a IA programa a animação que o cliente pediu e ela é testada no navegador) ----------
const projectScenes = (job) => (job.components ?? []).filter((c) => c.project && c.scene);
/** Reescreve o registro de peças usando o código que está no disco (com as correções já feitas). */
function writeSceneRegistry(job) {
  for (const c of projectScenes(job)) {
    const f = path.join(WORK, "src", "kit", "custom", `${c.name}.tsx`);
    if (fs.existsSync(f)) c.code = fs.readFileSync(f, "utf8");
    c.plan ??= { name: c.name, request: "", description: c.doc || c.name, technique: "", interaction: "scroll-scrub", media: [], after: c.after ?? "", mobile: "" };
  }
  writeComponents(WORK, landingComponents(job));
}
const SCENE_TRIES = Number(process.env.SCENE_TRIES || 3);

/** V55: lições que valem neste projeto (as do Wesley + as que a Nexus tirou de erros e reclamações). */
const teamLessons = (job) => [...CLIENT_LESSONS, ...(job.lessons ?? [])].slice(0, 24);
const wantsCinema = (job, plan) => /cinemat|anima|rolagem|scroll|parallax|3d|carrossel|revela|fumaça|camada/i.test(`${job.brief}\n${plan}\n${job.changes ?? ""}`);
/** Cenas que a Nexus já aprendeu (passaram em tudo em outros projetos) — o roteirista pode reusar. */
const learnedScenes = (job) => (job.components ?? []).filter((c) => c.target === "landing" && c.scene && !c.project);

/** Roteirista escreve a história; o revisor confere; o programador monta cada cena (técnica testada ou nova). */
async function customScenes(job, plan) {
  setAgent("Roteirista");
  const media = engineMedia();
  const skills = job.agent_skills ?? {};
  await stage("roteiro das cenas");
  event("step", "Roteirista: a Nexus interroga o pedido (grill-me) e escreve a história da página, cena por cena");
  // V57.5: cenas antigas feitas por IA fraca (sem assinatura) viram a mesma cena montada com peças testadas
  for (const c of projectScenes(job).filter((x) => x.untrusted)) {
    useComposed(job, { name: c.name, description: c.doc || c.name, technique: "", fx: [], media: [], after: c.after ?? "", interaction: "scroll-scrub", mobile: "" }, `A cena ${c.name} tinha sido feita por uma IA fraca.`);
  }
  const existing = projectScenes(job);
  const direction = fs.existsSync(path.join(WORK, "DIRECAO-DE-ARTE.md")) ? fs.readFileSync(path.join(WORK, "DIRECAO-DE-ARTE.md"), "utf8").slice(0, 2500) : "";
  const learned = learnedScenes(job);
  const system = sceneDirectorGuide({ skills: skills.roteirista ?? "", lessons: teamLessons(job), techniques: `${DESIGN_LOGIC}\n\n${job.technique_notes ?? ""}`, learned });
  const context = [
    `Pedido do cliente:\n${job.brief}`,
    `Plano aprovado (o conceito aprovado aqui é obrigatório):\n${String(plan).slice(0, 5000)}`,
    job.changes ? `O cliente pediu agora (ajuste):\n${job.changes}` : "",
    `Fotos disponíveis: ${media.length ? media.join(", ") : "nenhuma"}`,
    photoNotesText(job),
    job.logo ? `Logo do cliente: ${job.logo}` : "",
    job.brandName ? `Nome da marca (lido da logo): ${job.brandName}. Use exatamente este nome.` : "",
    existing.length ? `Cenas que o site já tem: ${existing.map((c) => `${c.name} (${c.doc})`).join("; ")}. Para MUDAR uma delas use o MESMO nome; só crie nova se o pedido for outra coisa; se o pedido não mexe nelas, devolva scenes vazio.` : "",
    direction ? `Direção de arte:\n${direction}` : "",
  ].filter(Boolean).join("\n\n");
  const keep = new Set(existing.map((c) => c.name));
  const taken = (job.components ?? []).filter((c) => !keep.has(c.name) && !learned.some((l) => l.name === c.name)).map((c) => c.name);
  let raw = parseJson(await askText(job, system, context));
  let scenes = parseScenes(raw, media, taken);
  // site cinematográfico sem nenhuma cena = reprovado antes de gastar com código
  if (!scenes.length && !existing.length && wantsCinema(job, plan)) {
    event("fix", "O roteiro veio sem cena num site cinematográfico; a Nexus pediu de novo");
    raw = parseJson(await askText(job, system, `${context}\n\nOBRIGATÓRIO: este site é cinematográfico e o roteiro veio sem cena. Escreva pelo menos a cena do conceito aprovado (a abertura).`));
    scenes = parseScenes(raw, media, taken);
  }
  // revisor (modelo barato, texto curto): confere ANTES de virar código
  if (scenes.length) {
    setAgent("Revisor");
    await stage("revisando o roteiro");
    const review = parseReview(
      parseJson(
        await askText(
          job,
          reviewerGuide({ skills: skills.revisor ?? "", lessons: teamLessons(job) }),
          [`Pedido:\n${String(job.brief).slice(0, 2000)}`, `Plano aprovado:\n${String(plan).slice(0, 2500)}`, photoNotesText(job), `Roteiro:\n${JSON.stringify({ scenes, avoid: raw?.avoid ?? [] }).slice(0, 6000)}`].filter(Boolean).join("\n\n"),
          false,
        ),
      ),
    );
    if (!review.ok) {
      event("fix", `Revisor reprovou o roteiro (${review.problems.length} ponto(s)); o roteirista refaz uma vez`, { code: review.problems.map((p) => `- ${p}`).join("\n"), path: "roteiro" });
      const again = parseJson(await askText(job, system, `${context}\n\nSeu roteiro anterior:\n${JSON.stringify(scenes).slice(0, 5000)}\n\nO revisor reprovou por:\n- ${review.problems.join("\n- ")}\n\nCorrija todos os pontos e devolva o JSON completo.`));
      const fixed = parseScenes(again, media, taken);
      if (fixed.length) {
        scenes = fixed;
        raw = again;
      }
    } else event("test", "Revisor aprovou o roteiro");
  }
  setAgent("Roteirista");
  job.avoid = (Array.isArray(raw?.avoid) ? raw.avoid : []).map((x) => String(x).slice(0, 30)).slice(0, 8);
  if (!scenes.length) {
    if (!existing.length) event("info", "O roteiro não propôs cena nova; o site segue com as cenas do kit.");
    else event("info", `O roteiro manteve as cenas que o site já tinha (${existing.map((c) => c.name).join(", ")}).`);
    return;
  }
  event("file", `Roteiro aprovado: ${scenes.map((s) => `${s.name}${s.reuse ? ` (reusa ${s.reuse})` : s.fx?.length ? ` [${s.fx.join("+")}]` : ""}`).join(", ")}`, { path: "roteiro.json", code: JSON.stringify(scenes, null, 2).slice(0, 2500) });
  for (const sc of scenes) {
    const base = sc.reuse && learned.find((c) => c.name === sc.reuse);
    if (base) {
      // cena aprendida que serve para esta história: entra com o conteúdo do cliente novo (props), sem reescrever
      const comp = { ...base, project: true, after: sc.after, plan: { ...sc, name: base.name } };
      job.components = [...(job.components ?? []).filter((c) => c.name !== base.name), comp];
      event("info", `Reusando a cena aprendida ${base.name}: ${sc.description.slice(0, 140)}`);
      continue;
    }
    await writeScene(job, sc);
  }
  job.mustUse = projectScenes(job).map((c) => c.name);
  job.opening = projectScenes(job).find((c) => c.after === "abertura")?.name ?? null;
  writeSceneRegistry(job);
}

/** Código de referências estudadas que combina com a cena (para aprender a montagem, não a informação). */
function studyCodeFor(job, sc) {
  const want = new Set(`${sc.description} ${sc.technique} ${(sc.fx ?? []).join(" ")} ${sc.interaction}`.toLowerCase().match(/[a-zà-ú0-9]{4,}/g) ?? []);
  const KEYS = ["scrolltrigger", "pin", "scrub", "timeline", "canvas", "particle", "clip", "mask", "parallax", "rotatey", "preserve-3d", "carousel", "carrossel", "stagger", "split", "counter", "sequence", "frame", "drag", "pointer"];
  return (job.study_code ?? [])
    .map((st) => {
      const low = st.code.toLowerCase();
      let n = 0;
      for (const k of KEYS) if (low.includes(k) && [...want].some((w) => k.startsWith(w.slice(0, 5)) || w.startsWith(k.slice(0, 5)))) n++;
      return { st, n };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map(({ st }) => ({ name: st.name, study: "Referência estudada: aprenda a montagem e o estilo do código; pode reaproveitar e melhorar. As informações (nome, textos, fotos, contatos) NÃO vêm dela.", techniques: st.code }));
}

/**
 * V57.3: rede de segurança. Quando o programador não consegue (não entregou ou reprovou no navegador em todas
 * as tentativas), a Nexus MONTA a cena do roteiro só com peças testadas (ComposedScene). O roteiro vira cinema
 * mesmo assim — nunca foto parada.
 */
function composedScene(job, sc) {
  const media = (sc.media?.length ? sc.media : engineMedia().slice(0, 4)).map((src) => ({ src, alt: "" }));
  const props = {
    fx: sc.fx?.length && !sc.fx.includes("nova") ? sc.fx : ["Particles"],
    opening: sc.after === "abertura",
    brand: job.brandName || job.plan?.name || "",
    title: "",
    subtitle: "",
    cta: "Falar no WhatsApp",
    story: `${sc.description} ${sc.technique}`.slice(0, 600),
    ...(/fuma|vapor|forno|smoke|steam/i.test(`${sc.description} ${sc.technique}`) ? { particles: /vapor|steam/i.test(`${sc.description}`) ? "steam" : "smoke" } : {}),
    media,
  };
  const code = `import { ComposedScene, type ComposedProps } from "../fx";\n\n/** ${sc.name}: montada pela Nexus com peças testadas (o roteiro: ${sc.description.replace(/\*\//g, "").slice(0, 200)}) */\nexport default function ${sc.name}(props: ComposedProps) {\n  return <ComposedScene {...props} />;\n}\n`;
  return {
    files: [
      { path: `src/kit/custom/${sc.name}.tsx`, content: code },
      { path: `src/kit/custom/${sc.name}.json`, content: JSON.stringify({ doc: `Cena do roteiro montada com peças testadas: ${sc.description.slice(0, 300)}`, scene: true, example: props }, null, 2) },
    ],
    comp: { target: "landing", name: sc.name, code, doc: `Cena montada com peças testadas: ${sc.description.slice(0, 300)}`, scene: true, example: props, project: true, after: sc.after || "", plan: { ...sc, composed: true } },
  };
}
function useComposed(job, sc, why) {
  const { files, comp } = composedScene(job, sc);
  job.components = [...(job.components ?? []).filter((c) => c.name !== sc.name), comp];
  applyLive(files, `Cena ${sc.name} (peças testadas)`);
  event("info", `${why} A Nexus montou a cena ${sc.name} do roteiro com as técnicas testadas (${comp.example.fx.join(" + ")}), para o site não ficar sem cinema.`);
  return comp;
}

/** A IA forte escreve (ou reescreve com os problemas achados) UMA cena. */
async function writeScene(job, sc, problems = []) {
  setAgent("Programador de cena");
  await stage(`programando a cena ${sc.name}`);
  const file = path.join(WORK, "src", "kit", "custom", `${sc.name}.tsx`);
  const current = problems.length && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const theme = readSpec()?.theme ?? null;
  const extra = problems.length
    ? `\n\nA versão atual da cena NÃO passou no teste do navegador. Problemas medidos:\n- ${problems.join("\n- ")}\n\nCódigo atual:\n\`\`\`tsx\n${current.slice(0, 30000)}\n\`\`\`\nCorrija a CAUSA de cada problema (não esconda a cena, não tire a animação pedida) e devolva os dois arquivos completos.`
    : "";
  event("step", problems.length ? `Cena ${sc.name}: corrigindo o que o teste achou` : `Cena sob medida ${sc.name}: ${sc.description.slice(0, 180)}`);
  const notes = photoNotesText(job);
  const cena = job.agent_skills?.cena;
  const files = await ask(job, sceneGuide({ scene: sc, brief: job.brief, theme, media: engineMedia(), skills: cena ?? "" }) + (notes ? `\n\n${notes}` : "") + extra, {
    strong: problems.length > 1 ? "codex" : "claude",
    // o programador recebe só as skills dele e o código de referência que combina com ESTA cena
    ...(cena ? { skills: "" } : {}),
    ...(job.study_code ? { studies: studyCodeFor(job, sc) } : {}),
    puter: true,
  });
  let code = files.find((f) => f.path === `src/kit/custom/${sc.name}.tsx`);
  if (!code) {
    // V57: tenta de novo com a outra frente de IA antes de desistir
    event("fix", `A IA não entregou o código da cena ${sc.name}; pedindo de novo`);
    const again = await ask(job, `${sceneGuide({ scene: sc, brief: job.brief, theme, media: engineMedia(), skills: cena ?? "" })}${notes ? `\n\n${notes}` : ""}${extra}\n\nIMPORTANTE: devolva os DOIS arquivos completos nos blocos === FILE: … === END ===.`, {
      strong: "codex",
      ...(cena ? { skills: "" } : {}),
      ...(job.study_code ? { studies: studyCodeFor(job, sc) } : {}),
    puter: true,
    });
    files.push(...again);
    code = again.find((f) => f.path === `src/kit/custom/${sc.name}.tsx`);
  }
  // V57.5: cena escrita por modelo fraco (ex.: Llama 70B) passa no teste mas fica feia (foto cortada no centro,
  // zoom estranho). Nesse caso a Nexus monta a cena do roteiro com as peças testadas — o padrão mínimo é o do kit.
  if (code && files.weak && !problems.length) {
    return useComposed(job, sc, `A cena ${sc.name} foi escrita por um modelo fraco (${files.model ?? "?"}).`);
  }
  if (!code) {
    // nunca finge: se já existia uma versão antiga, avisa que ela ficou
    const old = fs.existsSync(file);
    return useComposed(job, sc, `O programador não entregou o código da cena ${sc.name}${old ? " (a versão antiga foi substituída)" : ""}.`);
  }
  let info = {};
  try {
    info = JSON.parse(files.find((f) => f.path === `src/kit/custom/${sc.name}.json`)?.content ?? "{}");
  } catch {}
  const prev = (job.components ?? []).find((c) => c.name === sc.name);
  const comp = { target: "landing", name: sc.name, code: code.content, doc: String(info.doc ?? sc.description).slice(0, 600), scene: true, example: info.example && typeof info.example === "object" ? info.example : prev?.example ?? {}, project: true, after: sc.after || prev?.after || "", plan: sc };
  job.components = [...(job.components ?? []).filter((c) => c.name !== sc.name), comp];
  applyLive([code, { path: `src/kit/custom/${sc.name}.json`, content: JSON.stringify({ doc: comp.doc, scene: true, example: comp.example, by: files.model ?? "?" }, null, 2) }], `Cena ${sc.name}`);
  return comp;
}

/** Sinal de "pulou de uma vez": quase todo o movimento da cena aconteceu num único passo da rolagem. */
export function sceneJumps(steps) {
  const total = steps.reduce((a, b) => a + b, 0);
  if (steps.length < 6 || total < 6) return false;
  // movimento concentrado em 1–2 passos de toda a rolagem da cena = pulou de uma vez
  const active = steps.filter((x) => x > 0).length;
  return Math.max(...steps) / total > 0.7 || active <= Math.max(2, Math.floor(steps.length / 6));
}

// Espião instalado antes da página: erros, travadas da thread principal e quadros lentos.
const SCENE_SPY = () => {
  window.__scene = { long: [], frames: [], errors: [] };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__scene.long.push(e.duration); }).observe({ type: "longtask", buffered: true });
  } catch {}
  let last = 0;
  const tick = (t) => { if (last && window.__scene.rec) window.__scene.frames.push(t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const warn = console.warn;
  console.warn = (...a) => { if (String(a[0]).includes("componente aprendido falhou")) window.__scene.errors.push(a.map(String).join(" ").slice(0, 400)); warn(...a); };
};

/** Abre o site como visitante e testa cada cena: aparece, avança aos poucos, não trava, não some sem animação. */
export async function sceneIssues(job) {
  const out = {};
  const spec = readSpec();
  const targets = (spec?.sections ?? []).filter((x) => x.type === "custom" && projectScenes(job).some((c) => c.name === x.component));
  if (!targets.length) return out;
  const port = 4900 + Math.floor(Math.random() * 500);
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
  const add = (name, msg) => ((out[name] ??= []).includes(msg) ? null : out[name].push(msg));
  try {
    for (let i = 0; i < 30; i++) {
      if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    for (const [label, vp, reduce] of [["computador", { width: 1440, height: 900 }, false], ["celular", { width: 390, height: 844 }, false], ["sem animação", { width: 390, height: 844 }, true]]) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 800, isMobile: vp.width < 800, reducedMotion: reduce ? "reduce" : "no-preference" });
      await ctx.addInitScript(SCENE_SPY);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(1200);
      for (const t of targets) {
        const name = t.component;
        const plan = projectScenes(job).find((c) => c.name === name)?.plan ?? {};
        const box = await page.evaluate((id) => {
          const el = document.getElementById(id);
          if (!el) return null;
          const outer = el.closest(".pin-spacer") ?? el;
          const r = outer.getBoundingClientRect();
          return { top: r.top + scrollY, height: r.height, inner: el.getBoundingClientRect().height, text: (el.innerText || "").trim().length, overflow: el.scrollWidth - el.clientWidth };
        }, t.id).catch(() => null);
        if (process.env.SCENE_DEBUG && (!box || box.inner < 40)) console.log("cena sem caixa", name, label, JSON.stringify(box));
        if (!box || box.inner < 40) {
          const why = await page.evaluate(() => window.__scene?.errors ?? []).catch(() => []);
          add(name, `No ${label} a cena não apareceu (o componente quebrou ao montar). ${[...why, ...errors].slice(0, 3).join(" | ").slice(0, 600)}`);
          continue;
        }
        if (reduce) {
          // sem animação: o estado final tem que estar visível (nada escondido esperando animar)
          await page.evaluate((y) => scrollTo(0, y), box.top).catch(() => {});
          await page.waitForTimeout(300);
          const hidden = await page.evaluate((id) => {
            const el = document.getElementById(id);
            return [...el.querySelectorAll("h1,h2,h3,p,img,figure,li")].filter((e) => {
              const r = e.getBoundingClientRect();
              if (r.width < 4 || r.height < 4) return false;
              for (let p = e; p && p !== el.parentElement; p = p.parentElement) if (Number(getComputedStyle(p).opacity) < 0.1 || getComputedStyle(p).visibility === "hidden") return true;
              return false;
            }).length;
          }, t.id).catch(() => 0);
          if (hidden > 0) add(name, `Com "reduzir movimento" ligado, ${hidden} elemento(s) da cena ficam invisíveis: sem animação o estado final tem que aparecer inteiro.`);
          continue;
        }
        // rola devagar pela cena medindo quanto ela muda a cada passo
        const steps = [];
        let prev = null;
        await page.evaluate(() => { window.__scene.rec = true; window.__scene.frames = []; window.__scene.long = []; }).catch(() => {});
        const from = Math.max(0, box.top - vp.height * 0.6);
        const to = box.top + Math.max(box.height - vp.height * 0.4, vp.height * 0.4);
        const N = 12;
        for (let i = 0; i <= N; i++) {
          await page.evaluate((y) => scrollTo(0, y), from + ((to - from) * i) / N).catch(() => {});
          await page.waitForTimeout(160);
          const sig = await page.evaluate((id) => {
            const el = document.getElementById(id);
            return [...el.querySelectorAll("*")].slice(0, 400).map((e) => { const st = getComputedStyle(e); return `${st.transform}|${Number(st.opacity).toFixed(2)}|${st.clipPath}`; });
          }, t.id).catch(() => []);
          if (prev) steps.push(sig.reduce((n, v, k) => n + (v !== prev[k] ? 1 : 0), 0));
          prev = sig;
          // V47: texto da cena fora da própria seção = letra por cima de letra quando a próxima seção chega
          const leak = await page.evaluate((id) => {
            const el = document.getElementById(id);
            const box = (el.closest(".pin-spacer") ?? el).getBoundingClientRect();
            const sec = el.getBoundingClientRect();
            const top = Math.min(box.top, sec.top), bottom = Math.max(box.bottom, sec.bottom);
            let worst = 0;
            for (const t of el.querySelectorAll("h1,h2,h3,p,li,a,button,figcaption")) {
              const r = t.getBoundingClientRect();
              if (r.width < 4 || r.height < 4 || !(t.innerText || "").trim()) continue;
              let o = 1;
              for (let p = t; p && p !== el.parentElement; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
              if (o < 0.2) continue;
              worst = Math.max(worst, r.bottom - bottom, top - r.top);
            }
            return Math.round(worst);
          }, t.id).catch(() => 0);
          // V49: texto cortado dentro de caixinha pequena (ex.: "Molho de" sem o resto)
          const cut = await page.evaluate((id) => {
            const el = document.getElementById(id);
            const out = [];
            for (const t of el.querySelectorAll("*")) {
              const st = getComputedStyle(t);
              if (!/hidden|clip/.test(st.overflow + st.overflowX + st.overflowY) || !(t.innerText || "").trim() || t.children.length > 3) continue;
              // mede o TEXTO (não brilhos/ícones absolutos): só conta se as letras passam da caixa
              const box = t.getBoundingClientRect();
              let cutHere = false;
              const walker = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
              for (let n = walker.nextNode(); n && !cutHere; n = walker.nextNode()) {
                if (!n.textContent.trim()) continue;
                const rg = document.createRange();
                rg.selectNodeContents(n);
                for (const tr of rg.getClientRects()) if (tr.width && (tr.right > box.right + 3 || tr.left < box.left - 3 || tr.bottom > box.bottom + 4 || tr.top < box.top - 4)) cutHere = true;
              }
              if (cutHere) out.push((t.innerText || "").trim().slice(0, 30));
            }
            return out.slice(0, 3);
          }, t.id).catch(() => []);
          if (cut.length) add(name, `No ${label} tem texto cortado dentro da cena: ${cut.map((x) => `"${x}"`).join(", ")}. A caixa tem que crescer com o texto (sem altura/largura fixa em texto) ou o texto tem que ser menor.`);
          if (leak > 24) add(name, `No ${label} o texto da cena sai da própria seção (${leak}px) e fica por cima da seção vizinha ao rolar. Mantenha tudo dentro da seção: o que se move com translate precisa terminar dentro dela (ou sumir com opacity 0 no fim).`);
        }
        // e de uma vez, rápido (como quem desce com o dedo), para pegar travada
        for (let y = from; y < to; y += 140) {
          await page.mouse.wheel(0, 140).catch(() => {});
          await page.waitForTimeout(16);
        }
        await page.waitForTimeout(400);
        const perf = await page.evaluate(() => { window.__scene.rec = false; return { long: window.__scene.long, frames: window.__scene.frames }; }).catch(() => ({ long: [], frames: [] }));
        const moved = steps.reduce((a, b) => a + b, 0);
        if (process.env.SCENE_DEBUG) console.log("cena", name, label, JSON.stringify({ box, steps, long: perf.long.length }));
        const scrollDriven = /scroll|scrub|pin/i.test(plan.interaction ?? "scroll");
        if (scrollDriven && moved === 0) {
          // pode ser cena que anima sozinha ao aparecer: espera um pouco e confere
          const a = await page.evaluate((id) => [...document.getElementById(id).querySelectorAll("*")].slice(0, 400).map((e) => getComputedStyle(e).transform + getComputedStyle(e).opacity).join(), t.id).catch(() => "");
          await page.waitForTimeout(900);
          const b = await page.evaluate((id) => [...document.getElementById(id).querySelectorAll("*")].slice(0, 400).map((e) => getComputedStyle(e).transform + getComputedStyle(e).opacity).join(), t.id).catch(() => "");
          if (a === b && label === "computador") add(name, `No ${label} a cena não se mexe ao rolar pela seção: a animação pedida não está acontecendo.`);
        }
        if (scrollDriven && sceneJumps(steps)) add(name, `No ${label} a cena pula de uma vez: ${Math.round((Math.max(...steps) / Math.max(1, moved)) * 100)}% do movimento acontece num único passo da rolagem. Ela tem que avançar aos poucos (scrub com início e fim certos, sem pin/scroll brigando).`);
        const longSum = perf.long.reduce((a, b) => a + b, 0);
        const worst = Math.max(0, ...perf.long);
        if (worst > 250 || longSum > 900) add(name, `No ${label} a cena trava a página: bloqueios de ${Math.round(worst)}ms (total ${Math.round(longSum)}ms) enquanto rola. Anime só transform/opacity, não recalcule layout a cada quadro, limite partículas e pause o que está fora da tela.`);
        if (box.overflow > 4 && vp.width < 800) add(name, `No ${label} a cena estoura para o lado (${box.overflow}px).`);
      }
      for (const e of errors.slice(0, 3)) for (const t of targets) if (e.includes(t.component)) add(t.component, `Erro no navegador (${label}): ${e.slice(0, 300)}`);
      await ctx.close();
    }
    await browser.close();
  } catch (e) {
    console.error("teste das cenas:", e.message);
  } finally {
    killTree(server);
  }
  return out;
}

/** Cada cena precisa passar no navegador. Não passou: a IA conserta (até 3x). Ainda falhando: a cena sai do site. */
async function sceneGate(job, res, fixes) {
  setAgent("Conferente");
  for (let round = 1; round <= SCENE_TRIES; round++) {
    await stage(`testando as cenas no navegador (${round})`);
    const issues = await sceneIssues(job);
    const bad = Object.keys(issues);
    if (!bad.length) {
      event("test", `Cenas sob medida aprovadas no navegador: ${projectScenes(job).map((c) => c.name).join(", ")}`);
      job.scenesPassed = true;
      return res;
    }
    event("fix", `Teste das cenas (rodada ${round}): ${bad.length} cena(s) com problema`, { code: bad.map((n) => `${n}:\n- ${issues[n].join("\n- ")}`).join("\n\n").slice(0, 3000), path: "cenas" });
    if (round === SCENE_TRIES && !job.composedTried) {
      // V57.3: antes de tirar a cena, a Nexus monta a mesma cena com peças testadas e testa de novo
      job.composedTried = true;
      for (const name of bad) {
        const comp = projectScenes(job).find((c) => c.name === name);
        if (comp?.plan && !comp.plan.composed) useComposed(job, comp.plan, `A cena ${name} reprovou no navegador ${SCENE_TRIES} vezes.`);
      }
      writeSceneRegistry(job);
      res = await fixLoop(job, "cena montada com peças testadas");
      fixes.push(...res.fixes);
      if (!res.ok) return res;
      const left = await sceneIssues(job);
      if (!Object.keys(left).length) {
        event("test", `Cenas aprovadas no navegador: ${projectScenes(job).map((c) => c.name).join(", ")}`);
        job.scenesPassed = true;
        return res;
      }
    }
    if (round === SCENE_TRIES) {
      // não entrega cena quebrada: tira do site e avisa
      const spec = readSpec();
      spec.sections = spec.sections.filter((x) => !(x.type === "custom" && bad.includes(x.component)));
      writeSpec(WORK, spec);
      job.components = (job.components ?? []).filter((c) => !bad.includes(c.name));
      writeSceneRegistry(job);
      event("info", `A cena ${bad.join(", ")} não passou no teste depois de ${SCENE_TRIES} tentativas e ficou fora do site (ele não vai quebrado). Peça de novo descrevendo a cena que a Nexus tenta outra vez.`);
      const again = await fixLoop(job, "sem a cena reprovada");
      fixes.push(...again.fixes);
      return again;
    }
    for (const name of bad) {
      const comp = projectScenes(job).find((c) => c.name === name);
      if (comp?.plan) await writeScene(job, comp.plan, issues[name]);
    }
    writeSceneRegistry(job);
    res = await fixLoop(job, "cenas corrigidas");
    fixes.push(...res.fixes);
    if (!res.ok) return res;
  }
  return res;
}

/** O modelo preenche o plano do site; a Nexus confere, completa e monta com o kit. */
async function engineSite(job, plan) {
  setAgent("Redator");
  await stage("montando o plano do site");
  event("step", "A Nexus monta o site com o kit de componentes testados; a IA só preenche o plano (JSON)");
  const ctx = engineContext(job, plan);
  const made = await makeSpec({ ...ctx, current: job.base ? readSpec() : null, changes: job.changes }, engineDeps(job));
  const errors = made.errors;
  // V45: toda cena programada para este cliente entra no site (se o modelo esqueceu, a Nexus coloca)
  const spec = ensureScenes(made.spec, projectScenes(job));
  writeSpec(WORK, spec);
  await immersionTools(spec);
  await models3D(job, spec);
  // V51: guarda a "cara" deste site para o próximo não sair igual
  api("POST", { op: "layout", layout: { types: spec.sections.map((x) => (x.type === "custom" ? `custom:${x.component}` : x.type)), fonts: [spec.theme?.fontDisplay, spec.theme?.fontBody].filter(Boolean), palette: `${spec.theme?.mode ?? ""} ${spec.theme?.bg ?? ""} ${spec.theme?.accent ?? ""}` } }).catch(() => undefined);
  const kinds = spec.sections.map((x) => x.type).join(" → ");
  event("file", `Plano do site: ${spec.sections.length} seções (${kinds})${errors.length ? ` — a Nexus completou ${errors.length} ponto(s) que o modelo não acertou` : ""}`, {
    files: ["src/content/site.json"],
    path: "src/content/site.json",
    code: JSON.stringify(spec, null, 2).slice(0, 2500),
  });
  await publishPreview(job, "plano montado");
}

/** V59 — as fotos que viram "ferramenta" na imersão saem recortadas (sem fundo) ou a etapa fica sem ferramenta. */
/** V59.5 — Modelador 3D: foto do produto (gerada pela Nexus) → modelo 3D com IA grátis → conferido e otimizado. */
async function models3D(job, spec) {
  const want = (spec?.sections ?? []).filter((s) => s.type === "model3d" && !s.model?.src && s.model?.gerar);
  if (!want.length) return;
  const prev = AGENT;
  setAgent("Modelador 3D");
  job.models3d ??= {};
  for (const sec of want) {
    const m = sec.model;
    if (job.models3d[m.gerar]) { Object.assign(m, job.models3d[m.gerar]); continue; }
    await stage(`modelo 3D: ${sec.title}`);
    const name = slugName(sec.id || "produto");
    const dir = path.join(WORK, "public", "models");
    fs.mkdirSync(dir, { recursive: true });
    // 1) a foto do objeto sozinho, fundo liso (é o que os modelos de imagem→3D entendem melhor)
    let photo = null;
    try {
      const r = await api("POST", { op: "image", name: `${name}-3d`, prompt: `${m.gerar}, single object centered, full object visible, three-quarter view, plain white background, soft studio light, product photo, no text`, kind: "image" });
      if (r?.base64) { photo = path.join(dir, `${name}-foto.${/png$/i.test(r.file) ? "png" : "jpg"}`); fs.writeFileSync(photo, Buffer.from(r.base64, "base64")); }
    } catch (e) {
      event("info", `Modelador 3D: não consegui a foto do objeto (${String(e.message ?? e).slice(0, 100)})`);
    }
    if (!photo) { event("info", `Modelador 3D: sem foto do objeto, a seção "${sec.title}" fica sem 3D`); continue; }
    const poster = `models/${path.basename(photo)}`;
    // 2) foto → 3D na fila grátis do Hugging Face (se um modelo estiver cheio, vai o próximo)
    const raw = path.join(dir, `${name}-bruto.glb`);
    const got = await copy3D(photo, raw, name);
    let ok = false;
    if (got) {
      const chk = await checkGlb(raw).catch((e) => ({ issues: [String(e.message ?? e)] }));
      if (chk.issues.length) event("fix", `Modelador 3D: o modelo do ${got.space} saiu com defeito (${chk.issues.join(", ")}); fica a foto no lugar`);
      else {
        const out = path.join(dir, `${name}.glb`);
        const o = await optimizeGlb(raw, out).catch(() => null);
        if (o) {
          ok = true;
          Object.assign(m, { src: `models/${name}.glb`, poster });
          event("file", `Modelador 3D: ${sec.title} em 3D (${got.space}) — ${o.before.toLocaleString("pt-BR")} → ${o.after.toLocaleString("pt-BR")} triângulos, ${Math.round(o.bytes / 1024)} KB, conferido`, { files: [`public/models/${name}.glb`] });
        }
      }
      fs.rmSync(raw, { force: true });
    } else event("info", "Modelador 3D: as filas grátis do Hugging Face estavam cheias ou fora do ar; a seção mostra a foto do produto (peça de novo mais tarde para sair em 3D)");
    if (!ok) m.poster = poster;
    job.models3d[m.gerar] = { ...(m.src ? { src: m.src } : {}), poster: m.poster };
  }
  writeSpec(WORK, spec);
  setAgent(prev);
}
/** V59.7 — copiadora 3D: primeiro o gerador 3D da própria Nexus (painel 3D: foto limpa, motores grátis com cota
 *  controlada, revisão); se ele não estiver liberado ou sem cota, a máquina tenta direto nas filas grátis. */
async function copy3D(photo, out, name) {
  const log = (x) => event("info", `Modelador 3D: ${x}`);
  try {
    const r = await api("POST", { op: "mesh3d", name, mime: /\.png$/i.test(photo) ? "image/png" : "image/jpeg", imageBase64: fs.readFileSync(photo).toString("base64") });
    if (r?.url) {
      const dl = await fetch(r.url);
      if (dl.ok) {
        fs.writeFileSync(out, Buffer.from(await dl.arrayBuffer()));
        log(`gerado pelo gerador 3D da Nexus (${r.model ?? "motor grátis"})`);
        return { space: `gerador 3D da Nexus · ${r.model ?? ""}`.trim(), file: out };
      }
    }
    if (r?.error) log(`gerador 3D da Nexus: ${String(r.error).slice(0, 160)}`);
  } catch (e) {
    log(`gerador 3D da Nexus indisponível (${String(e.message ?? e).slice(0, 120)}); tento direto nas filas grátis`);
  }
  return generate3D(photo, out, { log });
}
const slugName = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "produto";

async function immersionTools(spec) {
  if (!spec?.sections?.some((s) => s.type === "immersion" && s.stages?.some((st) => st.tool?.src && !/-recorte\.png$/.test(st.tool.src)))) return;
  const prev = AGENT;
  setAgent("Fotógrafo");
  await stage("recortando as ferramentas da imersão (tirando o fundo das fotos)");
  const { ok, bad } = await cutoutImmersionTools(spec, path.join(WORK, "public"), (m) => event("info", m));
  writeSpec(WORK, spec);
  if (ok) event("image", `Recorte: ${ok} ferramenta(s) sem fundo, conferidas${bad ? `; ${bad} descartada(s)` : ""}`);
  setAgent(prev);
}

/** Conferência (código + navegador). Se algo falhar, a Nexus ajusta o PLANO, não o código. */
async function engineGate(job, plan, res, fixes) {
  setAgent("Conferente");
  for (let round = 1; round <= 2 && res.ok; round++) {
    await stage(`conferência de qualidade (${round})`);
    const issues = [...qualityIssues(WORK, job.type), ...(await visualIssues(job))];
    if (!issues.length) {
      event("test", "Conferência de qualidade: tudo no padrão");
      return res;
    }
    event("fix", `Conferência: ${issues.length} ponto(s); a Nexus ajusta o plano do site (rodada ${round})`, { code: issues.map((x) => `- ${x}`).join("\n").slice(0, 2000), path: "qualidade" });
    const { spec } = await makeSpec({ ...engineContext(job, plan), current: readSpec(), issues }, engineDeps(job));
    const again = ensureScenes(spec, projectScenes(job));
    writeSpec(WORK, again);
    await immersionTools(again);
    await models3D(job, again);
    res = await fixLoop(job, "pós-ajuste do plano");
    fixes.push(...res.fixes);
  }
  const left = res.ok ? [...qualityIssues(WORK, job.type), ...(await visualIssues(job))] : [];
  if (left.length) job.qualityLeft = true;
  if (left.length) event("info", `Ainda ficou fora do padrão: ${left.join(" · ").slice(0, 600)}`);
  return res;
}

// ---------- V39 parte 2: motor de sistemas ----------
const readApp = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(WORK, "src", "app", "app.json"), "utf8"));
  } catch {
    return null;
  }
};

/** O modelo descreve os dados; a Nexus gera banco (SQL com RLS) e telas prontas. */
async function engineApp(job, plan) {
  await stage("montando a estrutura do sistema");
  event("step", "A Nexus monta o sistema com telas testadas (painel, listas, formulários) e gera o banco com segurança; a IA só descreve os dados");
  const ctx = { brief: job.brief, plan, library: job.library, current: job.base ? readApp() : null, changes: job.changes };
  if (job.systemCopy) await studyCopy(job, ctx);
  const { spec, errors } = await makeApp(ctx, engineDeps(job));
  if (job.copyTheme) spec.theme = { ...spec.theme, ...job.copyTheme };
  writeApp(WORK, spec);
  event("file", `Sistema: ${spec.entities.map((e) => `${e.label} (${e.fields.length} campos)`).join(", ")}${errors.length ? ` — a Nexus corrigiu ${errors.length} ponto(s)` : ""}`, {
    files: ["src/app/app.json", "supabase/migrations/002_app.sql"],
    path: "supabase/migrations/002_app.sql",
    code: fs.readFileSync(path.join(WORK, "supabase", "migrations", "002_app.sql"), "utf8").slice(0, 2500),
  });
  await publishPreview(job, "estrutura montada");
  await customPages(job, spec);
}

/** V59.6 — jogo 3D: o Analista estuda a mecânica da referência; a IA descreve o jogo novo; a Nexus monta. */
async function engineGame(job, plan) {
  setAgent("Analista de jogo");
  await stage("estudando a mecânica do jogo de referência");
  event("step", "Analista de jogo: aprende COMO o jogo de referência funciona (combate, equipe, mundo, missões) para criar um jogo novo — nome, história e personagens saem originais");
  let mechanics = "";
  try {
    mechanics = String(await askText(job, MECHANICS_SYSTEM, `Pedido do cliente:\n${job.brief}\n\nPlano:\n${String(plan).slice(0, 3000)}${job.library ? `\n\nO que a Biblioteca sabe:\n${String(job.library).slice(0, 3000)}` : ""}`, "claude") ?? "").slice(0, 6000);
    if (mechanics.length > 80) event("file", "Analista de jogo: documento de mecânicas pronto", { path: "mecanicas.md", code: mechanics.slice(0, 2500) });
  } catch (e) {
    event("info", `Analista de jogo: sem documento (${String(e.message ?? e).slice(0, 100)}); sigo pelo pedido`);
  }
  if (mechanics.length > 80) fs.writeFileSync(path.join(WORK, "MECANICAS.md"), mechanics);
  setAgent("Diretor de jogo");
  await stage("descrevendo o mundo, a equipe e as missões");
  const { spec, errors } = await makeGame({ brief: job.brief, plan, mechanics, current: job.base ? readGame(WORK) : null, changes: job.changes }, engineDeps(job));
  writeGame(WORK, spec);
  event("file", `Jogo: ${spec.title} — equipe ${spec.party.map((p) => `${p.name} (${p.role})`).join(", ")}; ${spec.enemies.length} tipo(s) de inimigo; ${spec.quests.length} missões${errors.length ? ` — a Nexus corrigiu ${errors.length} ponto(s)` : ""}`, { path: "src/game/game.json", code: JSON.stringify(spec, null, 2).slice(0, 2500) });
  await publishPreview(job, "jogo montado");
  setAgent("");
}

/** V59.6 — a Nexus joga sozinha (andar, trocar, golpe, ultimate, NPC, carro, cidade) no computador e confere o celular. */
async function gameIssues() {
  const port = 4300 + Math.floor(Math.random() * 600);
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
  const out = [];
  try {
    for (let i = 0; i < 30; i++) {
      if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" }).catch(() => {});
    await page.waitForTimeout(1500);
    out.push(...(await playtest(page).catch((e) => [`A conferência não conseguiu jogar: ${String(e.message ?? e).slice(0, 160)}`])));
    await page.screenshot({ path: path.join(WORK, "shots", "jogo-computador.jpg"), type: "jpeg", quality: 70 }).catch(() => {});
    const m = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    m.on("pageerror", (e) => errors.push(e.message));
    await m.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" }).catch(() => {});
    await m.waitForTimeout(1200);
    await m.tap("#start").catch(() => {});
    await m.waitForTimeout(800);
    if (!(await m.isVisible("#joy").catch(() => false))) out.push("No celular o joystick não aparece.");
    if ((await m.locator("#skills button:visible").count().catch(() => 0)) < 6) out.push("No celular faltam botões de ação.");
    await m.screenshot({ path: path.join(WORK, "shots", "jogo-celular.jpg"), type: "jpeg", quality: 70 }).catch(() => {});
    for (const e of [...new Set(errors)].slice(0, 3)) out.push(`Erro no navegador: ${e.slice(0, 200)}`);
    await browser.close();
  } catch (e) {
    out.push(`Conferência do jogo não rodou: ${String(e?.message ?? e).slice(0, 200)}`);
  } finally {
    killTree(server);
  }
  return out;
}

async function gameGate(job, plan, res, fixes) {
  setAgent("Conferente");
  fs.mkdirSync(path.join(WORK, "shots"), { recursive: true });
  for (let round = 1; round <= 2 && res.ok; round++) {
    await stage(`a Nexus está jogando para conferir (${round})`);
    const issues = await gameIssues();
    if (!issues.length) {
      event("test", "Conferência do jogo: andou, trocou de personagem, acertou o combo, carregou a ultimate, falou com o NPC, dirigiu o carro e a cidade carregou; celular com joystick e botões", { files: ["shots/jogo-computador.jpg", "shots/jogo-celular.jpg"] });
      return res;
    }
    event("fix", `Conferência do jogo: ${issues.length} ponto(s); a Nexus ajusta a descrição (rodada ${round})`, { code: issues.map((x) => `- ${x}`).join("\n").slice(0, 2000), path: "jogo" });
    const { spec } = await makeGame({ brief: job.brief, plan, current: readGame(WORK), issues }, engineDeps(job));
    writeGame(WORK, spec);
    res = await fixLoop(job, "pós-ajuste do jogo");
    fixes.push(...res.fixes);
  }
  const left = res.ok ? await gameIssues() : [];
  if (left.length) { job.qualityLeft = true; event("info", `Ainda ficou fora do padrão: ${left.join(" · ").slice(0, 600)}`); }
  return res;
}

/** V59.4 — cópia de sistema: estuda as telas abertas do original e mede o visual (cores, fonte, cantos, menu). */
async function studyCopy(job, ctx) {
  setAgent("Analista de sistema");
  await stage(`estudando as telas de ${job.systemCopy.name}`);
  event("step", `Copiando o sistema ${job.systemCopy.url}: a Nexus anda pelas telas abertas, guarda a estrutura e mede o visual (o servidor do original não dá para copiar; o banco é o da Nexus)`);
  try {
    const st = await studySystem(job.systemCopy.url, { chromiumPath: process.env.CHROMIUM_PATH, outDir: path.join(WORK, ".copia"), log: (m) => event("info", `Analista: ${m}`) });
    if (!st.screens.length) {
      // V62.2: não entrou (login), mas mediu o visual PÚBLICO da tela de login → copia a identidade dela
      // (paleta, fonte, cantos, layout) em vez de inventar do zero.
      if (st.login && st.tokens) {
        job.systemStudy = st;
        job.copyTheme = copiedTheme(st.tokens);
        ctx.brief = `${ctx.brief}\n\nNão deu para entrar no sistema (tela de login), mas COPIE o visual da página PÚBLICA de login do original: paleta (fundo ${st.tokens.bg}, cartões ${st.tokens.surface}, destaque ${st.tokens.accent ?? "?"}), fonte ${st.tokens.font}, cantos ${st.tokens.radius}px, menu ${st.tokens.layout === "sidebar" ? "lateral" : "no topo"}. Reproduza a MESMA identidade e clima (inclusive um logo no mesmo estilo do original — se for um mascote/ícone, faça um parecido, não as iniciais do nome).`;
        event("file", `Analista: não entrei (login), mas copiei o visual público — fundo ${st.tokens.bg}, cartões ${st.tokens.surface}, destaque ${st.tokens.accent ?? "?"}, fonte ${st.tokens.font}, cantos ${st.tokens.radius}px. A cópia vai seguir essa identidade.`, st.loginShot ? { files: [".copia/original-login.jpg"] } : undefined);
        return;
      }
      event("info", st.login ? "O sistema abre numa tela de login e não consegui medir o visual; mande prints ou o ZIP das telas que ela replica por eles." : "Não consegui abrir nenhuma tela do sistema; sigo pelo pedido.");
      return;
    }
    job.systemStudy = st;
    if (st.tokens) job.copyTheme = copiedTheme(st.tokens);
    ctx.brief = `${ctx.brief}\n\n${studyBrief(st)}`;
    event("file", `Analista: ${st.screens.length} tela(s) estudada(s); visual medido — fundo ${st.tokens?.bg}, cartões ${st.tokens?.surface}, destaque ${st.tokens?.accent ?? "?"}, fonte ${st.tokens?.font}, cantos ${st.tokens?.radius}px, menu ${st.tokens?.layout === "sidebar" ? "lateral" : "no topo"}`, { path: "estudo-do-sistema.txt", code: studyBrief(st).slice(0, 2500) });
  } catch (e) {
    event("info", `Não consegui estudar o sistema (${String(e.message ?? e).slice(0, 160)}); sigo pelo pedido.`);
  } finally {
    setAgent("");
  }
}

/** V59.4 — mede o visual da cópia pronta e compara com o original (mesma régua dos dois lados). */
async function copyVisualCheck(job) {
  if (!job.systemStudy?.tokens) return [];
  const port = 4300 + Math.floor(Math.random() * 600);
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
  try {
    for (let i = 0; i < 30; i++) {
      if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`http://127.0.0.1:${port}/login`, { waitUntil: "networkidle" }).catch(() => {});
    await page.getByRole("button", { name: /demonstra/i }).first().click().catch(() => {});
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /Ver com exemplos/ }).first().click().catch(() => {});
    await page.waitForTimeout(800);
    const mine = await page.evaluate(tokenProbe).catch(() => null);
    await page.screenshot({ path: path.join(WORK, ".copia", "copia-1.jpg"), type: "jpeg", quality: 75 }).catch(() => {});
    await browser.close();
    return mine ? compareTokens(job.systemStudy.tokens, mine) : ["não consegui medir a cópia"];
  } finally {
    killTree(server);
  }
}

/** Telas que o kit não tem: a IA mais forte escreve uma por vez; o que não compilar sai sem derrubar o resto. */
async function customPages(job, spec) {
  if (!spec.pages?.length) return writeCustomRegistry(WORK, spec);
  for (const p of [...spec.pages]) {
    await stage(`tela sob medida: ${p.label}`);
    event("step", `Tela sob medida: ${p.label} (a IA escreve só esta peça; a Nexus testa antes de deixar entrar)`);
    // telas parecidas que a Nexus já fez e passaram nos testes viram exemplo (ela parte do que funcionou)
    const words = (t) => new Set(String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{4,}/g) ?? []);
    const want = words(`${p.label} ${p.brief}`);
    const similar = (job.components ?? [])
      .filter((c) => c.target === "sistema" && c.code)
      .map((c) => ({ c, score: [...words(c.doc)].filter((w) => want.has(w)).length }))
      .filter((x) => x.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    const examples = similar.length ? `\n\nTELAS PARECIDAS QUE JÁ PASSARAM NOS TESTES (parta delas e adapte aos campos deste sistema):\n${similar.map(({ c }) => `--- ${c.name}: ${c.doc}\n${c.code.slice(0, 6000)}`).join("\n\n")}` : "";
    if (similar.length) event("info", `Partindo de ${similar.length} tela(s) parecida(s) que a Nexus já aprendeu: ${similar.map(({ c }) => c.name).join(", ")}`);
    const files = await ask(job, customPageGuide(spec, p) + examples, { strong: "claude" });
    const mine = files.filter((f) => f.path === `src/custom/${p.component}.tsx`);
    if (!mine.length) {
      event("info", `A tela ${p.label} não veio no formato certo e ficou de fora; o resto do sistema segue.`);
      spec = dropCustomPage(WORK, spec, p.key);
      continue;
    }
    applyLive(mine, `Tela ${p.label}`);
  }
  writeCustomRegistry(WORK, spec);
  return spec;
}

/** Usa o sistema como uma pessoa: entra na demonstração, navega, cadastra em cada tela, confere a lista,
 *  arrasta no quadro, abre a busca e MEDE travamento (troca de tela, abrir formulário, salvar, tarefas longas). */
export async function appIssues() {
  const spec = readApp();
  if (!spec) return ["src/app/app.json não existe."];
  const out = [];
  const LIMIT = { nav: 1200, open: 900, save: 1500, longtask: 400 };
  const port = 4300 + Math.floor(Math.random() * 600);
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
  try {
    for (let i = 0; i < 30; i++) {
      if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      const mobile = vp.width < 800;
      const ctx = await browser.newContext({ viewport: vp, hasTouch: mobile, isMobile: mobile });
      // tarefas longas (travadas) do navegador, contadas durante todo o uso
      await ctx.addInitScript(() => {
        window.__long = [];
        try {
          new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true });
        } catch {}
      });
      // celular "médio": CPU 4x mais lenta, para pegar o que travaria num aparelho comum
      const page = await ctx.newPage();
      if (mobile) await (await ctx.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 }).catch(() => {});
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const timed = async (what, limit, fn) => {
        const t0 = Date.now();
        const ok = await fn().then(() => true, () => false);
        const ms = Date.now() - t0;
        if (ok && ms > limit * (mobile ? 2 : 1)) out.push(`Lento (${vp.width}px): ${what} levou ${ms} ms (limite ${limit * (mobile ? 2 : 1)} ms).`);
        return ok;
      };
      await page.goto(`http://127.0.0.1:${port}/login`, { waitUntil: "networkidle" }).catch(() => {});
      const demoBtn = page.getByRole("button", { name: /demonstra/i });
      if (!(await demoBtn.count().catch(() => 0))) {
        out.push("A tela de entrada não tem o botão do modo demonstração.");
        await ctx.close();
        break;
      }
      await demoBtn.click().catch(() => {});
      await page.waitForTimeout(400);
      const wide = async () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2).catch(() => false);
      if (await wide()) out.push(`Em ${vp.width}px o painel estoura para o lado.`);
      // menu: link visível; no celular, o que não cabe na barra fica em "Mais"
      const go = async (key) => {
        const link = page.locator(`[data-nav="${key}"]:visible`).first();
        if (await link.count()) return link.click({ timeout: 3000 });
        await page.locator("[data-more]").click({ timeout: 3000 });
        await page.locator(`.sheet [data-nav="${key}"]`).click({ timeout: 3000 });
      };
      for (const [i, e] of fillOrder(spec).entries()) {
        const where = `${e.label} (${vp.width}px)`;
        const reached = await timed(`abrir a tela ${e.label}`, LIMIT.nav, async () => {
          await go(e.key);
          await page.getByRole("heading", { level: 1, name: e.label }).waitFor({ timeout: 4000 });
        });
        if (!reached) {
          out.push(`${where}: não dá para chegar na tela pelo menu.`);
          continue;
        }
        if (await page.locator(".sheet").count().catch(() => 0)) out.push(`${where}: a folha "Mais" do celular não fecha ao escolher uma tela.`);
        if (await wide()) out.push(`${where}: a tela estoura para o lado.`);
        const novo = page.getByRole("link", { name: /^Novo |Cadastrar o primeiro/ }).first();
        const opened = await timed(`abrir o formulário de ${e.singular}`, LIMIT.open, async () => {
          await novo.click({ timeout: 3000 });
          await page.locator(`#f-${e.fields[0].key}`).waitFor({ timeout: 4000 });
        });
        if (!opened) {
          out.push(`${where}: o botão de cadastrar não abre o formulário.`);
          continue;
        }
        if (await wide()) out.push(`${where}: o formulário estoura para o lado.`);
        // enviar vazio tem que mostrar os erros, não salvar
        if (e.fields.some((f) => f.required && f.type !== "boolean")) {
          await page.getByRole("button", { name: /^Salvar$/ }).click().catch(() => {});
          await page.waitForTimeout(200);
          if (!(await page.locator("[aria-invalid='true']").count().catch(() => 0))) out.push(`${where}: o formulário vazio não avisa os campos obrigatórios.`);
        }
        const title = e.fields.find((f) => f.type === "text");
        const titleValue = sampleValue(title, i);
        for (const [j, f] of e.fields.entries()) {
          const el = page.locator(`#f-${f.key}`);
          if (!(await el.count().catch(() => 0))) {
            out.push(`${where}: o campo ${f.label} não aparece no formulário.`);
            continue;
          }
          if (f.type === "boolean") await el.check({ force: true }).catch(() => {});
          else if (f.type === "select" || f.type === "ref") await el.selectOption({ index: 1 }).catch(() => {});
          else await el.fill(f === title ? titleValue : sampleValue(f, j)).catch(() => {});
        }
        const saved = await timed(`salvar ${e.singular}`, LIMIT.save, async () => {
          await page.getByRole("button", { name: /^Salvar$/ }).click({ timeout: 3000 });
          await page.locator(`#f-${e.fields[0].key}`).waitFor({ state: "detached", timeout: 4000 });
        });
        const bad = await page.locator("[aria-invalid='true']").count().catch(() => 0);
        if (!saved || bad) {
          out.push(`${where}: preenchido certo, o formulário ${bad ? `ainda recusa ${bad} campo(s)` : "não fecha depois de salvar"}.`);
          await page.keyboard.press("Escape").catch(() => {});
          continue;
        }
        await page.waitForTimeout(300);
        if (!(await page.getByText(titleValue).first().isVisible().catch(() => false))) out.push(`${where}: salvou mas o registro não aparece na tela.`);
        // quadro: arrastar um cartão muda o status (computador; no celular o arraste é pelo dedo, testado igual)
        if (e.board && (e.views?.[0] === "board")) {
          const card = page.locator(".board-card").first();
          const cols = page.locator(".board-col");
          if ((await card.count()) && (await cols.count()) > 1) {
            const from = await card.boundingBox();
            const to = await cols.nth(1).boundingBox();
            if (from && to) {
              await page.mouse.move(from.x + from.width / 2, from.y + 20);
              await page.mouse.down();
              await page.mouse.move(from.x + from.width / 2 + 30, from.y + 30, { steps: 4 });
              await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 8 });
              await page.mouse.up();
              await page.waitForTimeout(500);
              if (!(await page.getByText(/^Movido para/).count().catch(() => 0)) && !mobile) out.push(`${where}: arrastar o cartão no quadro não muda o status.`);
              // se o arraste não aconteceu, o toque abre o registro: fecha
              if (await page.locator(".overlay-box").count()) await page.keyboard.press("Escape");
            }
          }
        }
        if (await wide()) out.push(`${where}: a tela com dados estoura para o lado.`);
      }
      for (const p of spec.pages ?? []) {
        const okNav = await timed(`abrir a tela ${p.label}`, LIMIT.nav, async () => {
          await go(`p-${p.key}`);
          await page.getByRole("heading", { level: 1, name: p.label }).waitFor({ timeout: 4000 });
        });
        if (!okNav) out.push(`Tela sob medida ${p.label} (${vp.width}px): não abre.`);
        else if (await page.getByText("Esta tela não carregou").count().catch(() => 0)) out.push(`Tela sob medida ${p.label} (${vp.width}px): quebrou ao abrir.`);
        else if (await wide()) out.push(`Tela sob medida ${p.label} (${vp.width}px): estoura para o lado.`);
      }
      // painel com exemplos (se houver) e busca rápida
      await go("painel").catch(() => {});
      const ex = page.getByRole("button", { name: /Ver com exemplos/ });
      if (await ex.count()) await ex.click().catch(() => {});
      await page.waitForTimeout(800);
      if (await wide()) out.push(`Em ${vp.width}px o painel com dados estoura para o lado.`);
      if (!mobile) {
        await page.keyboard.press("Control+k");
        if (!(await page.getByRole("dialog", { name: /Busca rápida/ }).count().catch(() => 0))) out.push("Ctrl+K não abre a busca rápida.");
        await page.keyboard.press("Escape").catch(() => {});
      }
      const long = await page.evaluate(() => window.__long ?? []).catch(() => []);
      const worst = Math.max(0, ...long);
      if (worst > LIMIT.longtask * (mobile ? 2 : 1)) out.push(`Travada de ${worst} ms (${vp.width}px): alguma tela bloqueia o navegador; o limite é ${LIMIT.longtask * (mobile ? 2 : 1)} ms.`);
      for (const m of errors.slice(0, 3)) out.push(`Erro no navegador (${vp.width}px): ${m.slice(0, 200)}`);
      await ctx.close();
    }
    await browser.close();
  } catch (err) {
    out.push(`Conferência do sistema não rodou: ${String(err?.message ?? err).slice(0, 200)}`);
  } finally {
    killTree(server);
  }
  return [...new Set(out)];
}

/** Conferência do sistema: se algo falhar, a Nexus ajusta a DESCRIÇÃO, não o código. */
async function engineAppGate(job, plan, res, fixes) {
  // tela sob medida que não compilou nem depois do conserto sai, e o sistema volta a compilar sem ela
  if (!res.ok && readApp()?.pages?.length) {
    let spec = readApp();
    for (const p of [...spec.pages]) spec = dropCustomPage(WORK, spec, p.key);
    event("info", "Uma tela sob medida não compilou: tirei ela e o sistema segue com o kit testado.");
    res = await fixLoop(job, "sem as telas sob medida");
    fixes.push(...res.fixes);
  }
  for (let round = 1; round <= 2 && res.ok; round++) {
    await stage(`conferência do sistema (${round})`);
    const issues = await appIssues();
    if (!issues.length) {
      event("test", "Conferência do sistema: entrou, cadastrou em todas as telas, celular e computador ok");
      if (job.systemStudy) {
        const diffs = await copyVisualCheck(job);
        if (diffs.length) event("info", `Comparação com o original: ${diffs.join(" · ")}`, { files: [".copia/original-1.jpg", ".copia/copia-1.jpg"] });
        else event("test", "Comparação com o original: fundo, cartões, destaque, menu, fonte e cantos iguais (medidos nos dois)");
      }
      return res;
    }
    // tela sob medida com defeito no navegador: sai (o kit testado continua); não gasta rodada da descrição
    const brokenPages = (readApp()?.pages ?? []).filter((p) => issues.some((x) => x.startsWith(`Tela sob medida ${p.label} `)));
    if (brokenPages.length) {
      let spec = readApp();
      for (const p of brokenPages) spec = dropCustomPage(WORK, spec, p.key);
      event("info", `Tirei ${brokenPages.map((p) => p.label).join(", ")}: falhou no navegador. O resto do sistema segue.`);
      res = await fixLoop(job, "sem a tela com defeito");
      fixes.push(...res.fixes);
      if (issues.every((x) => brokenPages.some((p) => x.startsWith(`Tela sob medida ${p.label} `)))) continue;
    }
    event("fix", `Conferência: ${issues.length} ponto(s); a Nexus ajusta a estrutura (rodada ${round})`, { code: issues.map((x) => `- ${x}`).join("\n").slice(0, 2000), path: "sistema" });
    const before = readApp();
    const { spec } = await makeApp({ brief: job.brief, plan, library: job.library, current: before, issues }, engineDeps(job));
    if (job.copyTheme) spec.theme = { ...spec.theme, ...job.copyTheme };
    // telas sob medida já escritas e testadas continuam (a descrição nova não apaga código pronto)
    spec.pages = (before?.pages ?? []).filter((p) => fs.existsSync(path.join(WORK, "src", "custom", `${p.component}.tsx`)));
    writeApp(WORK, spec);
    writeCustomRegistry(WORK, spec);
    res = await fixLoop(job, "pós-ajuste da estrutura");
    fixes.push(...res.fixes);
  }
  const left = res.ok ? await appIssues() : [];
  if (left.length) job.qualityLeft = true;
  if (left.length) event("info", `Ainda ficou fora do padrão: ${left.join(" · ").slice(0, 600)}`);
  return res;
}

// ---------- V41: modo livre (app, jogo, ferramenta…): desenho em peças, uma por vez, cada uma testada ----------
const readBlueprint = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(WORK, "nexus-desenho.json"), "utf8"));
  } catch {
    return null;
  }
};
const freeLearned = (job) => (job.components ?? []).filter((c) => c.target === "livre" && c.code);

/** Constrói peça por peça. Peça que não passa nos testes depois do conserto para a construção (as seguintes dependem dela). */
async function freeBuild(job, plan) {
  await stage("desenhando o projeto em peças");
  event("step", "A Nexus desenha o projeto em peças pequenas; cada peça vai ser escrita e testada antes da próxima");
  const { bp, errors } = await makeBlueprint({ brief: [job.brief, job.changes].filter(Boolean).join("\n\nAjustes pedidos:\n"), plan, library: job.library, learned: freeLearned(job) }, engineDeps(job));
  writeFreeBase(WORK, bp);
  event("file", `Desenho: ${bp.pieces.length} peças (${bp.pieces.map((p) => p.title).join(" → ")}) e ${bp.acceptance.length} roteiro(s) de uso${errors.length ? ` — a Nexus corrigiu ${errors.length} ponto(s)` : ""}`, {
    files: ["nexus-desenho.json"],
    path: "nexus-desenho.json",
    code: JSON.stringify({ pecas: bp.pieces.map((p) => ({ peca: p.title, arquivos: p.files, depende: p.depends })), roteiros: bp.acceptance.map((a) => a.name) }, null, 2).slice(0, 2500),
  });
  const fixes = [];
  for (const [i, piece] of bp.pieces.entries()) {
    await stage(`peça ${i + 1}/${bp.pieces.length}: ${piece.title}`);
    event("step", `Peça ${i + 1}/${bp.pieces.length}: ${piece.title}`);
    const similar = similarLearned(freeLearned(job), `${piece.title} ${piece.does}`);
    if (similar.length) event("info", `Partindo de peça(s) que a Nexus já aprendeu: ${similar.map((c) => c.name).join(", ")}`);
    let got = [];
    for (let t = 1; t <= 2 && !got.length; t++) {
      const files = await ask(job, pieceGuide(bp, piece, WORK, similar) + (t > 1 ? `\n\nA resposta anterior não trouxe os arquivos ${piece.files.join(", ")} no formato exigido. Devolva TODOS eles completos.` : ""), { strong: "claude" });
      got = files.filter((f) => piece.files.includes(f.path));
    }
    if (!got.length) throw new Error(`A IA não entregou a peça ${piece.title}.`);
    applyLive(got, piece.title);
    // cada peça: instala, compila e roda os testes ANTES de seguir
    const r = await fixLoop(job, `peça ${piece.title}`, { maxTries: 4 });
    fixes.push(...r.fixes);
    if (!r.ok) {
      event("fix", `A peça ${piece.title} não passou nos testes depois do conserto; parei aqui para não construir em cima de peça quebrada.`);
      return { bp, res: { ok: false, fixes, log: r.log } };
    }
    event("test", `Peça ${piece.title}: compilou${piece.test === "unit" ? " e passou nos testes dela" : ""}`);
    if (piece.id === "app") await publishPreview(job, "projeto montado");
  }
  return { bp, res: { ok: true, fixes } };
}

/** Usa o projeto como uma pessoa: roda os roteiros de uso no celular e no computador e mede travamento. */
export async function freeIssues(bp = readBlueprint()) {
  if (!bp) return ["nexus-desenho.json não existe."];
  const out = [];
  const port = 4300 + Math.floor(Math.random() * 600);
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: WORK, stdio: "ignore", detached: true });
  try {
    for (let i = 0; i < 30; i++) {
      if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      const mobile = vp.width < 800;
      for (const flow of bp.acceptance) {
        const ctx = await browser.newContext({ viewport: vp, hasTouch: mobile, isMobile: mobile });
        await ctx.addInitScript(() => {
          window.__long = [];
          try {
            new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true });
          } catch {}
        });
        const page = await ctx.newPage();
        if (mobile) await (await ctx.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 }).catch(() => {});
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" }).catch(() => {});
        await page.waitForTimeout(400);
        const where = `${flow.name} (${vp.width}px)`;
        const blank = await page.evaluate(() => (document.body.innerText || "").trim().length < 3 && !document.querySelector("canvas,svg,img")).catch(() => true);
        if (blank) out.push(`${where}: a tela abriu em branco.`);
        // clicável por texto: botão, link, ou qualquer coisa com o texto; por rótulo: aria-label/label
        const target = (s) =>
          s.label
            ? page.getByLabel(s.label, { exact: false }).or(page.locator(`[aria-label="${s.label.replace(/"/g, '\\"')}"]`)).first()
            : page.getByRole("button", { name: s.text }).or(page.getByRole("link", { name: s.text })).or(page.getByText(s.text, { exact: false })).first();
        for (const [j, s] of flow.steps.entries()) {
          const say = `${where}, passo ${j + 1} (${JSON.stringify(s)})`;
          try {
            if (s.do === "click") await target(s).click({ timeout: 4000 });
            else if (s.do === "fill") await target(s).fill(s.value, { timeout: 4000 });
            else if (s.do === "press") await page.keyboard.press(s.key);
            else if (s.do === "wait") await page.waitForTimeout(s.ms);
            else if (s.do === "expect") await page.getByText(s.text, { exact: false }).first().waitFor({ state: "visible", timeout: 4000 });
            else if (s.do === "expectNot") {
              await page.waitForTimeout(300);
              if (await page.getByText(s.text, { exact: false }).first().isVisible().catch(() => false)) throw new Error("o texto continua na tela");
            }
          } catch (e) {
            const seen = (await page.evaluate(() => document.body.innerText).catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
            out.push(`${say} falhou: ${String(e?.message ?? e).split("\n")[0].slice(0, 160)}. Na tela: "${seen}"`);
            break;
          }
        }
        if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2).catch(() => false)) out.push(`${where}: a tela estoura para o lado.`);
        const worst = Math.max(0, ...((await page.evaluate(() => window.__long ?? []).catch(() => [])) || []));
        if (worst > (mobile ? 800 : 400)) out.push(`${where}: travada de ${worst} ms (limite ${mobile ? 800 : 400} ms).`);
        for (const m of errors.slice(0, 2)) out.push(`${where}: erro no navegador: ${m.slice(0, 200)}`);
        await ctx.close();
      }
    }
    await browser.close();
  } catch (err) {
    out.push(`Conferência de uso não rodou: ${String(err?.message ?? err).slice(0, 200)}`);
  } finally {
    killTree(server);
  }
  return [...new Set(out)];
}

/** Roteiros de uso: o que falhar volta para a IA consertar com o passo exato e o que estava na tela. */
async function freeGate(job, res, fixes) {
  for (let round = 1; round <= 3 && res.ok; round++) {
    await stage(`usando o projeto como uma pessoa (${round})`);
    const issues = await freeIssues();
    if (!issues.length) {
      event("test", "Conferência de uso: todos os roteiros passaram no celular e no computador, sem travar");
      return res;
    }
    event("fix", `Conferência de uso: ${issues.length} ponto(s); corrigindo (rodada ${round})`, { code: issues.map((x) => `- ${x}`).join("\n").slice(0, 2000), path: "uso" });
    const bp = readBlueprint();
    const files = await ask(
      job,
      `${pickContext(WORK)}\n\nO projeto "${bp?.name}" compila, mas falhou ao ser USADO como uma pessoa usaria (roteiros do desenho, no celular 390px e no computador 1440px):\n- ${issues.join("\n- ")}\n\nRoteiros completos:\n${(bp?.acceptance ?? []).map((a) => `- ${a.name}: ${a.steps.map((s) => JSON.stringify(s)).join(" → ")}`).join("\n")}\n\nCorrija a causa (texto/rótulo que falta, botão que não responde, layout que estoura, erro, travada). Não mude os roteiros, não esconda nada, não remova funcionalidade. Devolva os arquivos alterados completos.`,
      { strong: round >= 2 ? "codex" : "claude" },
    );
    if (!applyLive(files, "Correção de uso").length) continue;
    res = await fixLoop(job, "pós-uso");
    fixes.push(...res.fixes);
  }
  const left = res.ok ? await freeIssues() : [];
  if (left.length) job.qualityLeft = true;
  if (left.length) event("info", `Ainda ficou fora do padrão: ${left.join(" · ").slice(0, 600)}`);
  return res;
}

/**
 * V47: antes de montar o site — (1) descobre qual imagem é a LOGO e lê o nome escrito nela (também entre as que
 * vieram como referência); (2) converte as fotos pesadas para WebP e atualiza o código do projeto anterior.
 */
/** V47: o que cada foto do cliente mostra (lido por uma IA que enxerga) + a regra de casar animação com a foto. */
function photoNotesText(job) {
  const notes = (job.photoNotes ?? []).filter((x) => x?.name && x?.says);
  if (!notes.length) return "";
  return [
    "O QUE CADA FOTO MOSTRA DE VERDADE (a animação tem que combinar com isto):",
    ...notes.map((x) => `- assets/${x.name}: ${x.says}`),
    "REGRAS DE IMAGEM E ANIMAÇÃO:",
    "- Só anime o que existe na foto (zoom lento, paralaxe suave, revelar com máscara, foco, troca suave entre fotos). Nunca invente objeto que a foto não tem nem desenhe por cima algo que não combina; escolha para cada cena a foto cujo conteúdo conta aquela parte da história.",
    "- Foto marcada como [palco] (espaço vazio de propósito): use como cenário — um produto de outra foto (recortado com máscara redonda/suave) SURGE nesse espaço (de partículas de farinha/açúcar, de foco, de luz), em 3D leve com CSS. Ela não vai solta numa grade de fotos.",
    "- Respeite a proporção da foto: moldura com aspect-ratio da própria foto (vertical fica vertical), object-fit: cover com pouco corte e object-position no assunto; nada esticado, nada torto, tudo alinhado na grade.",
    "- Nada de foto 'dançando' (girar, balançar, pular sem parar). Movimento é lento, ligado à rolagem e com fim; no celular, a foto ocupa a largura toda e a animação fica mais simples.",
    "- Cada foto aparece UMA vez no site.",
  ].join("\n");
}

/** V50: imagens criadas pela Nexus também ganham descrição (para cada seção usar a foto que combina com o texto). */
async function describeGenerated(job) {
  const files = (job.generated ?? []).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)).map((n) => path.join(WORK, "public", "assets", n)).filter((f) => fs.existsSync(f));
  if (!files.length) return;
  try {
    const thumbs = await thumbnails(files.slice(0, 8));
    if (!thumbs.length) return;
    const r = await api("POST", { op: "vision", prompt: LOGO_PROMPT(thumbs.length), images: thumbs.map((t) => ({ mime: t.mime, b64: t.b64 })) });
    const says = parsePhotoCaptions(r?.content, thumbs.length);
    job.photoNotes = [...(job.photoNotes ?? []), ...Object.entries(says).map(([i, t]) => ({ name: path.basename(thumbs[i].file), says: t }))];
  } catch {
    /* sem descrição: segue com os nomes */
  }
}

/** V47: ajuste de site do motor recebe o kit atual (correções de travamento/fotos chegam no projeto antigo). */
function refreshKit() {
  if (!usesEngine(WORK)) return 0;
  const from = path.join(HERE, "templates", "landing", "src", "kit");
  let n = 0;
  for (const f of fs.readdirSync(from)) {
    const src = path.join(from, f);
    if (f === "fx") {
      // V55: técnicas testadas sempre na versão mais nova (projetos antigos ganham a pasta)
      fs.cpSync(src, path.join(WORK, "src", "kit", "fx"), { recursive: true });
      n++;
      continue;
    }
    if (!fs.statSync(src).isFile()) continue; // a pasta custom/ (cenas do projeto) fica como está
    fs.copyFileSync(src, path.join(WORK, "src", "kit", f));
    n++;
  }
  return n;
}

async function prepareClientMedia(job) {
  if (job.base && refreshKit()) event("info", "Kit de seções atualizado para a versão mais nova (correções de rolagem e fotos).");
  const assetsDir = path.join(WORK, "public", "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  const refDir = path.join(WORK, ".refs");
  const refs = [];
  for (const name of (job.references ?? []).slice(0, 8)) {
    try {
      const bytes = await api("GET", null, `&asset=file&name=${encodeURIComponent(name)}`);
      fs.mkdirSync(refDir, { recursive: true });
      fs.writeFileSync(path.join(refDir, name), bytes);
      refs.push(name);
    } catch {
      /* referência que não baixa fica de fora */
    }
  }
  const files = [...(job.assets ?? []).map((n) => path.join(assetsDir, n)), ...refs.map((n) => path.join(refDir, n))].filter((f) => fs.existsSync(f) && /\.(png|jpe?g|webp)$/i.test(f));
  if (files.length) {
    try {
      const thumbs = await thumbnails(files.slice(0, 16));
      if (thumbs.length) {
        await stage("lendo a logo e as fotos do cliente");
        const r = await api("POST", { op: "vision", prompt: LOGO_PROMPT(thumbs.length), images: thumbs.map((t) => ({ mime: t.mime, b64: t.b64 })) });
        const found = parseLogoAnswer(r?.content, thumbs.length);
        const says = parsePhotoCaptions(r?.content, thumbs.length);
        job.photoNotes = Object.entries(says)
          .filter(([i]) => !thumbs[i].file.startsWith(refDir))
          .map(([i, t]) => ({ name: path.basename(thumbs[i].file), says: t }))
          .filter((x) => !found || x.name !== path.basename(thumbs[found.logoIndex].file));
        if (found) {
          const file = thumbs[found.logoIndex].file;
          const name = path.basename(file);
          if (file.startsWith(refDir)) {
            fs.copyFileSync(file, path.join(assetsDir, name));
            job.assets = [...(job.assets ?? []), name];
          }
          if (!job.logo) job.logo = name;
          if (found.name) job.brandName = found.name;
          event("info", `Logo do cliente: ${name}${found.name ? ` — nome da marca: "${found.name}"` : ""}. O site usa esse nome.`);
        }
      }
    } catch (e) {
      event("info", `Não consegui ler a logo agora (${String(e.message).slice(0, 80)}); sigo com o nome do pedido.`);
    }
  }
  fs.rmSync(refDir, { recursive: true, force: true });
  const map = await optimizeAssets(WORK, job.assets ?? [], { log: (m) => console.log(m) });
  if (Object.keys(map).length) {
    job.assets = (job.assets ?? []).map((n) => map[n] ?? n);
    job.photoNotes = (job.photoNotes ?? []).map((x) => ({ ...x, name: map[x.name] ?? x.name }));
    if (job.logo && map[job.logo]) job.logo = map[job.logo];
    const n = rewriteRefs(WORK, map);
    event("info", `${Object.keys(map).length} foto(s) convertida(s) para WebP leve (o site não trava ao rolar)${n ? `; ${n} arquivo(s) do projeto atualizados` : ""}.`);
  }
  setSiteRules({ brandName: job.brandName ?? "", logo: job.logo ?? "", facts: [job.brief, job.changes].filter(Boolean).join("\n"), foreign: job.study_names ?? [] });
}

/**
 * V55: ajuste pequeno (trocar texto, cor, número, link) edita o site.json direto, sem refazer direção,
 * roteiro e plano — rápido e quase sem gasto. Se o pedido mexe em estrutura, foto nova ou cena, segue o caminho normal.
 */
export function applyQuickEdits(spec, edits) {
  let n = 0;
  const list = (Array.isArray(edits) ? edits : []).filter((e) => typeof e?.find === "string" && e.find.length >= 2 && typeof e?.replace === "string").slice(0, 30);
  const walk = (o) => {
    if (typeof o === "string") {
      let v = o;
      for (const e of list) if (v.includes(e.find)) { v = v.split(e.find).join(e.replace); n++; }
      return v;
    }
    if (Array.isArray(o)) return o.map(walk);
    if (o && typeof o === "object") {
      for (const k of Object.keys(o)) if (k !== "type" && k !== "component" && k !== "id") o[k] = walk(o[k]);
      return o;
    }
    return o;
  };
  walk(spec);
  return n;
}
async function quickAdjust(job) {
  setAgent("Ajuste rápido");
  const spec = readSpec();
  if (!spec) return false;
  await stage("vendo se é ajuste rápido");
  const text = await askText(
    job,
    'Você decide se um pedido de ajuste num site pronto é PEQUENO: só trocar textos, números, cores (#hex do tema), links ou contatos que JÁ existem no site.json. Se for, devolva as trocas exatas. Se pedir seção nova, tirar/mover seção, foto nova, animação/cena, layout ou "melhorar/refazer", NÃO é pequeno. Responda SÓ JSON: {"small":true,"edits":[{"find":"trecho exato que existe hoje","replace":"novo"}]} ou {"small":false}',
    `Pedido de ajuste:\n${job.changes}\n\nsite.json atual:\n${JSON.stringify(spec).slice(0, 24000)}`,
    false,
  );
  const raw = parseJson(text);
  if (!raw?.small) return false;
  const n = applyQuickEdits(spec, raw.edits);
  if (!n) return false;
  writeSpec(WORK, spec);
  event("step", `Ajuste rápido: ${n} troca(s) direto no site, sem refazer direção, roteiro e plano`, { path: "src/content/site.json", code: JSON.stringify(raw.edits, null, 2).slice(0, 1500) });
  await publishPreview(job, "ajuste rápido");
  return true;
}

// ---------- V58: REMIX DE REFERÊNCIA ----------
/** Abre o código inteiro do site estudado (ZIP guardado ou baixando o site no ar) no lugar do modelo. */
async function remixLoad(job) {
  const r = job.remix;
  setAgent("Remix");
  await stage(`abrindo o código de ${r.name}`);
  event("step", `Remix: a Nexus parte do código INTEIRO de ${r.name} (animações e montagem ficam iguais) e troca só o conteúdo para este cliente`);
  const dir = path.join(path.dirname(WORK), "remix-src");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  try {
    if (r.zip) await unzipTo(await api("GET", null, `&asset=remix&ref=${r.id}`), dir);
    else if (r.url) await mirrorSite(r.url, dir, { log: (m) => event("info", `Remix: ${m}`) });
    else throw new Error("o estudo não tem o código guardado");
    flattenRoot(dir);
    // V66: tira testes e arquivos com chave privada (PEM) da referência — a auditoria reprovava por "chave exposta"
    const stripped = stripSecretsAndTests(dir);
    if (stripped.length) event("info", `Remix: removi ${stripped.length} arquivo(s) de teste/segredo da referência (ex.: chave privada em teste) — não entram no site.`);
    const kind = makeStaticProject(dir);
    // ajuste de um projeto que já existia: o conteúdo dele vai junto para o novo visual
    job.remixOld = readSpec();
    fs.rmSync(WORK, { recursive: true, force: true });
    fs.cpSync(dir, WORK, { recursive: true });
    fs.rmSync(dir, { recursive: true, force: true });
    // V58.5: as cores de marca da referência são lidas ANTES de qualquer troca (a conferência compara com elas)
    job.remixed = { kind, name: r.name, url: r.url, contacts: collectContacts(WORK), palette: collectPalette(WORK).slice(0, 30) };
    event("file", `Remix: código de ${r.name} aberto (${kind === "static" ? "site estático" : "projeto Vite/React"})`, { files: walkTop(WORK) });
    return true;
  } catch (e) {
    event("info", `Não consegui abrir o código de ${r.name} (${String(e.message ?? e).slice(0, 160)}). Sigo do jeito normal (roteiro e cenas).`);
    return false;
  }
}
const walkTop = (dir) => fs.readdirSync(dir).filter((n) => !n.startsWith(".")).slice(0, 20);

/** Fotos do cliente ficam fora do site (em .cliente/); o remix copia cada uma por cima da imagem que faz o mesmo papel. */
async function remixClientFiles(job) {
  const dir = path.join(WORK, ".cliente");
  fs.mkdirSync(dir, { recursive: true });
  for (const name of job.assets ?? []) {
    try {
      fs.writeFileSync(path.join(dir, name), await api("GET", null, `&asset=file&name=${encodeURIComponent(name)}`));
    } catch {
      /* foto indisponível: segue */
    }
  }
}

const refTokens = (job) => {
  const n = String(job.remixed?.name ?? "");
  const base = n.replace(/\.(site|com\.br|com|app|net|io|dev)$/i, "").replace(/[-_]+/g, " ").trim();
  const host = job.remixed?.url ? new URL(job.remixed.url).hostname.replace(/^www\./, "") : "";
  const parts = host.split(".").filter((p) => p.length >= 4 && !/^(site|com|www|app|net|vercel|netlify|github|lovable)$/i.test(p));
  // só o nome inteiro e o domínio (palavra solta do nome, como "forno", aparece em código e quebraria o site)
  return [...new Set([n, base, host, ...parts].filter((x) => x && x.length >= 4))];
};
/** Como o nome do site original APARECE para o visitante (Capitalizado, MAIÚSCULO, domínio). Palavra só em minúscula
 *  costuma ser código (classe, chave) e fica — trocar quebraria o site; ela não aparece na tela. */
const refVariants = (job) => {
  const out = new Set();
  for (const t of refTokens(job)) {
    if (/\./.test(t)) out.add(t);
    const cap = t.replace(/\b\w/g, (c) => c.toUpperCase());
    out.add(cap);
    out.add(t.toUpperCase());
    if (t !== t.toLowerCase()) out.add(t);
  }
  return [...out].filter((x) => x.length >= 4);
};
const clientWhats = (job) => {
  // V58.4: o 9 do celular fica no número ("11 93620-0449" → 5511936200449; antes saía 551136200449)
  const m = /(?:\+?55)?\s*\(?(\d{2})\)?\s*(9?\s?\d{4})[-\s]?(\d{4})/.exec(`${job.brief}\n${job.changes ?? ""}`);
  const d = m ? `${m[1]}${m[2].replace(/\s/g, "")}${m[3]}` : "";
  return d.length >= 10 ? `55${d}` : "";
};

/** Redator do remix: lê os textos e as imagens do site original e devolve o conteúdo do cliente novo. */
/** Fotógrafo: constrói (IA de imagem) ou busca (licença livre) cada imagem pedida, no tamanho da original. */
async function buildImages(job, toMake) {
  // V58.5 — Fotógrafo: sem foto do cliente para aquele papel, a imagem é CONSTRUÍDA (IA de imagem da Nexus)
  // e, se não der, buscada na internet só com licença livre (Openverse: CC0, domínio público ou CC BY com crédito)
  const sharp = (await import("sharp")).default;
  const credits = [];
  let nMade = 0;
  if (toMake.length) setAgent("Fotógrafo");
  for (const [img, v] of toMake) {
    const target = path.join(WORK, String(img).replace(/^\/+/, ""));
    if (!fs.existsSync(target) || !/\.(png|jpe?g|webp|avif)$/i.test(target)) continue;
    await stage(`construindo a imagem ${path.basename(target)}`);
    let bytes = null;
    let how = "";
    if (v.gerar) {
      try {
        const r = await api("POST", { op: "image", name: path.basename(target).replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40), prompt: String(v.gerar).slice(0, 800), kind: "image" });
        if (r?.base64) (bytes = Buffer.from(r.base64, "base64")), (how = "criada pela IA de imagem");
      } catch (e) {
        console.error("imagem:", e.message);
      }
    }
    if (!bytes && (v.busca || v.gerar)) {
      try {
        const q = encodeURIComponent(String(v.busca || v.gerar).split(/\s+/).slice(0, 5).join(" "));
        const res = await (await fetch(`https://api.openverse.org/v1/images/?q=${q}&license=cc0,pdm,by&page_size=12&mature=false`, { headers: { "User-Agent": "Nexus IA (site builder)" } })).json();
        const hit = (res?.results ?? []).find((x) => (x.width ?? 0) >= 600 && /^https?:/.test(x.url ?? ""));
        if (hit) {
          const got = await fetch(hit.url, { headers: { "User-Agent": "Nexus IA (site builder)" } });
          if (got.ok) {
            bytes = Buffer.from(await got.arrayBuffer());
            how = `foto livre (${String(hit.license).toUpperCase()})`;
            credits.push(`${path.basename(target)}: "${hit.title ?? "foto"}" — ${hit.creator ?? "autor desconhecido"} — licença ${String(hit.license).toUpperCase()} ${hit.license_version ?? ""} — ${hit.foreign_landing_url ?? hit.url}`);
          }
        }
      } catch (e) {
        console.error("busca de imagem:", e.message);
      }
    }
    if (!bytes) continue;
    try {
      const meta = await sharp(target).metadata();
      let p = sharp(bytes).resize({ width: meta.width ?? 1200, height: meta.height ?? undefined, fit: "cover" });
      const ext = path.extname(target).toLowerCase();
      p = ext === ".png" ? p.png() : ext === ".webp" ? p.webp({ quality: 82 }) : ext === ".avif" ? p.avif() : p.jpeg({ quality: 84 });
      fs.writeFileSync(target, await p.toBuffer());
      nMade++;
      event("image", `Imagem ${path.basename(target)} ${how}`, { files: [String(img)] });
    } catch {
      /* formato que não converteu: fica a original */
    }
  }
  if (credits.length) {
    const f = path.join(WORK, fs.existsSync(path.join(WORK, "public")) ? "public" : "", "creditos-imagens.txt");
    const old = fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").slice(1).filter(Boolean) : [];
    fs.writeFileSync(f, `Imagens de terceiros usadas neste site (licença livre):\n${[...old, ...credits].join("\n")}\n`);
  }
  return nMade;
}

async function remixContent(job, plan) {
  setAgent("Redator");
  await stage("trocando o conteúdo do remix");
  const texts = collectTexts(WORK);
  const images = collectImages(WORK).slice(0, 80);
  const photos = fs.existsSync(path.join(WORK, ".cliente")) ? fs.readdirSync(path.join(WORK, ".cliente")) : [];
  const brand = job.brandName || job.plan?.name || "";
  const ctx = [
    `CLIENTE NOVO:\n${job.brief}`,
    `Plano aprovado:\n${String(plan).slice(0, 3000)}`,
    brand ? `Nome da marca: ${brand}` : "",
    job.changes ? `O cliente pediu agora:\n${job.changes}` : "",
    job.remixOld ? `Conteúdo que o site do cliente já tinha (aproveite os textos dele):\n${JSON.stringify(job.remixOld).slice(0, 6000)}` : "",
    `Fotos do cliente: ${photos.length ? photos.join(", ") : "nenhuma"}`,
    `IMAGENS do site original:\n${images.join("\n") || "(nenhuma)"}`,
    `TEXTOS do site original (número: texto):\n${texts.map((t, i) => `${i}: ${t}`).join("\n")}`,
  ].filter(Boolean).join("\n\n");
  const lessons = [...CLIENT_LESSONS, ...(job.lessons ?? [])].slice(0, 12).map((l) => `- ${l}`).join("\n");
  let out = null;
  for (let i = 0; i < 2 && !out?.textos; i++) out = parseJson(await askText(job, `${REMIX_SYSTEM}\n\nLições:\n${lessons}`, ctx, "claude"));
  const textos = out?.textos && typeof out.textos === "object" ? out.textos : {};
  const pairs = Object.entries(textos)
    .map(([k, v]) => [texts[Number(k)], typeof v === "string" ? v : ""])
    .filter(([a]) => typeof a === "string");
  // nome e contatos do site original saem sempre (não depende da IA)
  if (brand) pairs.push(...refVariants(job).map((t) => [t, /^[A-Z0-9\s]+$/.test(t) && t.length > 3 ? brand.toUpperCase() : brand]));
  const wa = clientWhats(job);
  for (const n of job.remixed.contacts.wa ?? []) pairs.push([n, wa || ""]);
  for (const n of job.remixed.contacts.tel ?? []) if (n.length >= 8) pairs.push([n, wa ? wa.slice(2) : ""]);
  for (const m of job.remixed.contacts.mail ?? []) pairs.push([m, ""]);
  for (const ig of job.remixed.contacts.insta ?? []) pairs.push([`instagram.com/${ig}`, "instagram.com/"]);
  const nText = replaceEverywhere(WORK, pairs);
  const nColor = replaceColors(WORK, out?.cores);
  // imagens: a foto do cliente vai por cima da imagem que faz o mesmo papel (no mesmo formato, mesmo nome)
  let nImg = 0;
  const sharp = (await import("sharp")).default;
  const imgPlan = Object.entries(out?.imagens ?? {});
  // V72: COPIAR = manter as imagens ORIGINAIS do ZIP. Não gera nem busca imagem nova para trocar a original
  // (o cliente pediu a cópia fiel: mesmo carro, mesma animação). Só foto ENVIADA pelo cliente entra por cima
  // (caso string, logo abaixo). Antes, o "fotógrafo" trocava a foto original por uma gerada/buscada — e quando
  // o gerador estava fora (sem crédito/limite), a imagem sumia ou virava outra.
  const toMake = [];
  const nMade = 0;
  for (const [img, pick] of imgPlan.filter(([, v]) => typeof v === "string")) {
    const target = path.join(WORK, String(img).replace(/^\/+/, ""));
    const src = path.join(WORK, ".cliente", String(pick));
    if (!fs.existsSync(target) || !fs.existsSync(src) || !/\.(png|jpe?g|webp|avif)$/i.test(target)) continue;
    try {
      const meta = await sharp(target).metadata();
      let p = sharp(src).resize({ width: meta.width ?? 1600, height: meta.height ?? undefined, fit: "cover" });
      const ext = path.extname(target).toLowerCase();
      p = ext === ".png" ? p.png() : ext === ".webp" ? p.webp({ quality: 82 }) : ext === ".avif" ? p.avif() : p.jpeg({ quality: 84 });
      fs.writeFileSync(target, await p.toBuffer());
      nImg++;
    } catch {
      /* imagem que não deu para converter: fica a original */
    }
  }
  fs.rmSync(path.join(WORK, ".cliente"), { recursive: true, force: true });
  event("file", `Remix: ${nText} troca(s) de texto, ${nColor} de cor, ${nImg} foto(s) do cliente e ${nMade} imagem(ns) construída(s) no lugar das originais`, {
    path: "remix.json",
    code: JSON.stringify({ textos: pairs.slice(0, 60), cores: out?.cores ?? {}, imagens: out?.imagens ?? {} }, null, 2).slice(0, 2500),
  });
  if (!pairs.length || !Object.keys(textos).length) event("info", "A IA não devolveu os textos novos: o remix ficou só com nome e contatos trocados. Peça de novo quando houver IA com cota.");
}

/** V59.1 — Ajuste cirúrgico: num site pronto, a IA aponta SÓ as trocas do pedido (arquivo, trecho exato, novo
 *  trecho). Nada de refazer cópia, cores, fontes ou objeto. Imagem nova só nos arquivos que o pedido envolve. */
/** V59.3 — roda DENTRO da página: texto que sai da tela (com a conta da fonte máxima) e cabeçalho quebrado em duas linhas. */
export function layoutProbe() {
  const vw = document.documentElement.clientWidth;
  const out = [];
  // V63.0: links/textos escondidos de acessibilidade (pular para conteúdo, leitor de tela) não são overflow visível
  const skipSel = '[aria-hidden="true"],.track,.band,marquee,[class*="marquee"],[class*="ticker"],[class*="Marquee"],.skip,[class*="skip" i],[class*="sr-only" i],[class*="visually-hidden" i],[class*="visuallyhidden" i],[class*="screen-reader" i]';
  const scrolls = (e) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (/(auto|scroll)/.test(st.overflowX) && p.scrollWidth > p.clientWidth + 2) return true;
    }
    return false;
  };
  const seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const t = walk.currentNode;
    const txt = t.textContent.replace(/\s+/g, " ").trim();
    const el = t.parentElement;
    if (txt.length < 2 || !el || seen.has(el) || el.closest(skipSel) || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION|TITLE)$/.test(el.tagName)) continue;
    const r = document.createRange();
    r.selectNodeContents(t);
    const b = r.getBoundingClientRect();
    if (!b.width || b.bottom < 0 || b.top > innerHeight) continue;
    if (b.right <= vw + 2 && b.left >= -2) continue;
    // V63.0: texto INTEIRO fora da tela (link escondido posicionado em left:-9999px etc.) não é overflow visível
    if (b.right <= 2 || b.left >= vw - 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || Number(cs.opacity) < 0.35 || scrolls(el)) continue;
    seen.add(el);
    const fs = parseFloat(cs.fontSize);
    const edge = Math.max(12, Math.min(b.left > 0 ? b.left : 16, vw * 0.08));
    const avail = vw - 2 * edge;
    const max = Math.floor((fs * avail) / b.width);
    const tag = `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : ""}`;
    out.push(`Texto cortado em ${vw}px: "${txt.slice(0, 40)}" (<${tag}>) sai da tela — com fonte de ${Math.round(fs)}px ocupa ${Math.round(b.width)}px e só cabem ${Math.round(avail)}px. Fonte máxima ≈ ${max}px (${((max / vw) * 100).toFixed(1)}vw): calcule pelo texto mais longo (fonte ≤ largura útil ÷ largura do texto em em), sem esconder com overflow.`);
  }
  const h = document.querySelector("header");
  if (h) {
    const kids = [...h.children].filter((k) => { const st = getComputedStyle(k); const r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !/absolute|fixed/.test(st.position); });
    if (kids.length > 1) {
      const rs = kids.map((k) => k.getBoundingClientRect());
      if (Math.max(...rs.map((r) => r.top)) >= Math.min(...rs.map((r) => r.bottom)) - 2)
        out.push(`Cabeçalho quebrou em duas linhas em ${vw}px (a logo e os botões/ícones não cabem lado a lado): encolha a logo com clamp(), diminua o espaço entre os ícones e ponha white-space:nowrap na logo — não esconda os ícones.`);
    }
  }
  return out;
}

/** V59.3 — roda DENTRO da página: toca em cada botão e devolve os que respondem (mudam algo na página). */
export async function buttonsProbe() {
  const btns = [...document.querySelectorAll("button,[role=button]")].filter((b) => { const r = b.getBoundingClientRect(); const st = getComputedStyle(b); return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && !b.disabled; }).slice(0, 16);
  const alive = [];
  // estado visível da página (classes, aria, hidden/open, texto) — animação contínua mexe em style, não nisso
  const sig = () => [...document.querySelectorAll("body *")].map((e) => `${typeof e.className === "string" ? e.className : ""}|${e.getAttribute("aria-expanded") ?? ""}${e.getAttribute("aria-pressed") ?? ""}${e.hidden ? "h" : ""}${e.open ? "o" : ""}${e.checked ? "c" : ""}`).join(",") + document.body.innerText.length;
  for (const b of btns) {
    const key = b.id ? `#${b.id}` : `"${(b.getAttribute("aria-label") || b.textContent || b.className || "botão").trim().slice(0, 30)}"`;
    const s1 = sig();
    const y = scrollY;
    try { b.click(); } catch { /* botão que joga erro conta como morto */ }
    await new Promise((r) => setTimeout(r, 450));
    if (sig() !== s1 || scrollY !== y) alive.push(key);
  }
  return [...new Set(alive)];
}

/** V59.2 — seletores que o JavaScript do site usa (#id, .classe): apagar o elemento quebra o script inteiro. */
export function jsAnchors(texts) {
  const ids = new Set();
  for (const t of texts) {
    for (const m of t.matchAll(/(?:\$|\bq|querySelector(?:All)?|closest|matches)\(\s*['"`]([^'"`]{1,80})['"`]/g))
      for (const id of m[1].matchAll(/#([A-Za-z][\w-]*)/g)) ids.add(id[1]);
    for (const m of t.matchAll(/getElementById\(\s*['"`]([\w-]+)['"`]/g)) ids.add(m[1]);
  }
  return [...ids];
}

/** V59.2 — troca que some com um id usado pelo JavaScript (o script para e leva junto animações e o 3D). */
export function editDropsAnchor(e, anchors) {
  const has = (t, id) => new RegExp(`id\\s*=\\s*["']?${id.replace(/[-]/g, "\\-")}(?=["'\\s>])`).test(t);
  // V59.3: também o código que faz o elemento funcionar ($('#menu'), menu.onclick...) não pode sumir
  const refs = (t, id) => (t.match(new RegExp(`#${id.replace(/[-]/g, "\\-")}(?![\\w-])`, "g")) ?? []).length;
  return anchors.filter((id) => (has(e.find, id) && !has(e.replace, id)) || refs(e.replace, id) < refs(e.find, id));
}

/** V59.2 — aplica as trocas sobre o original; devolve o que entrou e o que não entrou (com o motivo). */
export function applyEdits(root, edits, anchors, original) {
  const now = new Map();
  let n = 0;
  const missed = [];
  for (const e of edits ?? []) {
    const f = String(e?.file ?? "").replace(/^\.?\//, "");
    const p = path.join(root, f);
    if (!f || !original.has(f) || typeof e.find !== "string" || typeof e.replace !== "string" || !e.find) { missed.push(`${f || "?"}: arquivo ou trecho inválido`); continue; }
    const dropped = editDropsAnchor(e, anchors);
    if (dropped.length) { missed.push(`${f}: a troca apagava #${dropped.join(", #")}, que o JavaScript usa (o script quebraria). Mantenha o elemento com o id; para esconder ponha style="display:none" nele`); continue; }
    const t = now.get(f) ?? original.get(f);
    const at = t.indexOf(e.find);
    if (at < 0) { missed.push(`${f}: trecho não existe: ${e.find.slice(0, 80)}`); continue; }
    if (t.indexOf(e.find, at + 1) >= 0) { missed.push(`${f}: trecho aparece mais de uma vez, mande um trecho maior e único: ${e.find.slice(0, 80)}`); continue; }
    now.set(f, t.slice(0, at) + e.replace + t.slice(at + e.find.length));
    n++;
  }
  for (const [f, t] of original) fs.writeFileSync(path.join(root, f), now.get(f) ?? t);
  return { n, missed };
}

/** V59.2 — abre o site estático no navegador (celular e computador, rolando) e devolve os erros de JavaScript. */
async function staticPageErrors(state = {}) {
  const out = "dist-chk";
  const dir = path.join(WORK, out);
  const b = await sh("node", ["static-build.mjs", "--outDir", out], { timeout: 120_000 });
  if (!b.ok) return [`não montou: ${b.out.slice(-200)}`];
  const http = await import("node:http");
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".ttf": "font/ttf", ".woff2": "font/woff2", ".glb": "model/gltf-binary" };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(String(req.url).split("?")[0]).replace(/^\/+/, "") || "index.html";
    const f = path.join(dir, rel);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": types[path.extname(f).toLowerCase()] ?? "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const errors = new Set();
  try {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    for (const vp of [{ width: 360, height: 780 }, { width: 411, height: 860 }, { width: 1440, height: 900 }]) {
      const ctx = await browser.newContext({ viewport: vp, isMobile: vp.width < 800, hasTouch: vp.width < 800 });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.add(e.message.slice(0, 200)));
      await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "load", timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(800);
      page.on("dialog", (d) => d.dismiss().catch(() => {}));
      const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
      for (let y = 0; y < Math.min(h, 20000); y += 900) {
        await page.evaluate((v) => window.scrollTo(0, v), y).catch(() => {});
        await page.waitForTimeout(40);
        // V59.3: texto cortado e cabeçalho quebrado contam como problema (só o que continua depois da animação de entrada)
        const a = await page.evaluate(layoutProbe).catch(() => []);
        if (a.length) {
          await page.waitForTimeout(500);
          const b = new Set(await page.evaluate(layoutProbe).catch(() => []));
          for (const x of a) if (b.has(x)) errors.add(x);
        }
      }
      if (vp.width < 800) {
        await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        state.alive = new Set([...(state.alive ?? []), ...(await page.evaluate(buttonsProbe).catch(() => []))]);
      }
      await ctx.close();
    }
    await browser.close();
  } catch (e) {
    console.error("conferência rápida:", e.message);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return [...errors];
}

async function surgicalAdjust(job, request = job.changes, opts = {}) {
  setAgent(opts.layout ? "Designer" : "Ajuste cirúrgico");
  await stage("achando no código só o que você pediu");
  await event("step", opts.layout ? "Designer: consertando a responsividade (texto cortado / cabeçalho quebrado) sem mexer no resto" : `Ajuste só do que foi pedido, em cima da versão anterior: "${String(request ?? "").slice(0, 160)}"`);
  const files = listFiles(WORK).filter((f) => /\.(html?|css|m?js|json|svg)$/i.test(f) && !/three\.module|\.min\.|node_modules|dist|package(-lock)?\.json|static-build/.test(f));
  const original = new Map(files.map((f) => [f, fs.readFileSync(path.join(WORK, f), "utf8")]));
  const anchors = jsAnchors([...original].filter(([f]) => /\.m?js$/i.test(f)).map(([, t]) => t).concat([...original].filter(([f]) => /\.html?$/i.test(f)).flatMap(([, t]) => [...t.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]))));
  const words = String(request ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  const score = (t) => words.reduce((n, w) => n + (t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(w) ? 1 : 0), 0);
  const withText = [...original].map(([f, t]) => ({ f, t })).sort((a, b) => score(b.t) - score(a.t) || a.t.length - b.t.length);
  let budget = 60_000;
  const shown = [];
  for (const x of withText) {
    if (budget <= 0) break;
    const part = x.t.slice(0, Math.min(x.t.length, budget));
    shown.push(`=== ${x.f} (${x.t.length} caracteres)${part.length < x.t.length ? " — cortado" : ""} ===\n${part}`);
    budget -= part.length;
  }
  // V59.3: a cor que a cena troca (ex.: --ink da caneta): elemento novo de destaque usa ela para mudar junto
  const themeVars = [...new Set([...original].filter(([fl]) => /\.(m?js|html?)$/i.test(fl)).flatMap(([, t]) => [...t.matchAll(/(?:documentElement|:root|body)[^;\n]{0,40}\.style\.setProperty\(\s*['"`](--[\w-]+)/g)].map((m) => m[1])))];
  const imgs = listFiles(WORK).filter((f) => /\.(png|jpe?g|webp|avif)$/i.test(f) && !/node_modules|dist/.test(f));
  const SYS = [
    "Você faz um AJUSTE CIRÚRGICO num site pronto: mude SÓ o que o dono pediu e mais NADA (nada de trocar cores, fontes, textos, layout ou animações que ele não citou).",
    "Para cada mudança devolva o arquivo, o trecho EXATO que existe hoje (copiado do código, único no arquivo) e o trecho novo.",
    `NUNCA apague nem renomeie elementos com estes ids, porque o JavaScript do site usa e o script inteiro (animações, 3D, menus) para de funcionar: #${anchors.join(", #") || "(nenhum)"}.`,
    "Para TIRAR algo que tem um desses ids (ex.: botão Menu): mantenha o elemento e o id e ponha style=\"display:none\" nele (o atributo hidden sozinho NÃO esconde quando o CSS do site define display). Para TROCAR um botão por ícones: mantenha o elemento com o id (pode ficar escondido) e adicione os ícones ao lado, ou ponha os ícones DENTRO dele.",
    themeVars.length
      ? `A COR DA CENA muda pelo JavaScript em ${themeVars.map((v) => `var(${v})`).join(", ")} (ex.: trocar a cor da caneta). Todo elemento NOVO de destaque (ícones, botões, bordas, sublinhados) usa color/background/fill ${themeVars.map((v) => `var(${v})`).join(" ou ")} para mudar junto — nunca cor fixa. Ícone SVG: fill="currentColor" e color:var(...) no link.`
      : "Elemento novo usa as variáveis de cor do site (var(--...)) que já existem no CSS, não cor fixa.",
    "Responsividade: título grande em vw tem que caber no texto MAIS LONGO: fonte ≤ largura útil ÷ largura do texto em em (meça: se 'ESCREVA' ocupa 4 em, em 411px com 20px de margem a fonte máxima é (411-40)/4 ≈ 92px ≈ 22vw). Cabeçalho no celular fica numa linha só: logo com clamp() e white-space:nowrap, ícones com espaço menor.",
    "NUNCA apague código JavaScript que faz um botão funcionar (onclick, addEventListener, toggle de menu). Botão escondido continua com o código.",
    "Ícones: use SVG inline (sem biblioteca externa) com aria-label; links que o dono não passou ficam com href=\"#\" e você avisa em 'fora'.",
    "Se o pedido envolver imagens (foto vazia, trocar foto), liste os arquivos de imagem e descreva a foto nova do negócio do cliente.",
    "Se não der para fazer algo do pedido, diga em 'fora'.",
    'Responda SÓ JSON: {"edits":[{"file":"caminho","find":"trecho exato atual","replace":"trecho novo"}],"imagens":{"caminho/da/imagem.webp":{"gerar":"prompt em inglês de foto realista","busca":"2 a 4 palavras em inglês"}},"fora":""}',
  ].join("\n");
  const ctx = `${opts.layout ? "CONSERTO DE RESPONSIVIDADE (pedido pela conferência, não pelo dono)" : "PEDIDO DO DONO"}:\n${request}\n\nNEGÓCIO:\n${String(job.brief ?? "").slice(0, 1200)}\n\nIMAGENS DO SITE:\n${imgs.slice(0, 80).join("\n")}\n\nCÓDIGO:\n${shown.join("\n\n")}`;

  await stage("conferindo o site antes do ajuste");
  const st0 = {};
  const before = new Set(await staticPageErrors(st0));
  const aliveBefore = st0.alive ?? new Set();
  const isLayout = (e) => /^(Texto cortado|Cabeçalho quebrou)/.test(e);
  // V59.2 — versão anterior já quebrada (ex.: um ajuste antigo apagou um id): a IA recebe o erro e o id que sumiu para consertar junto
  const html = [...original].filter(([f]) => /\.html?$/i.test(f)).map(([, t]) => t).join("\n");
  const lost = anchors.filter((id) => !new RegExp(`id\\s*=\\s*["']?${id}(?=["'\\s>])`).test(html) && !new RegExp(`id\\s*=\\s*['"\`]${id}['"\`]|\\.id\\s*=\\s*['"\`]${id}['"\`]`).test([...original].map(([, t]) => t).join("\n")));
  const jsBefore = [...before].filter((e) => !isLayout(e));
  const layoutBefore = [...before].filter(isLayout);
  const broken = (jsBefore.length || lost.length
    ? `\n\nO SITE JÁ ESTÁ QUEBRADO (um ajuste anterior estragou): ${jsBefore.map((e) => `erro de JavaScript: ${e}`).concat(lost.map((id) => `o JavaScript usa #${id} mas esse elemento sumiu do HTML`)).join(" · ")}. Isso faz animações e o 3D pararem. CONSERTE junto com o pedido: devolva cada elemento que sumiu com o mesmo id no lugar certo (pode ficar com style="display:none" se o dono pediu para tirar).`
    : "") + (layoutBefore.length ? `\n\nRESPONSIVIDADE MEDIDA NO NAVEGADOR (conserte${opts.layout ? "" : " junto, só CSS"}):\n${layoutBefore.join("\n")}` : "");
  if (jsBefore.length || lost.length) await event("info", `A versão anterior estava com erro no navegador${lost.length ? ` (sumiu #${lost.join(", #")})` : ""} — o ajuste conserta junto`);
  let out = null;
  let result = { n: 0, missed: [] };
  let newErrors = [];
  let feedback = "";
  for (let round = 0; round < 3; round++) {
    out = null;
    for (let i = 0; i < 2 && !out; i++) out = parseJson(await askText(job, SYS, ctx + broken + feedback, "claude"));
    if (!out) break;
    result = applyEdits(WORK, out.edits, anchors, original);
    const st1 = {};
    const after = result.n ? await staticPageErrors(st1) : [...before];
    const aliveAfter = result.n ? st1.alive ?? new Set() : aliveBefore;
    newErrors = after.filter((e) => !before.has(e)).concat([...aliveBefore].filter((k) => !aliveAfter.has(k)).map((k) => `o botão ${k} respondia antes e parou de responder (o código dele foi apagado ou quebrado)`));
    const still = after.filter((e) => before.has(e) && (opts.layout || !isLayout(e)));
    if (!newErrors.length && still.length && round < 2) newErrors = still.map((e) => `continua quebrado: ${e}`);
    if (!newErrors.length && !result.missed.length) break;
    await event("fix", `Ajuste cirúrgico, tentativa ${round + 1}: ${[...result.missed, ...newErrors.map((e) => `erro no navegador: ${e}`)].join(" · ").slice(0, 280)} — corrigindo`);
    feedback = `\n\nSUA TENTATIVA ANTERIOR (NÃO foi aplicada, o código acima é o original):\n${JSON.stringify(out.edits ?? []).slice(0, 6000)}\n\nPROBLEMAS:\n${[...result.missed, ...newErrors.map((e) => `Depois das trocas, no navegador: ${e}`)].join("\n")}\n\nRefaça TODAS as trocas (inclusive as que estavam certas) corrigindo esses problemas.`;
  }
  // sem ajuste limpo: o site volta exatamente para a versão anterior (nada quebrado vai para o dono)
  if (!out || newErrors.length) {
    applyEdits(WORK, [], anchors, original);
    const why = !out ? "a IA não devolveu as trocas" : `as trocas quebravam o site (${newErrors[0]})`;
    if (opts.layout) {
      await event("info", `Designer: não consegui consertar a responsividade sem quebrar nada (${why.slice(0, 160)}); o site ficou como estava`);
      return 0;
    }
    job.surgicalFailed = why;
    await event("fix", `Ajuste cirúrgico NÃO aplicado: ${job.surgicalFailed}. O site ficou exatamente como estava — peça de novo.`);
    return 0;
  }
  const toMake = Object.entries(out.imagens ?? {}).filter(([img, v]) => v && typeof v === "object" && fs.existsSync(path.join(WORK, String(img).replace(/^\/+/, "")))).slice(0, 12);
  const made = toMake.length ? await buildImages(job, toMake) : 0;
  setAgent(opts.layout ? "Designer" : "Ajuste cirúrgico");
  if (!result.n && !made && !opts.layout) job.surgicalFailed = `nenhuma troca entrou (${result.missed[0] ?? "a IA não achou onde mudar"})`;
  await event("file", `Ajuste cirúrgico: ${result.n} troca(s) no código${made ? ` e ${made} imagem(ns) nova(s)` : ""}${result.missed.length ? `; ${result.missed.length} não entrou(aram): ${result.missed[0].slice(0, 120)}` : ""} — sem erro no navegador, o resto do site ficou igual`, {
    path: "ajuste.json",
    code: JSON.stringify({ edits: (out.edits ?? []).slice(0, 20), imagens: out.imagens ?? {}, fora: out.fora ?? "" }, null, 2).slice(0, 2500),
  });
  if (out.fora) await event("info", `Não deu para fazer: ${String(out.fora).slice(0, 280)}`);
  return result.n + made;
}

/** V58.4 — Diretor de arte do remix: paleta e fontes do CLIENTE no lugar da identidade da referência. */
async function remixIdentity(job, plan) {
  setAgent("Diretor de arte");
  await stage("criando a identidade visual do cliente");
  const palette = collectPalette(WORK).slice(0, 30);
  const fonts = collectFonts(WORK);
  const ctx = [
    `CLIENTE NOVO:\n${job.brief}`,
    `Plano:\n${String(plan).slice(0, 2000)}`,
    job.changes ? `Pedido agora:\n${job.changes}` : "",
    `CORES do site original (cor · vezes que aparece · luminosidade 0-1):\n${palette.map((c) => `${c.color} · ${c.n}x · ${c.light}${isVivid(c.color) ? " · VIVA (cor de marca)" : ""}`).join("\n")}`,
    `FONTES do site original:\n${fonts.map((f) => `${f.family}: usada em ${f.uses.join(" | ").slice(0, 300)}`).join("\n") || "(nenhuma própria)"}`,
  ].filter(Boolean).join("\n\n");
  let out = null;
  for (let i = 0; i < 2 && !out?.cores; i++) out = parseJson(await askText(job, IDENTITY_SYSTEM, ctx, "claude"));
  if (!out?.cores) {
    event("info", "Diretor de arte: a IA não devolveu a paleta; o site ficou com as cores da referência. Peça de novo quando houver IA com cota.");
    return;
  }
  const nColor = replaceColors(WORK, out.cores);
  // variações de cor do produto (seletor): troca os valores antigos de cor viva pelas novas, na ordem
  let nFont = 0;
  for (const f of fonts) {
    const name = String(out.fontes?.[f.family] ?? "").trim();
    if (!name || !/^[\w\s-]{2,40}$/.test(name)) continue;
    try {
      // sem navegador moderno no cabeçalho o Google devolve TTF (o mesmo formato do arquivo que já está no site)
      const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, "+")}:wght@400;600;700&display=swap`, { headers: { "User-Agent": "Mozilla/4.0" } })).text();
      const url = /url\((https:[^)]+\.ttf)\)/.exec(css)?.[1];
      if (!url) continue;
      const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
      if (bytes.length < 5000) continue;
      fs.writeFileSync(f.file, bytes);
      nFont++;
    } catch {
      /* fonte que não baixou: fica a original */
    }
  }
  job.remixed.identity = out;
  event("file", `Identidade: ${out.conceito ?? "paleta e fontes do cliente"} — ${nColor} troca(s) de cor, ${nFont} fonte(s) nova(s)`, {
    path: "identidade.json",
    code: JSON.stringify({ cores: out.cores, fontes: out.fontes, variacoes: out.variacoes }, null, 2).slice(0, 2500),
  });
}

/** V58.4 — Modelador 3D: o objeto da referência (ex.: a caneta) vira o produto equivalente do cliente, mesmas peças e animações. */
async function remixModel(job, plan) {
  const files = listFiles(WORK).filter((f) => /\.m?js$/i.test(f) && !/three\.module|\.min\.|node_modules|dist/i.test(f));
  const target = files
    .map((f) => ({ f, t: fs.readFileSync(path.join(WORK, f), "utf8") }))
    .filter(({ t }) => t.length < 40_000 && /\b\w*Geometry\s*\(/.test(t) && /(Group|group)\s*\(/.test(t))
    .sort((a, b) => (b.t.match(/Geometry\s*\(/g) ?? []).length - (a.t.match(/Geometry\s*\(/g) ?? []).length)[0];
  if (!target) return;
  setAgent("Modelador 3D");
  await stage("redesenhando o objeto 3D para o produto do cliente");
  const groups = [...target.t.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*group\s*\(/g)].map((m) => m[1]);
  const ctx = [
    `CLIENTE NOVO:\n${job.brief}`,
    `Plano:\n${String(plan).slice(0, 1500)}`,
    job.remixed.identity ? `Identidade nova: ${JSON.stringify(job.remixed.identity).slice(0, 1200)}` : "",
    `Nome da marca: ${job.brandName || job.plan?.name || ""}`,
    `Grupos/peças que precisam continuar existindo: ${groups.join(", ") || "(os mesmos do arquivo)"}`,
    `=== FILE: ${target.f} ===\n${target.t}\n=== END ===`,
  ].filter(Boolean).join("\n\n");
  const got = await ask(job, `${MODEL3D_SYSTEM}\n\n${ctx}`, { strong: "claude", puter: true });
  const file = got.find((x) => x.path.replace(/^\.?\//, "") === target.f) ?? (got.length === 1 ? got[0] : null);
  const code = file?.content ?? "";
  const missing = groups.filter((g) => !new RegExp(`\\b${g}\\b`).test(code));
  const tmp = path.join(path.dirname(WORK), "modelo-check.mjs");
  fs.writeFileSync(tmp, code);
  const syntax = code ? await new Promise((ok) => execFile("node", ["--check", tmp], (err) => ok(!err))) : false;
  fs.rmSync(tmp, { force: true });
  if (!code || missing.length || !syntax || code.length < target.t.length * 0.5) {
    event("info", `Modelador 3D: não troquei o objeto (${!code ? "a IA não devolveu o arquivo" : !syntax ? "o código novo tinha erro" : missing.length ? `faltaram as peças ${missing.join(", ")}` : "o arquivo veio cortado"}); ficou o objeto da referência com as cores novas.`);
    return;
  }
  job.remixed.model = { file: target.f, before: target.t };
  fs.writeFileSync(path.join(WORK, target.f), code);
  event("file", `Modelador 3D: objeto redesenhado para o produto do cliente (${groups.length} peças mantidas)`, { path: target.f, code: code.slice(0, 2500) });
}

/** Conferência do remix: nada do site original pode sobrar, e a página tem que abrir sem erro. */
async function remixGate(job, res) {
  setAgent("Conferente");
  if (!res.ok) return res;
  await stage("conferindo o remix");
  // ajuste cirúrgico: a troca de nomes já foi feita na primeira versão; aqui só a página abrir certo importa
  const tokens = job.remixed.surgical ? [] : [...refVariants(job), ...(job.remixed.contacts.wa ?? []), ...(job.remixed.contacts.mail ?? [])];
  let left = tokens.length ? leftovers(WORK, tokens, undefined, true) : [];
  const brand = job.brandName || job.plan?.name;
  if (left.length && brand) {
    replaceEverywhere(WORK, refVariants(job).map((t) => [t, brand]));
    left = leftovers(WORK, tokens, undefined, true);
  }
  if (left.length) event("fix", `Ainda sobrou do site original: ${left.slice(0, 6).join("; ")}`, { code: left.join("\n"), path: "sobras" });
  else if (tokens.length) event("test", "Nada do site original sobrou (nome, domínio e contatos trocados)");
  // V58.4: a identidade da referência não pode continuar (cores vivas de marca que sobraram)
  const before = (job.remixed.palette ?? []).filter((c) => isVivid(c.color)).slice(0, 6).map((c) => c.color);
  const now = new Set(collectPalette(WORK).map((c) => c.color));
  const kept = before.filter((c) => now.has(c));
  if (before.length && kept.length) event("fix", `Ainda sobrou a cor de marca da referência: ${kept.join(", ")} (o Diretor de arte não trocou)`);
  else if (before.length) event("test", "Identidade trocada: nenhuma cor de marca da referência ficou");
  let issues = (await visualIssues(job)).filter((x) => /estoura|Erro|Recurso quebrado|não carregou|Texto cortado|Cabeçalho quebrou/i.test(x));
  // V59.3: texto cortado / cabeçalho quebrado num site estático → o Designer conserta com a conta da fonte, conferindo no navegador
  if (issues.some((x) => /Texto cortado|Cabeçalho quebrou|estoura/i.test(x)) && fs.existsSync(path.join(WORK, "static-build.mjs"))) {
    const fixed = await surgicalAdjust(job, `Conserte só a responsividade, sem mudar textos, cores nem animações:\n${issues.filter((x) => /Texto cortado|Cabeçalho quebrou|estoura/i.test(x)).slice(0, 8).join("\n")}`, { layout: true });
    setAgent("Conferente");
    // a conferência abre o build: monta de novo com o conserto antes de olhar
    if (fixed) await sh("node", ["static-build.mjs"], { timeout: 120_000 });
    if (fixed) issues = (await visualIssues(job)).filter((x) => /estoura|Erro|Recurso quebrado|não carregou|Texto cortado|Cabeçalho quebrou/i.test(x));
  }
  // objeto novo quebrou a página → volta o objeto da referência (já com as cores novas)
  if (job.remixed.model && issues.some((x) => /Erro/i.test(x))) {
    fs.writeFileSync(path.join(WORK, job.remixed.model.file), job.remixed.model.before);
    job.remixed.model = null;
    event("fix", "Modelador 3D: o objeto novo deu erro na página; voltei o objeto da referência para o site não quebrar");
    issues = (await visualIssues(job)).filter((x) => /estoura|Erro|Recurso quebrado|não carregou|Texto cortado|Cabeçalho quebrou/i.test(x));
  }
  if (issues.some((x) => /Erro no navegador|Recurso quebrado|não carregou/i.test(x))) {
    job.qualityLeft = true;
    event("fix", `Conferência no navegador: a cópia abriu com defeito — ${issues.slice(0, 5).join(" · ").slice(0, 650)}`);
  } else if (issues.length) event("info", `Conferência no navegador: ${issues.slice(0, 5).join(" · ").slice(0, 700)}`);
  else event("test", "Abriu no navegador sem erro, sem recurso quebrado, sem texto cortado e sem estourar para o lado (celular e computador)");
  return res;
}

/** V59.8 — app Android do projeto entregue: APK grátis (e AAB + artes da loja quando houver a chave do dono). */
async function androidApp(job) {
  setAgent("App Android");
  const root = path.join(path.dirname(WORK), "android-app");
  fs.rmSync(root, { recursive: true, force: true });
  const src = path.join(root, "projeto"), app = path.join(root, "app");
  fs.mkdirSync(app, { recursive: true });
  await stage("abrindo o projeto");
  event("step", `Transformando ${job.name} em app Android (Capacitor: o mesmo código roda dentro do app)`);
  await unzipTo(await api("GET", null, "&asset=source"), src);
  await stage("montando a versão final do projeto");
  if (fs.existsSync(path.join(src, "package.json"))) {
    const i = await runIn("npm", ["install", "--no-audit", "--no-fund"], src);
    const b = i.ok ? await runIn("npm", ["run", "build"], src) : i;
    if (!b.ok) throw new Error(`o projeto não montou: ${b.out.slice(-300)}`);
  }
  const web = webDirOf(src);
  if (!web) throw new Error("o projeto não tem página inicial (index.html) para virar app");
  fs.cpSync(web, path.join(app, "www"), { recursive: true });
  fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: "app-android", private: true, dependencies: { "@capacitor/core": CAP_VERSION, "@capacitor/cli": CAP_VERSION, "@capacitor/android": CAP_VERSION } }, null, 2));
  fs.writeFileSync(path.join(app, "capacitor.config.json"), JSON.stringify({ appId: job.package, appName: String(job.name).replace(/&/g, "e").replace(/[<>"]/g, ""), webDir: "www", android: { allowMixedContent: false } }, null, 2));
  await stage("preparando o projeto Android");
  for (const [cmd, args] of [["npm", ["install", "--no-audit", "--no-fund"]], ["npx", ["cap", "add", "android"]], ["npx", ["cap", "sync", "android"]]]) {
    const r = await runIn(cmd, args, app);
    if (!r.ok) throw new Error(`${cmd} ${args.join(" ")} falhou: ${r.out.slice(-400)}`);
  }
  const accent = (() => { try { const t = fs.readFileSync(path.join(web, "index.html"), "utf8"); return /--accent\s*:\s*(#[0-9a-f]{6})/i.exec(t)?.[1] ?? "#6d5efc"; } catch { return "#6d5efc"; } })();
  const icon = await appIcon(web, job.name, accent);
  await writeIcons(path.join(app, "android"), icon);
  setVersion(path.join(app, "android"), Number(job.version) || 1);
  const env = { JAVA_HOME: process.env.JAVA_HOME_21_X64 || process.env.JAVA_HOME || "" };
  const gradle = path.join(app, "android", "gradlew");
  fs.chmodSync(gradle, 0o755);
  const outs = path.join(app, "android", "app", "build", "outputs");
  let apk = null, aab = null;
  if (job.signing) {
    await stage("gerando APK e AAB assinados (Play Store)");
    for (const v of [job.signing.storePassword, job.signing.keyPassword]) if (v) console.log(`::add-mask::${v}`);
    const ks = path.join(root, "chave.jks");
    fs.writeFileSync(ks, Buffer.from(job.signing.keystore, "base64"));
    const sign = [`-Pandroid.injected.signing.store.file=${ks}`, `-Pandroid.injected.signing.store.password=${job.signing.storePassword}`, `-Pandroid.injected.signing.key.alias=${job.signing.alias}`, `-Pandroid.injected.signing.key.password=${job.signing.keyPassword}`];
    const r = await runIn(gradle, ["assembleRelease", "bundleRelease", "--no-daemon", ...sign], path.join(app, "android"), env, 2_400_000);
    fs.rmSync(ks, { force: true });
    if (r.ok) { apk = path.join(outs, "apk", "release", "app-release.apk"); aab = path.join(outs, "bundle", "release", "app-release.aab"); }
    else event("info", `A assinatura da Play Store falhou (confira a chave e as senhas nos Secrets); sigo com o APK de teste. ${r.out.slice(-200)}`);
  }
  if (!apk || !fs.existsSync(apk)) {
    await stage("gerando o APK (grátis)");
    const r = await runIn(gradle, ["assembleDebug", "--no-daemon"], path.join(app, "android"), env, 2_400_000);
    if (!r.ok) throw new Error(`o Android não montou o APK: ${r.out.slice(-500)}`);
    apk = path.join(outs, "apk", "debug", "app-debug.apk");
  }
  if (!fs.existsSync(apk) || !(await apkHasSite(apk))) throw new Error("o APK saiu sem o projeto dentro");
  event("test", `APK conferido: ${Math.round(fs.statSync(apk).size / 1024 / 1024 * 10) / 10} MB, com o projeto dentro e o ícone do app${job.signing ? " (assinado com a sua chave)" : " (versão de teste, instala direto no celular)"}`);
  await stage("artes da Play Store");
  const loja = path.join(root, "loja");
  const st = await storeAssets(web, loja, { name: job.name, accent, icon, chromiumPath: process.env.CHROMIUM_PATH });
  const zipLoja = path.join(root, "loja.zip");
  if ((await runIn("zip", ["-qr", zipLoja, "."], loja)).ok) await api("PUT", fs.readFileSync(zipLoja), "&part=loja", { "Content-Type": "application/zip" });
  event("file", `Play Store: ícone 512, imagem de destaque, ${st.shots} print(s) de celular, textos e modelo de política de privacidade`);
  if (aab && fs.existsSync(aab)) await api("PUT", fs.readFileSync(aab), "&part=aab", { "Content-Type": "application/octet-stream" });
  await api("PUT", fs.readFileSync(apk), "&part=apk", { "Content-Type": "application/vnd.android.package-archive" });
  event("done", job.signing ? "Pronto: APK e AAB assinados para a Play Store" : "Pronto: APK para baixar e instalar");
  console.log("=== App Android pronto");
}

async function main() {
  const job = await api("GET");
  // V61.1: chave do Hugging Face vinda da Nexus (aba Provedores); escondida no log do GitHub
  if (job?.hf_token && !process.env.HF_TOKEN) {
    console.log(`::add-mask::${job.hf_token}`);
    process.env.HF_TOKEN = job.hf_token;
  }
  if (job) delete job.hf_token;
  if (job.kind === "app_android") return androidApp(job);
  console.log(`=== Projeto ${job.id} (${job.type}) ${job.base ? "a partir de projeto aprovado" : "a partir do modelo base"}`);
  fs.rmSync(WORK, { recursive: true, force: true });
  if (job.base) {
    await stage("abrindo projeto aprovado");
    await unzipTo(await api("GET", null, "&asset=base"), WORK);
  } else {
    // V59.6: jogo 3D de mundo aberto → motor de jogo da Nexus (as mecânicas vêm prontas e testadas)
    // jogo 3D: desligado até o visual de verdade (Godot + modelos reais) ser aprovado — nada de jogo de bonequinho
    const game3d = process.env.NEXUS_GAME3D === "1" && job.type === "livre" && wantsGame3D(`${job.brief ?? ""}\n${typeof job.plan === "string" ? job.plan : JSON.stringify(job.plan ?? "")}`);
    fs.cpSync(path.join(HERE, "templates", game3d ? "jogo3d" : job.type), WORK, { recursive: true });
  }
  // V58: "no estilo do X" → parte do código inteiro de X (o conteúdo é trocado depois)
  // V59.1: ajuste num site que já foi copiado → parte da VERSÃO ANTERIOR e muda só o que foi pedido
  // (antes: cada ajuste baixava a referência de novo e refazia textos, cores, fontes e o objeto 3D)
  // V62.5: num ajuste, se o dono pediu explicitamente pra copiar uma referência (job.remix),
  // o remix VENCE o ajuste simples — antes o ajuste ficava preso na "versão anterior" e ignorava a cópia.
  const staticBase = job.base && !job.remix && fs.existsSync(path.join(WORK, "static-build.mjs"));
  if (staticBase) job.remixed = { kind: "static", name: "versão anterior", url: "", contacts: [], palette: [], surgical: true };
  else if (job.remix && job.type === "sistema" && job.remix.url) job.systemCopy = job.remix; // V59.4: sistema → estuda as telas e remonta no motor
  else if (job.remix) await remixLoad(job);
  for (const name of job.remixed ? [] : (job.assets ?? [])) {
    const bytes = await api("GET", null, `&asset=file&name=${encodeURIComponent(name)}`);
    const dest = path.join(WORK, "public", "assets", name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
  }
  if (job.remixed && !job.remixed.surgical) await remixClientFiles(job);
  else if (job.type !== "livre") await prepareClientMedia(job);
  if (job.type !== "livre" && !job.remixed) ensureBrandIcons(job);
  event("step", job.base ? "Abrindo o projeto anterior para ajustar" : `Começando: ${job.plan?.name ?? "projeto"}`);
  if (job.studies?.length || job.library) event("info", `Aprendendo com: ${[...(job.studies ?? []).map((st) => st.name), ...(job.library ? ["documentos da Biblioteca"] : [])].join(", ")}`);
  const planImgs = job.images?.length ? job.images : job.plan?.images ?? [];
  if (!job.remixed && !job.base && planImgs.length && !job.assets?.length) {
    event("step", `Criando ${planImgs.length} mídia(s) com as ferramentas da Nexus${job.references?.length ? " (guiadas pelas suas fotos de referência)" : ""}`);
    job.generated = await generateImages(job);
    await describeGenerated(job);
  } else if (job.base && !job.assets?.length && planImgs.length && imagesNeeded(job)) {
    // V62.4: no AJUSTE também gera/busca imagem quando o dono pede (trocar/arrumar foto) ou quando o site está
    // sem nenhuma imagem — antes era preciso refazer o site todo só pra mexer numa foto.
    event("step", "Ajuste: gerando/buscando as imagens que você pediu ou que estavam faltando (gerador caído → foto livre da internet).");
    job.generated = await generateImages(job);
    await describeGenerated(job);
  } else if (!job.base && planImgs.length && job.assets?.length) {
    event("info", "Vou usar as fotos enviadas no site e pulei a geração de imagens para evitar substituí-las.");
  }
  const assetNote = job.assets?.length ? `\nFotos fornecidas pelo cliente para usar no site sem recriá-las, em public/assets/ (use com \`\${import.meta.env.BASE_URL}assets/nome\`): ${job.assets.join(", ")}. Use estas fotos como os elementos visuais solicitados; não gere imagens substitutas para elas.` : "";
  const plan = typeof job.plan === "string" ? job.plan : JSON.stringify(job.plan, null, 2);
  // V39: landing com o kit → a Nexus monta o site; o modelo só preenche o plano (JSON) e não escreve código
  const engine = job.type !== "sistema" && usesEngine(WORK);
  const quick = Boolean(engine && job.base && job.changes && job.mode !== "learn" && (await quickAdjust(job)));
  const remix = Boolean(job.remixed);
  if (remix && job.remixed.surgical) await surgicalAdjust(job);
  else if (remix) {
    await remixContent(job, plan);
    // V58.4: a cara do cliente (cores, fontes) e o objeto dele no lugar do da referência
    await remixIdentity(job, plan);
    await remixModel(job, plan);
  }
  if (job.type !== "livre" && !quick && !remix) await artDirection(job, plan);
  const appEngine = job.type === "sistema" && usesAppEngine(WORK);
  // Ajuste de sistema parte do projeto anterior (job.base): atualiza os arquivos-base do app
  // (roteador/boot/ErrorBoundary/spec) com a versão corrigida do modelo, para que correções
  // (basename em tempo real, rede de segurança contra tela branca) cheguem também aos projetos
  // JÁ existentes no ajuste seguinte. Não mexe em app.json, telas sob medida nem imagens.
  if (appEngine && job.base) {
    for (const rel of ["src/App.tsx", "src/main.tsx", "src/ErrorBoundary.tsx", "src/app/spec.ts"]) {
      const from = path.join(HERE, "templates", "sistema", rel);
      const to = path.join(WORK, rel);
      if (fs.existsSync(from)) {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
      }
    }
    event("info", "Atualizei o roteador e a base do app com as correções mais recentes (tela em branco não acontece mais).");
  }
  const gameEngine = job.type === "livre" && !remix && usesGameEngine(WORK);
  const freeEngine = job.type === "livre" && !gameEngine && usesFreeEngine(WORK);
  let freeStart = null;
  if (freeEngine) freeStart = await freeBuild(job, plan);
  if (engine) {
    // V45: cenas que o projeto anterior já tinha continuam (ajuste não apaga a animação feita)
    if (job.base) for (const c of readSceneFiles(WORK)) if (!(job.components ?? []).some((x) => x.name === c.name)) job.components = [...(job.components ?? []), c];
    writeComponents(WORK, landingComponents(job));
    if (job.mode === "learn") await learnComponent(job);
    else if (!quick) await customScenes(job, plan);
  }
  if (engine && !quick) await engineSite(job, plan);
  if (appEngine) await engineApp(job, plan);
  if (gameEngine) await engineGame(job, plan);
  const steps = engine || appEngine || freeEngine || gameEngine || remix
    ? []
    : job.changes
    ? [{ title: "Ajustes pedidos", detail: job.changes }]
    : (job.plan?.steps ?? [{ title: "Construir", detail: job.brief }]);

  for (const [i, s] of steps.entries()) {
    await stage(`etapa ${i + 1}/${steps.length}: ${s.title}`);
    event("step", `Etapa ${i + 1}/${steps.length}: ${s.title}`);
    const files = await ask(
      job,
      `Pedido do cliente:\n${job.brief}\n\nPlano aprovado:\n${plan}${assetNote}\n\n${job.base ? "Este projeto partiu de um trabalho aprovado de outro cliente: troque TODO o conteúdo (nomes, textos, contatos, imagens) pelo deste pedido e mantenha só a qualidade e a estrutura.\n\n" : ""}${pickContext(WORK)}\n\nAgora faça a etapa ${i + 1} de ${steps.length}: ${s.title}\n${s.detail ?? ""}`,
      // divisão: Claude no visual/texto, Codex na lógica/dados
      { strong: s.who === "logic" ? "codex" : "claude" },
    );
    applyLive(files, s.title);
    console.log(`etapa ${i + 1}: ${files.length} arquivo(s)`);
    await publishPreview(job, `etapa ${i + 1}/${steps.length}`);
  }

  await stage("instalando e testando");
  // modo livre: cada peça já passou no próprio teste; aqui só confere o todo (e não reconstrói em cima de peça quebrada)
  let res = freeStart && !freeStart.res.ok ? freeStart.res : await fixLoop(job, "testes");
  let copyInfo = null;
  const fixes = [...res.fixes];

  // revisão de qualidade por outra IA (Gemini no Puter): compara com o plano e as skills e melhora
  // (no motor não tem código do modelo para revisar: a conferência ajusta o plano em engineGate)
  if (res.ok && !engine && !appEngine && !freeEngine && !remix) {
    await stage("revisão de qualidade");
    event("step", "Revisão de direção de arte");
    const files = await ask(
      job,
      `Pedido do cliente:\n${job.brief}\n\nPlano aprovado:\n${plan}\n\n${pickContext(WORK)}\n\n${job.changes ? `O cliente pediu neste ajuste:\n${job.changes}\nConfira se CADA item foi feito de verdade.\n\n` : ""}${job.skills_review ? `Como revisar (skill de code review):\n${String(job.skills_review).slice(0, 3200)}\n\n` : ""}Você é o revisor exigente de um estúdio premiado. Compare com a DIREÇÃO DE ARTE e o PADRÃO DE QUALIDADE: menu, ícones oficiais, telefone formatado, cena cinematográfica com ScrollTrigger, ritmo de seções, sem buracos vazios, português correto, celular. Refaça o que estiver genérico ou abaixo do nível. Se estiver tudo bom, devolva só o arquivo src/App.tsx sem mudanças.`,
      { strong: "claude" },
    );
    if (applyLive(files, "Revisão").length) {
      const again = await fixLoop(job, "pós-revisão");
      fixes.push(...again.fixes);
      res = again;
    }
  }

  if (engine && res.ok && projectScenes(job).length) res = await sceneGate(job, res, fixes);
  res = remix ? await remixGate(job, res) : quick ? res : engine ? await engineGate(job, plan, res, fixes) : appEngine ? await engineAppGate(job, plan, res, fixes) : gameEngine ? await gameGate(job, plan, res, fixes) : freeEngine ? await freeGate(job, res, fixes) : await qualityGate(job, res, fixes);

  if (res.ok && !job.base && !remix && job.fingerprint?.length) {
    const basePrints = printsOf(path.join(HERE, "templates", job.type));
    let c = copyCheck(WORK, job.fingerprint, basePrints);
    console.log(`trava contra cópia: ${c.same}/${c.total} linhas iguais às referências`);
    // V55: sem trava — a Nexus PODE aprender o código das referências estudadas (estilo e montagem);
    // o que ela não pode levar são as INFORMAÇÕES delas (nomes, textos, contatos), e isso a Nexus tira no site.json.
    if (c.same) event("info", `Código aprendido das referências: ${Math.round(c.ratio * 100)}% das linhas seguem a montagem estudada (textos e dados são só deste cliente).`);
    copyInfo = { same: c.same, total: c.total, ratio: Math.round(c.ratio * 1000) / 10 };
  }

  setAgent("Segurança");
  await stage("auditoria de segurança");
  event("step", "Auditoria de segurança");
  let auditResult = await audit();
  const grave = (auditResult?.findings ?? []).filter((f) => ["critica", "alta"].includes(f.severity) && f.confirmed);
  let securityFailure = "";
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
      auditResult = await audit();
      const remaining = (auditResult.findings ?? []).filter((f) => ["critica", "alta"].includes(f.severity) && f.confirmed);
      if (remaining.length) securityFailure = `A auditoria ainda encontrou ${remaining.length} problema(s) crítico(s) ou alto(s) confirmado(s).`;
    } else {
      securityFailure = "A Nexus não retornou uma correção aplicável para os achados críticos ou altos confirmados.";
    }
  }
  if (auditResult) await api("POST", { op: "audit", ...auditResult, copy: copyInfo }).catch((e) => console.error(e.message));
  if (securityFailure) {
    res = { ok: false, fixes, log: securityFailure };
    event("fix", securityFailure);
  }

  if (res.ok) {
    await stage("tirando prints");
    try {
      for (const s of await screenshots(job)) await api("PUT", new Uint8Array(s.png), `&part=shot-${s.name}`, { "Content-Type": "image/png" });
    } catch (e) {
      console.error("prints:", e.message);
    }
  }

  // Se o build compilou mas a auditoria visual reprovou, mantenha a versão disponível
  // para inspeção do usuário. Só bloqueia a prévia quando a compilação em si falhou.
  if (res.ok || res.qualityRejected) {
    let preview = await publishPreview(job, "versão final");
    for (let attempt = 1; !preview.ok && res.ok && attempt <= 2; attempt++) {
      const error = preview.error || "Falha sem detalhe ao publicar a prévia.";
      await stage(`prévia: corrigindo (${attempt}/2)`);
      event("fix", `Erro encontrado na prévia; tentando corrigir (${attempt}/2)`, {
        code: error.slice(0, 1500),
        path: "prévia",
      });
      let touched = [];
      try {
        const focus = filesInLog(error, listFiles(WORK));
        const files = await ask(
          job,
          `${pickContext(WORK, focus)}\n\nA validação da prévia encontrou este erro:\n${error}\n\nCorrija a causa raiz dos recursos e caminhos da prévia. Não esconda a validação nem remova recursos que o projeto precisa. Devolva só os arquivos alterados completos.`,
          { strong: "codex" },
        );
        touched = applyLive(files, `Correção da prévia (${attempt})`);
      } catch (e) {
        event("info", `A correção automática da prévia não conseguiu consultar a Nexus: ${String(e?.message || e).slice(0, 180)}`);
      }
      if (!touched.length) {
        event("info", "A Nexus não retornou uma correção aplicável para o erro da prévia.");
        break;
      }
      const checked = await fixLoop(job, "pós-prévia");
      fixes.push(...checked.fixes);
      res = checked;
      if (!res.ok) break;
      preview = await publishPreview(job, `versão final (${attempt + 1})`);
    }
    if (!preview.ok && res.ok) {
      res = {
        ok: false,
        fixes,
        log: `A prévia final falhou após as tentativas de correção: ${preview.error || "sem detalhe"}`.slice(0, 4000),
      };
      event("fix", res.log);
    } else if (!preview.ok) {
      event("info", "A versão compilou, mas a prévia não pôde ser publicada; o projeto continua reprovado na qualidade.");
    }
  }

  if (fixes.length || (job.changes && !quick)) {
    await stage("aprendendo com os erros");
    try {
      const r = await api("POST", {
        op: "ai",
        messages: [
          {
            role: "system",
            content:
              'Transforme erros corrigidos E reclamações do cliente sobre qualidade (animação demais, foto errada, texto por cima, copiou outro site, ficou sem cinema…) em regras curtas para não repetir em projetos futuros. Troca de informação (texto, telefone, preço) NÃO é lição. Responda só JSON: {"lessons":["regra 1","regra 2"]} (no máximo 4, cada uma com até 200 caracteres, geral e não ligada a este cliente; lista vazia se não houver lição).',
          },
          { role: "user", content: `${job.changes ? `Pedido/reclamação do cliente neste ajuste:\n${String(job.changes).slice(0, 3000)}\n\n` : ""}Erros corrigidos:\n${JSON.stringify(fixes).slice(0, 10_000)}` },
        ],
      });
      const m = /\{[\s\S]*\}/.exec(r.content || "");
      const lessons = m ? JSON.parse(m[0]).lessons : [];
      if (Array.isArray(lessons) && lessons.length) await api("POST", { op: "lessons", lessons });
    } catch (e) {
      console.error("lições:", e.message);
    }
  }

  // aprende só com o que passou em TUDO (compilação, conferência no navegador, segurança, prévia)
  if (res.ok && !job.qualityLeft) await rememberComponents(job);
  else if (job.learning) event("info", `A peça ${job.learning.name} não passou em todos os testes e NÃO entrou no kit.`);

  if (!res.ok)
    fs.writeFileSync(
      path.join(WORK, "LEIA-ME-ERRO-DE-BUILD.md"),
      `# O projeto ainda não compila\n\nA Nexus tentou corrigir ${FIX_TRIES} vezes. Último erro:\n\n\`\`\`\n${(res.log || "").slice(-4000)}\n\`\`\`\n`,
    );
  if (job.surgicalFailed) await event("fix", `Atenção: o pedido NÃO foi feito (${job.surgicalFailed}). O site entregue é igual à versão anterior.`);
  event("done", res.ok ? (job.surgicalFailed ? "Concluído SEM a mudança pedida: o site continua igual à versão anterior" : "Pronto: compilou, passou nos testes e a prévia está no ar") : "REPROVADO: há erros de build, qualidade ou prévia. Não marcar como concluído.");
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

