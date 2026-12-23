// V47 — fotos do cliente tratadas antes do site nascer:
// 1) foto pesada (PNG de 2–3 MB) vira WebP leve no tamanho certo (era isso que travava a rolagem);
// 2) uma IA que enxerga diz qual imagem é a LOGO e o nome escrito nela (o site usa esse nome, não inventa);
// 3) a mesma foto não se repete pelo site enquanto houver foto sem uso.
import fs from "node:fs";
import path from "node:path";

const RASTER = /\.(png|jpe?g|webp|avif)$/i;
const TEXT_FILE = /\.(tsx?|jsx?|css|json|html|md)$/i;

async function loadSharp() {
  try {
    return (await import("sharp")).default;
  } catch {
    return null;
  }
}

/** Converte fotos pesadas para WebP (até 1800 px de largura). Devolve { nomeAntigo: nomeNovo }. */
export async function optimizeAssets(dir, names, { maxWidth = 1800, quality = 80, minBytes = 350_000, log = () => {} } = {}) {
  const sharp = await loadSharp();
  const map = {};
  if (!sharp) {
    log("sharp indisponível: fotos ficam como vieram");
    return map;
  }
  for (const name of names) {
    if (!RASTER.test(name)) continue;
    const file = path.join(dir, "public", "assets", name);
    if (!fs.existsSync(file)) continue;
    const size = fs.statSync(file).size;
    try {
      const img = sharp(file, { failOn: "none" });
      const meta = await img.metadata();
      if (size < minBytes && (meta.width ?? 0) <= maxWidth) continue;
      const out = name.replace(/\.[^.]+$/, "") + ".webp";
      const buf = await img.rotate().resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality, effort: 4 }).toBuffer();
      if (buf.length >= size) continue; // não ficou menor: mantém a original
      fs.writeFileSync(path.join(dir, "public", "assets", out), buf);
      if (out !== name) fs.rmSync(file);
      map[name] = out;
      log(`${name}: ${Math.round(size / 1024)} KB → ${out}: ${Math.round(buf.length / 1024)} KB`);
    } catch (e) {
      log(`não consegui otimizar ${name}: ${e.message}`);
    }
  }
  return map;
}

/** Troca os nomes antigos pelos novos em todo o código e no site.json (projeto anterior continua funcionando). */
export function rewriteRefs(dir, map) {
  const pairs = Object.entries(map).filter(([a, b]) => a !== b);
  if (!pairs.length) return 0;
  let changed = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "dist" || e.name.startsWith(".")) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (TEXT_FILE.test(e.name)) {
        const before = fs.readFileSync(p, "utf8");
        let after = before;
        for (const [a, b] of pairs) after = after.split(a).join(b);
        if (after !== before) (fs.writeFileSync(p, after), changed++);
      }
    }
  };
  for (const sub of ["src", "index.html"]) {
    const p = path.join(dir, sub);
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory()) walk(p);
    else {
      const before = fs.readFileSync(p, "utf8");
      let after = before;
      for (const [a, b] of pairs) after = after.split(a).join(b);
      if (after !== before) (fs.writeFileSync(p, after), changed++);
    }
  }
  return changed;
}

/** Miniaturas (JPEG 448 px) para a IA olhar sem mandar os arquivos pesados. */
export async function thumbnails(files) {
  const sharp = await loadSharp();
  if (!sharp) return [];
  const out = [];
  for (const f of files) {
    try {
      const buf = await sharp(f, { failOn: "none" }).rotate().resize({ width: 448, height: 448, fit: "inside" }).flatten({ background: "#ffffff" }).jpeg({ quality: 70 }).toBuffer();
      out.push({ file: f, mime: "image/jpeg", b64: buf.toString("base64") });
    } catch {
      /* imagem que não abre fica de fora */
    }
  }
  return out;
}

export const LOGO_PROMPT = (n) =>
  [
    `Você vai ver ${n} imagens numeradas de 1 a ${n}, na ordem.`,
    "Diga quais são LOGOTIPOS (marca gráfica, nome estilizado, símbolo sobre fundo liso) e quais são FOTOS (produto, ambiente, pessoas).",
    "Para cada logo, escreva EXATAMENTE o nome da marca como aparece escrito nela (respeite acentos e maiúsculas; não invente; se não der para ler, deixe vazio).",
    "Para cada foto, descreva em até 18 palavras o que ela MOSTRA de verdade (objeto principal, enquadramento, fundo, cor dominante, se é vertical ou horizontal).",
    'Marque "stage": true quando a foto tem um ESPAÇO VAZIO de propósito (ex.: prato/tábua/círculo vazio no centro, cercado de ingredientes) onde algo poderia aparecer.',
    'Responda só JSON: {"logos":[{"n":1,"name":"Nome Lido"}],"photos":[{"n":2,"says":"bolo de chocolate com morangos, vertical, fundo escuro","stage":false}]}',
  ].join("\n");

/** O que cada foto mostra (índice 0..n-1 → texto curto). */
export function parsePhotoCaptions(text, n) {
  const m = /\{[\s\S]*\}/.exec(String(text ?? ""));
  const out = {};
  if (!m) return out;
  try {
    for (const p of Array.isArray(JSON.parse(m[0]).photos) ? JSON.parse(m[0]).photos : [])
      if (Number.isInteger(p?.n) && p.n >= 1 && p.n <= n && typeof p.says === "string" && p.says.trim())
        out[p.n - 1] = `${p.says.replace(/\s+/g, " ").trim().slice(0, 160)}${p.stage === true ? " [ESPAÇO VAZIO DE PROPÓSITO: palco]" : ""}`;
  } catch {
    /* sem descrições */
  }
  return out;
}

/** Lê a resposta da IA. Devolve { logoIndex, name } (índices começando em 0) ou null. */
export function parseLogoAnswer(text, n) {
  const m = /\{[\s\S]*\}/.exec(String(text ?? ""));
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const logos = (Array.isArray(j.logos) ? j.logos : []).filter((l) => Number.isInteger(l?.n) && l.n >= 1 && l.n <= n);
    if (!logos.length) return null;
    const best = logos.find((l) => String(l.name ?? "").trim()) ?? logos[0];
    const name = String(best.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    return { logoIndex: best.n - 1, name: /[a-zà-ú]/i.test(name) ? name : "" };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Fotos sem repetição no site.json
// ---------------------------------------------------------------------------------------------
const base = (src) => String(src ?? "").split("?")[0].split("/").pop() ?? "";

/** Todos os lugares do site.json que mostram uma foto, na ordem da página. */
function mediaSlots(spec) {
  const slots = [];
  for (const s of spec.sections ?? []) {
    const push = (owner, key, list, i) => owner?.[key]?.src !== undefined && slots.push({ section: s, owner, key, list, i });
    if (s.type === "hero-layers") (push(s, "background"), push(s, "foreground"));
    if (s.type === "hero-split" || s.type === "split-media") push(s, "media");
    // V59: na imersão e na loja o produto aparece de propósito mais de uma vez (na cena e no card): não troca
    if (s.type === "immersion" || s.type === "shop") continue;
    for (const k of ["steps", "items"]) if (Array.isArray(s[k])) s[k].forEach((it, i) => push(it, "media", s[k], i));
  }
  return slots;
}

/** Foto citada com o nome antigo (bolo.png) depois de virar bolo.webp: aponta para o arquivo que existe. */
export function fixMissingMedia(spec, media) {
  const have = new Set(media);
  const byStem = new Map(media.map((n) => [n.replace(/\.[^.]+$/, ""), n]));
  let fixed = 0;
  const walk = (o) => {
    if (Array.isArray(o)) return o.map(walk);
    if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]));
    if (typeof o !== "string" || !/assets\/[\w.-]+\.(png|jpe?g|webp|avif)$/i.test(o)) return o;
    const name = base(o);
    if (have.has(name)) return o;
    const alt = byStem.get(name.replace(/\.[^.]+$/, ""));
    if (!alt) return o;
    fixed++;
    return o.slice(0, o.length - name.length) + alt;
  };
  spec.sections = walk(spec.sections);
  if (spec.brand?.logo) spec.brand.logo = walk(spec.brand.logo);
  return fixed;
}

/**
 * Cada foto aparece uma vez. Repetida: troca por uma foto do cliente ainda sem uso; acabaram as fotos:
 * tira o item repetido da galeria/história (se sobrarem pelo menos 2). A logo nunca vira foto de seção.
 */
export function dedupeSpecMedia(spec, media, logo) {
  if (!spec?.sections) return { spec, changes: 0 };
  const logoBase = base(logo);
  const pool = [...new Set(media.map(base))].filter((n) => n && n !== logoBase && RASTER.test(n));
  const prefix = (src) => String(src).slice(0, String(src).length - base(src).length) || "assets/";
  const used = new Set();
  let changes = 0;
  const drop = [];
  // 1º as cenas sob medida: fotos citadas como texto nas props ("assets/x.webp" ou ["assets/x.webp", …]).
  // A logo nunca vira foto de cena; repetida entre elas troca por uma sem uso.
  const nextFree = () => pool.find((n) => !used.has(n));
  const walkStrings = (o) => {
    if (Array.isArray(o)) return o.map(walkStrings);
    if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walkStrings(v)]));
    if (typeof o !== "string" || !RASTER.test(o) || !/assets\//.test(o)) return o;
    const cur = base(o);
    if (cur && !used.has(cur) && cur !== logoBase) return (used.add(cur), o);
    const free = nextFree();
    if (!free) return o;
    used.add(free);
    changes++;
    return o.slice(0, o.length - cur.length) + free;
  };
  for (const s of spec.sections) if (s.type === "custom" && s.props) s.props = walkStrings(s.props);
  for (const slot of mediaSlots(spec)) {
    const cur = base(slot.owner[slot.key].src);
    const isLogo = logoBase && cur === logoBase;
    if (cur && !used.has(cur) && !isLogo) {
      used.add(cur);
      continue;
    }
    const free = pool.find((n) => !used.has(n));
    if (free) {
      slot.owner[slot.key] = { ...slot.owner[slot.key], src: `${prefix(slot.owner[slot.key].src || "assets/x")}${free}` };
      used.add(free);
      changes++;
    } else if (slot.list && slot.list.length > 2 && /gallery/.test(slot.section.type)) drop.push(slot); // só galeria perde item; história e passos nunca perdem texto
  }
  for (const slot of drop.reverse()) {
    const i = slot.list.indexOf(slot.owner);
    if (i >= 0 && slot.list.length > 2) (slot.list.splice(i, 1), changes++);
  }
  return { spec, changes };
}

/** Nome lido da logo manda: troca o nome inventado pelo verdadeiro em todo o texto do site. */
export function forceBrandName(spec, name) {
  if (!spec?.brand || !name) return spec;
  const old = String(spec.brand.name ?? "").trim();
  spec.brand.name = name;
  if (old && old !== name && old.length >= 4) {
    // nome inteiro e também o "apelido" (primeira palavra marcante: "a Maison" → "a Doce Matinê")
    const first = old.split(/\s+/)[0];
    const nick = old.includes(" ") && first.length >= 5 && /^[A-ZÀ-Ú]/.test(first) && !name.includes(first) ? new RegExp(`(?<![\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "gu") : null;
    const one = (v) => {
      const a = v.split(old).join(name);
      return nick ? a.replace(nick, name) : a;
    };
    const swap = (v) => (typeof v === "string" ? one(v) : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
    spec.sections = swap(spec.sections);
    spec.seo = swap(spec.seo);
  }
  if (!String(spec.seo?.title ?? "").includes(name)) spec.seo = { ...spec.seo, title: `${name}${spec.brand.tagline ? ` | ${spec.brand.tagline}` : ""}`.slice(0, 70) };
  return spec;
}

/**
 * V52: tira horário e endereço que o cliente não deu (o plano proíbe inventar,
 * mas o modelo às vezes escreve "Terça a Domingo das 18h às 23h" do nada).
 */
const TIME = /\b\d{1,2}\s?(?:h(?:\d{2})?|:\d{2})\b/gi;
const STREET = /\b(rua|r\.|av\.?|avenida|alameda|travessa|estrada|rodovia|praça)\b|\b\d{2,5}\b/i;
function norm(s) {
  return String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
export function stripInventedFacts(spec, facts) {
  if (!spec || !facts) return [];
  const f = norm(facts);
  const removed = [];
  const timesOk = (v) => {
    const t = norm(v).match(TIME) ?? [];
    return t.every((x) => f.replace(/\s/g, "").includes(x.replace(/\s/g, "")));
  };
  const addrOk = (v) => {
    const a = norm(v);
    if (!STREET.test(a)) return true; // só cidade/bairro: ok
    const nums = a.match(/\b\d{2,5}\b/g) ?? [];
    const words = a.match(/\b(rua|av|avenida|alameda|travessa|estrada|rodovia|praca)\s+[a-z]+/g) ?? [];
    return nums.every((n) => f.includes(n)) && words.every((w) => f.includes(w));
  };
  const city = spec.brand?.city || "";
  const fixHours = (o, k) => {
    if (o?.[k] && !timesOk(o[k])) {
      removed.push(`horário "${o[k]}"`);
      o[k] = "";
    }
  };
  const fixAddr = (o, k) => {
    if (o?.[k] && !addrOk(o[k])) {
      removed.push(`endereço "${o[k]}"`);
      o[k] = city;
    }
  };
  fixHours(spec.contact, "hours");
  fixAddr(spec.contact, "address");
  for (const s of spec.sections ?? []) {
    fixHours(s, "hours");
    if (s.type === "location") fixAddr(s, "address");
  }
  return removed;
}

/**
 * V55: a Nexus pode aprender a MONTAGEM das referências, mas nunca levar as informações delas.
 * Nome de site/projeto estudado que aparecer no texto do site vira o nome da marca do cliente.
 */
export function stripForeignNames(spec, names, brand) {
  if (!spec || !names?.length || !brand) return 0;
  const clean = (n) => String(n).replace(/\.(site|com(\.br)?|app|net|io)$/i, "").replace(/[-_]+/g, " ").trim();
  const list = [...new Set(names.map(clean))].filter((n) => n.length >= 5 && n.toLowerCase() !== String(brand).toLowerCase());
  if (!list.length) return 0;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b(${list.map(esc).join("|")})\\b`, "gi");
  let n = 0;
  const walk = (o) => {
    if (typeof o === "string") return o.replace(re, () => (n++, brand));
    if (Array.isArray(o)) return o.map(walk);
    if (o && typeof o === "object") {
      for (const k of Object.keys(o)) if (k !== "src" && k !== "component" && k !== "type" && k !== "id") o[k] = walk(o[k]);
      return o;
    }
    return o;
  };
  walk(spec);
  return n;
}
