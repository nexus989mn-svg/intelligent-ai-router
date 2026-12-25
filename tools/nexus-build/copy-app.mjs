// V59.4 — Cópia de SISTEMA pelo link. A Nexus abre o sistema no navegador, anda pelas telas abertas,
// guarda a estrutura de cada uma (menu, tabelas, formulários, números do painel) e MEDE o visual
// (cores, fonte, cantos, menu lateral ou no topo). O motor de sistema remonta com o banco próprio e esse visual.
// O servidor do original não é copiado (não dá): só o que aparece no navegador.
import fs from "node:fs";
import path from "node:path";

/** roda DENTRO da página: estrutura da tela */
export function screenProbe() {
  const txt = (e) => (e?.innerText ?? e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const labelOf = (el) => {
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return txt(l); }
    const wrap = el.closest("label"); if (wrap) return txt(wrap).replace(txt(el), "").trim();
    return el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.name || "";
  };
  const navRoots = [...document.querySelectorAll("nav, aside, [role=navigation], header")];
  const nav = [];
  for (const r of navRoots) for (const a of r.querySelectorAll("a, button")) {
    const t = txt(a);
    if (t && t.length < 40 && visible(a) && !nav.some((n) => n.text === t)) nav.push({ text: t, href: a.getAttribute("href") || "" });
  }
  const tables = [...document.querySelectorAll("table")].filter(visible).slice(0, 4).map((t) => ({
    headers: [...t.querySelectorAll("thead th, tr:first-child th")].map(txt).filter(Boolean).slice(0, 14),
    rows: [...t.querySelectorAll("tbody tr")].slice(0, 4).map((tr) => [...tr.querySelectorAll("td")].map(txt).slice(0, 14)),
  })).filter((t) => t.headers.length || t.rows.length);
  const forms = [];
  for (const el of document.querySelectorAll("input, select, textarea")) {
    if (!visible(el) || /^(hidden|submit|button|search|password|checkbox|radio)$/i.test(el.type || "")) continue;
    const label = labelOf(el).slice(0, 40);
    if (!label) continue;
    forms.push({ label, type: el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "longtext" : el.type || "text", options: el.tagName === "SELECT" ? [...el.options].map((o) => txt(o)).filter(Boolean).slice(0, 12) : undefined });
  }
  const kpis = [];
  for (const el of document.querySelectorAll("body *")) {
    if (el.children.length > 1 || !visible(el)) continue;
    const t = txt(el);
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs >= 22 && /^[R$€£\s]*[-+]?[\d.,]+\s*(%|mil|k|M)?$/.test(t)) {
      const box = el.parentElement;
      const label = txt(box).replace(t, "").trim().slice(0, 40);
      if (label && kpis.length < 8) kpis.push({ label, value: t });
    }
  }
  const links = [...document.querySelectorAll("a[href]")].map((a) => a.href).filter((h) => /^https?:/.test(h)).slice(0, 80);
  const title = txt(document.querySelector("h1")) || document.title;
  return { title: title.slice(0, 80), nav: nav.slice(0, 24), tables, forms: forms.slice(0, 24), kpis, links };
}

/** roda DENTRO da página: o visual medido (cores reais na tela, fonte, cantos, menu) */
export function tokenProbe() {
  const hex = (c) => {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || "");
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null;
    return "#" + [m[1], m[2], m[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("");
  };
  const bgAt = (el) => { for (let e = el; e; e = e.parentElement) { const h = hex(getComputedStyle(e).backgroundColor); if (h) return h; } return "#ffffff"; };
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const sat = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
  const count = (arr) => { const m = new Map(); for (const x of arr) if (x) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k); };
  // menu lateral: elemento alto e estreito colado na esquerda
  const side = [...document.querySelectorAll("aside, nav, [class*=sidebar], [class*=side]")].find((e) => { const r = e.getBoundingClientRect(); return visible(e) && r.left < 10 && r.height > innerHeight * 0.6 && r.width < innerWidth * 0.35 && r.width > 120; });
  // fundo: o elemento grande (mais da metade da tela) mais de dentro que tem cor própria — não o cartão
  const big = [document.documentElement, document.body, ...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width * Math.min(r.height, innerHeight) > innerWidth * innerHeight * 0.5 && hex(getComputedStyle(e).backgroundColor) && !(side && (side === e || side.contains(e))); });
  const bg = big.length ? hex(getComputedStyle(big[big.length - 1]).backgroundColor) : bgAt(document.body);
  const cards = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); if (r.width * r.height < 15000 || r.width > innerWidth * 0.9) return false; const s = getComputedStyle(e); return hex(s.backgroundColor) && hex(s.backgroundColor) !== bg && (parseFloat(s.borderTopLeftRadius) > 0 || s.boxShadow !== "none" || parseFloat(s.borderTopWidth) > 0) && !(side && side.contains(e)); });
  const surface = count(cards.map((e) => hex(getComputedStyle(e).backgroundColor)))[0] ?? bg;
  const text = hex(getComputedStyle(document.body).color) ?? "#111111";
  const muted = count([...document.querySelectorAll("th, label, small, .muted, [class*=muted], [class*=secondary]")].filter(visible).map((e) => hex(getComputedStyle(e).color)).filter((c) => c && c !== text))[0] ?? null;
  const line = count([...document.querySelectorAll("td, th, input, [class*=card], hr")].filter(visible).map((e) => { const s = getComputedStyle(e); return parseFloat(s.borderBottomWidth) > 0 ? hex(s.borderBottomColor) : null; }))[0] ?? null;
  const btns = [...document.querySelectorAll("button, a[class*=btn], [class*=button], [class*=primary], input[type=submit]")].filter(visible);
  const accent = count(btns.map((e) => hex(getComputedStyle(e).backgroundColor)).filter((h) => h && sat(h) > 0.35))[0]
    ?? count([...document.querySelectorAll("a")].filter(visible).map((e) => hex(getComputedStyle(e).color)).filter((h) => h && sat(h) > 0.35))[0] ?? null;
  const radii = [...btns, ...cards, ...document.querySelectorAll("input")].map((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius)).filter((v) => Number.isFinite(v) && v < 40).sort((a, b) => a - b);
  const radius = radii.length ? Math.round(radii[Math.floor(radii.length / 2)]) : 8;
  const font = (getComputedStyle(document.body).fontFamily || "").split(",")[0].replace(/["']/g, "").trim();
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const sideBg = side ? bgAt(side) : null;
  return { bg, surface, text, muted, line, accent, radius, font, layout: side ? "sidebar" : "topbar", mode: lum(bg) < 0.45 ? "dark" : "light", side: sideBg, sideText: side ? count([...side.querySelectorAll("a,button")].map((e) => hex(getComputedStyle(e).color)))[0] ?? hex(getComputedStyle(side).color) : null, dense: parseFloat(getComputedStyle(document.body).fontSize) < 15 };
}

const GENERIC_FONTS = /^(system-ui|-apple-system|blinkmacsystemfont|segoe ui|roboto|helvetica|arial|sans-serif|serif|ui-sans-serif)$/i;

/** visual medido → tema do motor de sistema (estilo sólido para não mexer nas cores com vidro/gradiente) */
export function copiedTheme(tk) {
  const theme = { copied: true, mode: tk.mode, style: "solid", layout: tk.layout, density: tk.dense ? "compact" : "comfortable", radius: Math.max(0, Math.min(24, tk.radius ?? 8)), palette: {} };
  if (tk.accent) theme.accent = tk.accent;
  if (tk.font && !GENERIC_FONTS.test(tk.font)) theme.font = tk.font;
  for (const k of ["bg", "surface", "text", "muted", "line", "side", "sideText"]) if (tk[k]) theme.palette[k] = tk[k];
  return theme;
}

/** o que a IA recebe para descrever o sistema igual ao original */
export function studyBrief(study) {
  const lines = [`SISTEMA A COPIAR: ${study.url}`, `Menu: ${(study.screens[0]?.nav ?? []).map((n) => n.text).join(" · ") || "(sem menu visível)"}`];
  for (const s of study.screens) {
    lines.push(`\nTELA "${s.title}" (${s.url})`);
    for (const t of s.tables) lines.push(`- tabela com colunas: ${t.headers.join(" | ")}${t.rows[0] ? ` · exemplo de linha: ${t.rows[0].join(" | ")}` : ""}`);
    if (s.forms.length) lines.push(`- formulário: ${s.forms.map((f) => `${f.label} (${f.type}${f.options?.length ? `: ${f.options.join("/")}` : ""})`).join(", ")}`);
    if (s.kpis.length) lines.push(`- números do painel: ${s.kpis.map((k) => `${k.label} = ${k.value}`).join(", ")}`);
  }
  lines.push(
    "\nREGRAS DA CÓPIA: cada tabela/lista vira uma entidade com os MESMOS campos (colunas → campos com list:true, formulários → campos); os nomes do menu viram os nomes das entidades e a ordem do menu é a ordem delas; os números do painel viram widgets kpi; mantenha os nomes como estão no original, a não ser que o pedido do dono troque. O visual (cores, fonte, cantos, menu) a Nexus mede e aplica sozinha — não invente outro.",
  );
  return lines.join("\n").slice(0, 7000);
}

/** abre o sistema e anda pelas telas abertas (mesmo endereço), no máximo maxScreens */
export async function studySystem(url, { chromiumPath, outDir, maxScreens = 8, log = () => {} } = {}) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch(chromiumPath ? { executablePath: chromiumPath } : {});
  const out = { url, screens: [], tokens: null, shots: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    const origin = new URL(url).origin;
    const key = (u) => { const x = new URL(u); return `${x.origin}${x.pathname.replace(/\/+$/, "")}${x.hash.startsWith("#/") ? x.hash : ""}`; };
    const queue = [url];
    const seen = new Set();
    if (outDir) fs.mkdirSync(outDir, { recursive: true });
    while (queue.length && out.screens.length < maxScreens) {
      const u = queue.shift();
      if (seen.has(key(u))) continue;
      seen.add(key(u));
      const ok = await page.goto(u, { waitUntil: "networkidle", timeout: 30_000 }).then((r) => !r || r.status() < 400, () => false);
      if (!ok) continue;
      await page.waitForTimeout(700);
      // tela de login: não entra (a Nexus não digita senha), MAS copia o visual público dela
      // (paleta, fonte, cantos, layout e um print de referência) — antes o visual do original era perdido.
      if (await page.locator("input[type=password]").count().catch(() => 0)) {
        log(`${u}: tela de login, não entro — mas copio o visual público dela`);
        if (!out.tokens) out.tokens = await page.evaluate(tokenProbe).catch(() => null);
        if (outDir && !out.loginShot) {
          const sh = path.join(outDir, "original-login.jpg");
          await page.screenshot({ path: sh, type: "jpeg", quality: 75 }).catch(() => {});
          out.loginShot = sh;
          out.shots.push(sh);
        }
        if (!out.screens.length) out.login = true;
        continue;
      }
      const s = await page.evaluate(screenProbe).catch(() => null);
      if (!s) continue;
      if (!out.tokens) out.tokens = await page.evaluate(tokenProbe).catch(() => null);
      let shot = "";
      if (outDir) { shot = path.join(outDir, `original-${out.screens.length + 1}.jpg`); await page.screenshot({ path: shot, type: "jpeg", quality: 75 }).catch(() => {}); out.shots.push(shot); }
      out.screens.push({ url: u, title: s.title, nav: s.nav, tables: s.tables, forms: s.forms, kpis: s.kpis, shot });
      log(`tela ${out.screens.length}: ${s.title} — ${s.tables.length} tabela(s), ${s.forms.length} campo(s), ${s.kpis.length} número(s)`);
      for (const l of s.links) { try { if (new URL(l).origin === origin && !seen.has(key(l)) && !/\.(pdf|zip|png|jpe?g|webp|svg|mp4)$/i.test(l) && /^(https?:)/.test(l) && !/logout|sair|signout/i.test(l)) queue.push(l); } catch { /* link quebrado */ } }
    }
  } finally {
    await browser.close();
  }
  return out;
}

/** compara o visual medido do original com o da cópia: devolve as diferenças que contam */
export function compareTokens(a, b) {
  const diffs = [];
  const dist = (x, y) => { if (!x || !y) return 0; const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const [p1, p2] = [p(x), p(y)]; return Math.hypot(p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]); };
  for (const k of ["bg", "surface", "text", "accent", "side"]) if (a[k] && b[k] && dist(a[k], b[k]) > 28) diffs.push(`${k}: original ${a[k]}, cópia ${b[k]}`);
  if (a.layout !== b.layout) diffs.push(`menu: original ${a.layout}, cópia ${b.layout}`);
  if (a.font && b.font && !GENERIC_FONTS.test(a.font) && a.font.toLowerCase() !== b.font.toLowerCase()) diffs.push(`fonte: original ${a.font}, cópia ${b.font}`);
  if (Math.abs((a.radius ?? 0) - (b.radius ?? 0)) > 4) diffs.push(`cantos: original ${a.radius}px, cópia ${b.radius}px`);
  return diffs;
}
