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
  for (let i = 0; i < 3; i++) {
    const items = fs.readdirSync(dir).filter((n) => !n.startsWith(".") && n !== "__MACOSX");
    if (items.some((n) => /^(index\.html|package\.json)$/i.test(n))) return;
    const pick = items.length === 1 ? items[0] : items.find((n) => /^(site|web|landing|www|public_html|frontend)$/i.test(n));
    if (!pick || !fs.statSync(path.join(dir, pick)).isDirectory()) return;
    const inner = path.join(dir, pick);
    const tmp = `${dir}__tmp`;
    fs.renameSync(inner, tmp);
    for (const n of fs.readdirSync(dir)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    for (const n of fs.readdirSync(tmp)) fs.renameSync(path.join(tmp, n), path.join(dir, n));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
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
export async function mirrorSite(url, dir, { maxFiles = 400, maxBytes = 90_000_000, log = () => {} } = {}) {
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
    return [...out];
  };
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

/** Imagens do site estudado (o que pode ser trocado pelas fotos do cliente). */
export function collectImages(dir, files = walk(dir)) {
  return files.filter((f) => IMG_EXT.test(f) && !/(^|\/)(cliente|favicon)/i.test(f) && !/icon|logo-?small|sprite/i.test(path.basename(f)));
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
      if (exact && !new RegExp(`(?<![\\p{L}\\p{N}_$])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_$])`, "u").test(t)) continue;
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
  "Imagens: para cada imagem do site original que mostra o produto/serviço, escolha a foto do cliente que faz o MESMO papel (ou \"manter\" se for textura/fundo neutro, ou \"remover\").",
  'Responda SÓ JSON: {"textos":{"<número>":"novo texto"},"cores":{"#antiga":"#nova"},"imagens":{"<caminho da imagem original>":"<nome da foto do cliente>|manter|remover"}}',
].join("\n");
