// V58 — REMIX DE REFERÊNCIA. "Faz no estilo do X": a construção parte do código INTEIRO do site estudado
// (animações, cinematografia e montagem ficam como estão, porque já funcionam) e só o CONTEÚDO muda:
// nome, textos, fotos, cores, contatos. Trocar texto no lugar até IA fraca faz bem.
import fs from "node:fs";
import path from "node:path";

const TEXT_EXT = /\.(html?|css|m?jsx?|tsx?|json|md|svg|txt)$/i;
const IMG_EXT = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const SKIP_DIR = /(^|\/)(node_modules|\.git|dist|dist-preview|\.vite|\.next|build)(\/|$)/;

export function walk(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rel = path.relative(base, full).split(path.sep).join("/");
    if (SKIP_DIR.test(rel)) continue;
    if (e.isDirectory()) out.push(...walk(full, base));
    else out.push(rel);
  }
  return out;
}

/** ZIP que vem com uma pasta por fora (site/…): sobe tudo um nível. Se tiver site/ e painel/, fica com o site. */
export function flattenRoot(dir) {
  const isDir = (n) => { try { return fs.statSync(path.join(dir, n)).isDirectory(); } catch { return false; } };
  // V68/V71: repo fullstack ou MONOREPO (ex.: raiz com package.json + lava-jato-frontend/ + lava-jato-backend/)
  // → acha a pasta que TEM o index.html (a entrada real do site). O vite build da prévia roda na raiz, então
  // o index.html PRECISA ficar na raiz — por isso descemos até ele, mesmo havendo um package.json de monorepo.
  const hasIndex = (n) => { try { return fs.readdirSync(path.join(dir, n)).some((x) => /^index\.html$/i.test(x)); } catch { return false; } };
  const isBack = (n) => /(^|[-_])(back(end)?|server|api|infra|deploy|docs?|tests?|functions|supabase)([-_]|$)/i.test(n);
  const isFront = (n) => /(^|[-_])(front(end)?|web|client|site|app|landing|www|public_html|ui)([-_]|$)/i.test(n);
  for (let i = 0; i < 5; i++) {
    const items = fs.readdirSync(dir).filter((n) => !n.startsWith(".") && n !== "__MACOSX");
    // V71: só para quando a ENTRADA (index.html) já está na raiz. Antes parava num package.json de monorepo
    // e deixava o index.html preso numa subpasta → vite build não achava (UNRESOLVED_ENTRY).
    if (items.some((n) => /^index\.html$/i.test(n))) return;
    const dirs = items.filter(isDir);
    if (!dirs.length) return;
    // V68: com várias pastas, escolhe a que contém o index.html, preferindo o front e descartando o backend.
    let pick;
    if (dirs.length === 1) pick = dirs[0];
    else {
      const withIndex = dirs.filter(hasIndex);
      pick = withIndex.find(isFront) || withIndex.find((n) => !isBack(n)) || withIndex[0]
          || dirs.find(isFront) || dirs.find((n) => /^(site|web|landing|www|public_html|frontend)$/i.test(n));
    }
    if (!pick || !isDir(pick)) return;
    const inner = path.join(dir, pick);
    const tmp = `${dir}__tmp`;
    fs.renameSync(inner, tmp);
    for (const n of fs.readdirSync(dir)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    for (const n of fs.readdirSync(tmp)) fs.renameSync(path.join(tmp, n), path.join(dir, n));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// V66 — a referência pode vir com backend/testes que guardam SEGREDO (ex.: chave PEM dentro de um
// *.test.js). Um site/landing não precisa disso, e a auditoria reprova por "chave privada exposta".
// Então, antes de construir, removemos arquivos de teste e qualquer arquivo com bloco de chave privada.
const SECRET_BLOCK = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/;
const TEST_FILE = /(^|\/)(tests?|__tests__|__mocks__|e2e|cypress|\.storybook)(\/|$)|\.(test|spec)\.[cm]?[jt]sx?$/i;
const SECRET_FILE = /(^|\/)\.env(\.|$)|\.(pem|key|p12|pfx)$|(^|\/)(service[-_]?account|credentials)[^/]*\.json$/i;
export function stripSecretsAndTests(dir) {
  const removed = [];
  for (const rel of walk(dir)) {
    const full = path.join(dir, rel);
    let drop = TEST_FILE.test(rel) || SECRET_FILE.test(rel);
    if (!drop && TEXT_EXT.test(rel)) {
      try { if (SECRET_BLOCK.test(fs.readFileSync(full, "utf8"))) drop = true; } catch { /* binário/ilegível: ignora */ }
    }
    if (drop) { try { fs.rmSync(full, { force: true }); removed.push(rel); } catch { /* já sumiu */ } }
  }
  return removed;
}

/**
 * Site estático (index.html + css + js, sem package.json) vira um projeto Vite que só copia os arquivos:
 * tudo vai para public/ (o Vite copia sem mexer) e o index.html fica na raiz. Assim a prévia e o ZIP funcionam igual.
 */
export const STATIC_BUILD = `import fs from "node:fs";
import path from "node:path";
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const base = arg("--base", "/");
const out = path.resolve(arg("--outDir", "dist"));
const root = process.cwd();
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const copy = (from, to) => {
  for (const n of fs.readdirSync(from)) {
    const a = path.join(from, n), b = path.join(to, n);
    if (fs.statSync(a).isDirectory()) { fs.mkdirSync(b, { recursive: true }); copy(a, b); } else fs.copyFileSync(a, b);
  }
};
if (fs.existsSync(path.join(root, "public"))) copy(path.join(root, "public"), out);
fs.copyFileSync(path.join(root, "index.html"), path.join(out, "index.html"));
const pre = base.replace(/\\/+$/, "");
if (pre && pre !== ".") {
  const files = [];
  const walk = (d, rel = "") => { for (const n of fs.readdirSync(d)) { const a = path.join(d, n); const r = rel + "/" + n; if (fs.statSync(a).isDirectory()) { files.push(r + "/"); walk(a, r); } else files.push(r); } };
  walk(out);
  const have = new Set(files);
  const re = /(["'\`(=,\\s])\\/(?!\\/)([^"'\`)\\s?#]*)/g;
  for (const f of files) {
    if (!/\\.(html?|css|m?js|json|svg|webmanifest)$/i.test(f)) continue;
    const p = path.join(out, f);
    const t = fs.readFileSync(p, "utf8");
    const n = t.replace(re, (all, q, rest) => {
      let r = rest; try { r = decodeURIComponent(rest); } catch {}
      return have.has("/" + r) || have.has("/" + r.replace(/\\/?$/, "/")) ? q + pre + "/" + rest : all;
    });
    if (n !== t) fs.writeFileSync(p, n);
  }
}
console.log("site estático copiado para", out);
`;

export function makeStaticProject(dir) {
  if (fs.existsSync(path.join(dir, "package.json"))) return "vite";
  if (!fs.existsSync(path.join(dir, "index.html"))) throw new Error("O código do site estudado não tem index.html nem package.json.");
  const pub = path.join(dir, "public");
  fs.mkdirSync(pub, { recursive: true });
  for (const n of fs.readdirSync(dir)) {
    if (n === "index.html" || n === "public") continue;
    fs.renameSync(path.join(dir, n), path.join(pub, n));
  }
  // V58.1: site estático NÃO passa pelo Vite (import map, "marker.js" etc. quebravam o Rollup).
  // Ele vai como está; só os caminhos "/arquivo" ganham o endereço da prévia.
  fs.writeFileSync(path.join(dir, "static-build.mjs"), STATIC_BUILD);
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "site", private: true, type: "module", scripts: { build: "node static-build.mjs" } }, null, 2),
  );
  return "static";
}

/** Baixa o site no ar (mesmo endereço): página, CSS, JS, imagens, fontes, modelos 3D e quadros citados no código. */
export async function mirrorSite(url, dir, options = {}) {
  const { maxFiles = 400, maxBytes = 90_000_000, log = () => {} } = options;
  const origin = new URL(url).origin;
  const seen = new Set();
  const queue = [new URL(url).toString()];
  let bytes = 0;
  let count = 0;
  const local = (u) => {
    const p = decodeURIComponent(new URL(u).pathname);
    return p.endsWith("/") ? `${p}index.html` : p;
  };
  const refsIn = (text, from) => {
    const out = new Set();
    const add = (r) => {
      if (!r || /^(data:|blob:|mailto:|tel:|javascript:|#)/i.test(r)) return;
      try {
        const u = new URL(r, from);
        if (u.origin === origin) out.add(u.origin + u.pathname);
      } catch {}
    };
    for (const m of text.matchAll(/(?:src|href|poster|data-src|data-bg)=["']([^"']+)["']/gi)) add(m[1]);
    for (const m of text.matchAll(/srcset=["']([^"']+)["']/gi)) for (const c of m[1].split(",")) add(c.trim().split(/\s+/)[0]);
    for (const m of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(m[1]);
    for (const m of text.matchAll(/["'`]((?:\.{0,2}\/)?[\w\-./]+\.(?:png|jpe?g|webp|gif|avif|svg|mp4|webm|glb|gltf|json|woff2?|ttf|otf|css|m?js|hdr|bin|ktx2))["'`]/gi)) add(m[1]);
    // quadros numerados montados no código (frame-001.webp … ) — pega o padrão e tenta a sequência
    for (const m of text.matchAll(/["'`]([\w\-./]*?)(\d{1,4})(\.(?:png|jpe?g|webp|avif))["'`]/gi)) {
      const width = m[2].length;
      for (let i = 0; i <= 200; i++) add(`${m[1]}${String(i).padStart(width, "0")}${m[3]}`);
    }
    // V58.3: nome montado no código com variável: `gallery-${i}.webp`, "gallery-" + i + ".webp"
    const seq = (pre, ext) => {
      for (let i = 0; i <= 60; i++) {
        add(`${pre}${i}${ext}`);
        for (const w of [2, 3]) add(`${pre}${String(i).padStart(w, "0")}${ext}`);
        if (pageUrl) try { const u = new URL(`${pre}${i}${ext}`, pageUrl); if (u.origin === origin) out.add(u.origin + u.pathname); } catch {}
      }
    };
    const EXT = "(\\.(?:png|jpe?g|webp|avif|gif|svg|glb|gltf))";
    for (const m of text.matchAll(new RegExp("`([\\w\\-./]*?)\\$\\{[^}]{1,40}\\}" + EXT + "`", "gi"))) seq(m[1], m[2]);
    for (const m of text.matchAll(new RegExp("[\"']([\\w\\-./]*?)[\"']\\s*\\+\\s*\\(?[\\w.$]+(?:\\s*[+]\\s*\\d+)?\\)?\\s*\\+\\s*[\"']" + EXT + "[\"']", "gi"))) seq(m[1], m[2]);
    return [...out];
  };
  const pageUrl = new URL(url).toString();
  while (queue.length && count < maxFiles && bytes < maxBytes) {
    const u = queue.shift();
    if (seen.has(u)) continue;
    seen.add(u);
    let r;
    try {
      r = await fetch(u, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Nexus IA remix)" } });
    } catch {
      continue;
    }
    if (!r.ok) continue;
    const buf = Buffer.from(await r.arrayBuffer());
    const rel = local(u).replace(/^\/+/, "") || "index.html";
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    bytes += buf.length;
    count++;
    const type = r.headers.get("content-type") || "";
    if (/html|css|javascript|json|svg/i.test(type) || TEXT_EXT.test(rel)) for (const ref of refsIn(buf.toString("utf8"), u)) if (!seen.has(ref)) queue.push(ref);
  }
  // V59.4: o que o código carrega rodando (jogo que monta "img/" + nome + ".png", fase em JSON, áudio, sprites):
  // abre a página no navegador, mexe (rola, aperta teclas, toca na tela) e baixa tudo do mesmo endereço que foi pedido
  if (options.browser !== false) {
    try {
      const { chromium } = await import("playwright-core");
      const exe = options.browser || process.env.CHROMIUM_PATH;
      const browser = await chromium.launch(exe ? { executablePath: exe } : {});
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const asked = new Set();
      page.on("request", (q) => { try { const x = new URL(q.url()); if (x.origin === origin) asked.add(x.origin + x.pathname); } catch {} });
      page.on("dialog", (d) => d.dismiss().catch(() => {}));
      await page.goto(pageUrl, { waitUntil: "networkidle", timeout: 30_000 }).catch(() => {});
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); }).catch(() => {});
      // V63.4: guarda o DOM JÁ RENDERIZADO (site dinâmico/SPA: o HTML cru vem vazio; o conteúdo só existe depois do JS)
      const rendered = await page.content().catch(() => null);
      await page.mouse.click(640, 400).catch(() => {});
      for (const k of ["Enter", "Space", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD"]) { await page.keyboard.down(k).catch(() => {}); await page.waitForTimeout(120); await page.keyboard.up(k).catch(() => {}); }
      await page.waitForTimeout(2500);
      await browser.close();
      // V63.4: salva a página JÁ RENDERIZADA no lugar do HTML cru (que, em SPA, vem sem conteúdo).
      // Tira o JS (snapshot estático, não re-renderiza nem chama o servidor original) e deixa os caminhos
      // do mesmo domínio como caminho absoluto (/assets/...), que o resto do pipeline já sabe tratar.
      if (rendered && rendered.length > 2000) {
        const toLocal = (r) => { try { const u = new URL(r, pageUrl); if (u.origin === origin) return decodeURIComponent(u.pathname) || "/"; } catch {} return r; };
        const html = rendered
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
          .replace(/\s(src|href|poster)=["']([^"']+)["']/gi, (m, a, u) => ` ${a}="${toLocal(u)}"`)
          .replace(/\ssrcset=["']([^"']+)["']/gi, (m, v) => ` srcset="${v.split(",").map((part) => { const seg = part.trim().split(/\s+/); seg[0] = toLocal(seg[0]); return seg.join(" "); }).join(", ")}"`)
          .replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (m, u) => `url(${toLocal(u)})`);
        fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
        log("salvei a página já renderizada (conteúdo real do site, não o HTML vazio do SPA)");
      }
      let extra = 0;
      for (const u of asked) {
        if (seen.has(u) || count >= maxFiles || bytes >= maxBytes) continue;
        seen.add(u);
        const r = await fetch(u, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Nexus IA remix)" } }).catch(() => null);
        if (!r?.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        const rel = local(u).replace(/^\/+/, "") || "index.html";
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), buf);
        bytes += buf.length;
        count++;
        extra++;
      }
      if (extra) log(`o navegador achou mais ${extra} arquivo(s) que o código carrega rodando (imagens, fases, sons)`);
    } catch (e) {
      log(`não consegui abrir no navegador para achar os arquivos carregados pelo código (${String(e.message ?? e).slice(0, 80)})`);
    }
  }
  log(`baixou ${count} arquivo(s) do site (${Math.round(bytes / 1024)} KB)`);
  return { count, bytes };
}

// ---------- o que é CONTEÚDO no código (texto que o visitante lê) ----------
const LETTERS = /[A-Za-zÀ-ÿ]/;
function looksLikeCode(s) {
  return /^[\w$.-]+$/.test(s) && !/\s/.test(s) && (/[a-z][A-Z]/.test(s) || /[_$.]/.test(s) || /^[a-z]+$/.test(s));
}
function isContent(s) {
  const t = s.trim();
  // palavra solta (sem espaço): só conta se for palavra de verdade (letras, sem número, no máximo a 1ª maiúscula)
  if (!/\s/.test(t) && !/^[A-ZÀ-Ý]?[a-zà-ÿ]{2,23}[!?.:]?$/.test(t) && !/^[A-ZÀ-Ý]{3,24}$/.test(t)) return false;
  if (t.length < 3 || t.length > 400 || !LETTERS.test(t)) return false;
  if (/^(https?:|\/|\.\/|#|var\(|rgba?\(|[\d.]+(px|rem|em|%|vh|vw|s|ms|deg)$)/i.test(t)) return false;
  if (/[{};<>=]|=>|\(\)/.test(t)) return false;
  if (IMG_EXT.test(t) || /\.(css|js|mjs|json)$/i.test(t)) return false;
  if (looksLikeCode(t)) return false;
  // lista de classes CSS ("kit-btn kit-btn--small"), posições do ScrollTrigger ("top 85%"), molde com "…"
  const words = t.split(/\s+/);
  if (words.every((w) => /^[a-z0-9_.%-]+$/.test(w)) && words.some((w) => /[-_.%\d]/.test(w) || /^(top|bottom|center|left|right|start|end)$/.test(w))) return false;
  if (/^[a-z]/.test(t) && words.every((w) => /^[a-z]+$/.test(w)) && words.length <= 3) return false;
  if (t.includes("…") && (t.replace(/[^A-Za-zÀ-ÿ]/g, "").length < 12 || /[-_]{1,2}[a-z]/.test(t))) return false;
  if (/^[a-z0-9]+(,\s*[a-z0-9]+)+$/i.test(t)) return false; // seletor "h3, p"
  if (/\b(system-ui|sans-serif|serif|monospace|noopener|noreferrer)\b/.test(t)) return false;
  return /\s/.test(t) || /^[A-ZÀ-Ý]/.test(t);
}

/** Textos que o visitante lê (HTML e strings do JS/JSX), na ordem em que aparecem. */
export function collectTexts(dir, files = walk(dir)) {
  const found = new Map();
  const add = (s, file) => {
    const t = s.replace(/\s+/g, " ").trim();
    if (!isContent(t)) return;
    if (!found.has(t)) found.set(t, file);
  };
  // V58.4: texto que o CSS escreve na tela (content:"Traço & Papel …" no fundo de uma seção)
  for (const f of files.filter((x) => /\.(css|html?)$/i.test(x))) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of text.matchAll(/content\s*:\s*(["'])((?:(?!\1).){3,200})\1/g)) if (/[\p{L}]{3,}\s/u.test(m[2])) add(m[2], f);
  }
  for (const f of files.filter((x) => /\.(html?|m?jsx?|tsx?|json)$/i.test(x) && !/package(-lock)?\.json$|tsconfig|vite\.config|\.min\.js$/.test(x))) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    if (text.length > 600_000) continue;
    if (/\.html?$/i.test(f)) {
      const body = text.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
      for (const m of body.matchAll(/>([^<>]+)</g)) add(m[1], f);
      for (const m of text.matchAll(/(?:alt|title|aria-label|placeholder|content)=["']([^"']{3,300})["']/gi)) add(m[1], f);
    } else {
      // pacote compilado (React, GSAP… junto): só texto de gente, não mensagem de biblioteca
      const bundle = text.length > 60_000;
      const LIB = /\b(react|function|object|undefined|null|props|state|element|component|render|production|minified|attribute|children|xlink|aria|https?|webgl|shader|texture|buffer|canvas|context|instance|prototype|deprecated|warning|error|invalid|expected|argument|parameter|callback|promise|async|module|export|import|scrolltrigger|gsap|lenis|three|keydown|mousedown|focusout|delete|window|animation|the|not|into|with|than|takes|supported|eligible|properties)\b/i;
      const addJs = (x) => {
        if (bundle) {
          const t = x.trim();
          if (LIB.test(t) || /[#()[\]|{}=<>]/.test(t) || /\w\?[\w-]|\w\.\w+\s*[:;]/.test(t)) return;
          if (!/\s/.test(t) && !/[À-ÿ]/.test(t)) return;
          if (/^[^\p{L}\p{N}"'¡¿]/u.test(t) || /:$/.test(t) || /^in \S+\?$/.test(t) || /\w\.\w+\.\w+/.test(t)) return;
        }
        add(x, f);
      };
      // começando em CADA aspas (com lookahead): no código minificado o par de aspas pode "desalinhar"; o filtro de conteúdo tira o lixo
      for (const re of [/(?="((?:[^"\\\n]|\\.){3,400})")/g, /(?='((?:[^'\\\n]|\\.){3,400})')/g, /(?=`((?:[^`\\]|\\.){3,400})`)/g])
        for (const m of text.matchAll(re)) addJs(m[1].replace(/\$\{[^}]*\}/g, "…"));
      if (/\.(jsx|tsx)$/i.test(f)) for (const m of text.matchAll(/>([^<>{}]+)</g)) add(m[1], f);
    }
  }
  return [...found.keys()].slice(0, 450);
}

/** Imagens do site estudado (o que pode ser trocado pelas fotos do cliente).
 *  V88: antes pegava TODA imagem (inclusive lixo: pixel de rastreio, ícone, sprite, chrome da página),
 *  então vinha imagem errada. Agora corta os nomes de lixo e as raster muito pequenas por BYTES
 *  (conteúdo real é maior); SVG fica de fora do corte por bytes (um SVG pequeno ainda pode ser ilustração). */
export function collectImages(dir, files = walk(dir)) {
  return files.filter((f) => {
    if (!IMG_EXT.test(f)) return false;
    const base = path.basename(f);
    if (/(^|\/)(cliente|favicon)/i.test(f)) return false;
    if (/icon|logo-?small|sprite|pixel|spacer|1x1|tracking|beacon|placeholder|badge|flag-/i.test(base)) return false;
    if (/\.svg$/i.test(f)) return true;
    try { return fs.statSync(path.join(dir, f)).size >= 6000; } catch { return true; }
  });
}

/** Contatos do site estudado (WhatsApp, telefone, e-mail, Instagram) — nunca podem ficar no site do cliente. */
export function collectContacts(dir, files = walk(dir)) {
  const out = { wa: new Set(), tel: new Set(), mail: new Set(), insta: new Set() };
  for (const f of files.filter((x) => TEXT_EXT.test(x))) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of t.matchAll(/wa\.me\/(\d{8,15})/g)) out.wa.add(m[1]);
    for (const m of t.matchAll(/api\.whatsapp\.com\/send\?phone=(\d{8,15})/g)) out.wa.add(m[1]);
    for (const m of t.matchAll(/tel:\+?([\d\s-]{8,20})/g)) out.tel.add(m[1].replace(/\D/g, ""));
    for (const m of t.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) if (!/\.(png|jpe?g|webp|svg)$/i.test(m[0])) out.mail.add(m[0]);
    for (const m of t.matchAll(/instagram\.com\/([\w.]+)/g)) out.insta.add(m[1]);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

/** Troca exata nos arquivos de texto (dos mais longos para os mais curtos, para um não estragar o outro). */
export function replaceEverywhere(dir, pairs, files = walk(dir)) {
  const list = pairs.filter(([a, b]) => a && typeof b === "string" && a !== b).sort((x, y) => y[0].length - x[0].length);
  let n = 0;
  for (const f of files.filter((x) => TEXT_EXT.test(x) && !/package(-lock)?\.json$/.test(x))) {
    const p = path.join(dir, f);
    let t = fs.readFileSync(p, "utf8");
    const before = t;
    for (const [a, b] of list) {
      if (!t.includes(a)) continue;
      // só a palavra/frase inteira: "Forno" não pode virar parte de "FornoAbertura" (nome de componente no código)
      const re = new RegExp(`(?<![\\p{L}\\p{N}_$])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_$])`, "gu");
      t = t.replace(re, () => (n++, b));
      // V58.4: dentro de link codificado ("...projeto%20RISKO%20da...") o nome vem colado no %20
      const enc = new RegExp(`(?<=%[0-9A-Fa-f]{2})${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=%[0-9A-Fa-f]{2}|[&"'\\s]|$)`, "g");
      t = t.replace(enc, () => (n++, encodeURIComponent(b)));
    }
    if (t !== before) fs.writeFileSync(p, t);
  }
  return n;
}

/** Cores: #hex (3/6 dígitos) trocadas em todo o CSS/HTML/JS. */
export function replaceColors(dir, map, files = walk(dir)) {
  const pairs = Object.entries(map ?? {})
    .map(([a, b]) => [String(a).toLowerCase(), String(b)])
    .filter(([a, b]) => /^#[0-9a-f]{3,8}$/.test(a) && /^#[0-9a-f]{3,8}$/i.test(b));
  let n = 0;
  for (const f of files.filter((x) => /\.(css|html?|m?jsx?|tsx?|svg)$/i.test(x))) {
    const p = path.join(dir, f);
    let t = fs.readFileSync(p, "utf8");
    const before = t;
    for (const [a, b] of pairs) {
      const re = new RegExp(`${a}(?![0-9a-f])`, "gi");
      t = t.replace(re, () => (n++, b));
      // V58.4: cor dentro do código 3D (0xbeff12) também troca
      if (/^#[0-9a-f]{6}$/.test(a) && /^#[0-9a-f]{6}$/i.test(b)) t = t.replace(new RegExp(`0x${a.slice(1)}(?![0-9a-f])`, "gi"), () => (n++, `0x${b.slice(1)}`));
    }
    if (t !== before) fs.writeFileSync(p, t);
  }
  return n;
}

/** O que sobrou do site estudado (nome, domínio, contatos) — tem que ser zero antes de entregar. */
export function leftovers(dir, tokens, files = walk(dir), exact = false) {
  const hits = [];
  const list = tokens.filter((t) => t && t.length >= 4);
  for (const f of files.filter((x) => TEXT_EXT.test(x) && !/package(-lock)?\.json$/.test(x))) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    const low = t.toLowerCase();
    for (const k of list) {
      if (!(exact ? t.includes(k) : low.includes(k.toLowerCase()))) continue;
      // conferência exata = mesma regra da troca (palavra inteira); pedaço de nome no código não aparece na tela
      const ek = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (exact && !new RegExp(`(?<![\\p{L}\\p{N}_$])${ek}(?![\\p{L}\\p{N}_$])|(?<=%[0-9A-Fa-f]{2})${ek}(?=%[0-9A-Fa-f]{2}|[&"'\\s]|$)`, "u").test(t)) continue;
      hits.push(`${k} em ${f}`);
    }
  }
  return [...new Set(hits)].slice(0, 30);
}

export const REMIX_SYSTEM = [
  "Você adapta um site PRONTO e premiado para outro cliente. O código, as animações, a cinematografia e a montagem do site ficam EXATAMENTE como estão.",
  "Você só troca o CONTEÚDO: cada texto que o visitante lê vira o texto certo para o NOVO cliente (nome, chamadas, títulos, descrições, produtos, etapas, botões, perguntas, rodapé), no mesmo tamanho aproximado e no mesmo tom de cada lugar.",
  "Regras: nada do site original pode sobrar (nome, marca, produtos, frases, endereços, telefones, redes). Não invente preço, endereço, horário, avaliação ou número que o cliente não deu: troque por algo verdadeiro e genérico do negócio dele, ou deixe vazio (\"\").",
  "Textos de interface neutros (\"Menu\", \"Fechar\", \"Voltar ao início\", \"Anterior\", \"Próximo\") podem ficar iguais (não liste).",
  "Cores: proponha a nova paleta trocando as cores principais do site pelas do cliente (mesmo papel: fundo, texto, destaque).",
  "Imagens: para CADA imagem do site original que mostra produto, pessoa, lugar ou cena (galeria, cards, fotos), escolha a foto do cliente que faz o MESMO papel. Se o cliente NÃO mandou foto para aquele papel, a imagem tem que ser CONSTRUÍDA para o negócio dele: responda {\"gerar\":\"prompt em inglês de uma foto realista do produto/cena do cliente, no mesmo enquadramento e clima da original\",\"busca\":\"2 a 4 palavras em inglês para achar uma foto livre parecida\"}. Use \"manter\" só para textura/fundo neutro sem produto, e \"remover\" para o que não faz sentido.",
  'Responda SÓ JSON: {"textos":{"<número>":"novo texto"},"cores":{"#antiga":"#nova"},"imagens":{"<caminho da imagem original>":"<nome da foto do cliente>|manter|remover|{\"gerar\":\"...\",\"busca\":\"...\"}"}}',
].join("\n");


// ---------- V58.4: identidade visual do cliente no remix ----------

/** Cores do site (CSS/HTML/JS, inclusive 0xRRGGBB do 3D), da mais usada para a menos usada. */
export function collectPalette(dir, files = walk(dir)) {
  const count = new Map();
  for (const f of files.filter((x) => /\.(css|html?|m?jsx?|svg)$/i.test(x) && !/three\.module|\.min\.js$/i.test(x))) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of t.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/gi)) {
      const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
      const k = `#${m[1].toLowerCase()}`;
      count.set(k, (count.get(k) ?? 0) + 1);
      void h;
    }
    for (const m of t.matchAll(/0x([0-9a-f]{6})(?![0-9a-f])/gi)) {
      const k = `#${m[1].toLowerCase()}`;
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([color, n]) => ({ color, n, light: luminance(color) }));
}
export function luminance(hex) {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255);
  return Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * 100) / 100;
}
/** Cor "viva" (saturada) — é a cara da marca no site original (o verde-limão do risko). */
export function isVivid(hex) {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) > 90;
}

/** Fontes próprias do site (@font-face com arquivo local). */
export function collectFonts(dir, files = walk(dir)) {
  const out = [];
  for (const f of files.filter((x) => /\.(css|html?)$/i.test(x))) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of t.matchAll(/@font-face\s*{([^}]*)}/gi)) {
      const fam = /font-family\s*:\s*["']?([^;"'}]+)/i.exec(m[1])?.[1]?.trim();
      const src = /url\(\s*["']?([^"')]+)["']?\s*\)/i.exec(m[1])?.[1];
      if (!fam || !src || /^(https?:|data:)/i.test(src)) continue;
      // onde a fonte aparece (para o diretor saber o papel: título, destaque manuscrito, texto)
      const uses = (t.match(new RegExp(`[^{}]{0,40}{[^}]*\\b${fam.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b[^}]*}`, "g")) ?? []).slice(0, 4).map((u) => u.slice(0, 120));
      const file = path.join(path.dirname(path.join(dir, f)), src.replace(/^\//, ""));
      const alt = path.join(dir, "public", src.replace(/^\//, ""));
      out.push({ family: fam, src, file: fs.existsSync(file) ? file : fs.existsSync(alt) ? alt : null, uses });
    }
  }
  return out.filter((x) => x.file);
}

export const IDENTITY_SYSTEM = [
  "Você é o DIRETOR DE ARTE da Nexus. O site abaixo é a BASE técnica (montagem e animações ficam); a identidade visual dele é de OUTRA marca e precisa sair.",
  "Crie a identidade do CLIENTE NOVO: paleta e tipografia que combinem com o negócio dele (público, tom, tradição ou ousadia). Se o cliente pediu cores, use as dele.",
  "Cores: troque TODAS as cores de marca do site original (principalmente as vivas/saturadas e as de fundo) mantendo o PAPEL de cada uma (fundo escuro continua escuro, texto claro continua claro, destaque continua com contraste). Contraste mínimo de leitura 4.5:1 entre texto e fundo.",
  "Fontes: para cada fonte do site, escolha uma fonte do Google Fonts (nome exato) que faça o mesmo papel com a cara do cliente (título, destaque manuscrito, texto).",
  "Paleta do objeto/3D: diga também as cores de escolha do produto (variações), se o site tiver seletor de cor.",
  'Responda SÓ JSON: {"conceito":"1 frase da identidade","cores":{"#antiga":"#nova"},"fontes":{"familia-do-site":"Nome no Google Fonts"},"variacoes":{"Nome da cor":"#hex"}}',
].join("\n");

export const MODEL3D_SYSTEM = [
  "Você é o MODELADOR 3D da Nexus. Este arquivo monta, por código (Three.js), o OBJETO principal do site de referência e anima as peças dele.",
  "Redesenhe o objeto como o produto equivalente do CLIENTE NOVO (ex.: caneta → lápis para papelaria; caneta → bolo em camadas para confeitaria; caneta → máquina de corte para barbearia), com o MESMO número de peças e nos MESMOS grupos/variáveis, para as animações continuarem funcionando (abrir, separar, girar, trocar cor).",
  "Mantenha EXATAMENTE: imports, nomes de variáveis dos grupos, funções (setup, run, recolor etc.), a lógica de animação e de rolagem, e o tamanho total aproximado do objeto (mesmo comprimento e eixo).",
  "Mude só: geometrias, materiais, cores fixas e o desenho do rótulo/textura (nome e textos do CLIENTE, nunca da marca original).",
  "Devolva o arquivo INTEIRO no bloco === FILE: caminho === … === END ===.",
].join("\n");

/** Lógica de montagem dos melhores sites estudados — para os agentes se INSPIRAREM (e combinarem de outro jeito), não copiarem. */
export const DESIGN_LOGIC = [
  "LÓGICA DE DESIGN (aprendida dos sites premiados que a Nexus estudou; combine de um jeito NOVO para cada cliente):",
  "1. Objeto-herói que viaja: o produto do cliente nasce no topo e ACOMPANHA a rolagem, mudando de lugar, tamanho e ângulo entre as seções (a página inteira gira em torno dele).",
  "2. Vista explodida: o produto se separa em peças com nome (anatomia) quando a seção entra; um botão monta de novo. Serve para qualquer coisa: bolo em camadas, tênis, perfume, máquina, prato.",
  "3. Escolha de cor que pinta o site: escolher a variação do produto muda a cor de destaque da página inteira (CSS var) e do próprio objeto.",
  "4. De perto: close do detalhe do produto ao lado de perguntas abertas/fechadas (details) — técnica, material, como usar.",
  "5. Gesto do produto: uma assinatura desenhada (SVG com pathLength) que se escreve na rolagem, imitando o gesto do produto (traço, glacê, corte, pincelada).",
  "6. Ateliê interativo: o visitante USA o produto na página (desenhar, montar, testar sabor/cor) e pode salvar o resultado.",
  "7. Faixa infinita com pausa: frase da marca correndo, com botão de pausar (acessibilidade).",
  "8. Galeria em tambor 3D: fotos girando num cilindro, arrastar para girar, tocar para ampliar.",
  "9. Fechamento grande: frase da marca enorme + um CTA + voltar ao início.",
  "RACIOCÍNIO DE DESIGNER (V59.3): 1) todo elemento novo de destaque (ícone, botão, borda) usa a MESMA variável de cor que a cena troca (ex.: var(--ink) da caneta) — nada de cor fixa; 2) título grande em vw é calculado pelo texto mais longo: fonte ≤ largura útil ÷ largura do texto em em (trocou a palavra ou a fonte, recalcula); 3) no celular o cabeçalho fica numa linha: logo com clamp() e nowrap, ícones mais juntos; 4) nunca apague o JavaScript que faz um botão funcionar.",
  "Regras: o objeto e as cenas são do NEGÓCIO do cliente; cada site escolhe 4 a 6 dessas ideias e muda a ordem, o ritmo e o jeito de mostrar; reduz animação em prefers-reduced-motion; no celular o objeto encolhe e sai da frente do texto.",
].join("\n");
