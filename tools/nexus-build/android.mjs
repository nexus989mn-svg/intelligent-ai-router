// V59.8 — App Android do projeto (opcional). Capacitor embrulha o site/sistema/jogo pronto num app nativo.
// Grátis: APK de teste para baixar e instalar. Play Store: com a chave do dono, sai APK e AAB assinados + artes da loja.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

export const CAP_VERSION = "7.4.3";

export function run(cmd, args, cwd, env = {}, timeout = 1_200_000) {
  return new Promise((ok) => execFile(cmd, args, { cwd, timeout, maxBuffer: 64 << 20, env: { ...process.env, CI: "1", ...env } }, (err, stdout, stderr) => ok({ ok: !err, out: `${stdout}\n${stderr}`.trim() })));
}

/** pasta pronta do projeto web (o que o build gerou) */
export function webDirOf(src) {
  for (const d of ["dist", "build", "out"]) if (fs.existsSync(path.join(src, d, "index.html"))) return path.join(src, d);
  return fs.existsSync(path.join(src, "index.html")) ? src : null;
}

/** ícone do app: o do projeto (apple-touch-icon, logo, favicon png/svg) ou um gerado com a inicial e a cor de destaque */
export async function appIcon(web, name, accent = "#6d5efc") {
  const sharp = (await import("sharp")).default;
  const html = fs.existsSync(path.join(web, "index.html")) ? fs.readFileSync(path.join(web, "index.html"), "utf8") : "";
  const hrefs = [...html.matchAll(/<link[^>]+rel=["'](?:apple-touch-icon|icon|shortcut icon)["'][^>]*>/gi)].map((m) => /href=["']([^"']+)/.exec(m[0])?.[1]).filter(Boolean);
  const cands = [...hrefs, "apple-touch-icon.png", "icon-512.png", "logo.png", "assets/logo.png", "favicon.svg", "favicon.png"];
  for (const c of cands) {
    const f = path.join(web, String(c).replace(/^\.?\//, "").split("?")[0]);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) continue;
    try {
      const meta = await sharp(f, { density: 384 }).metadata();
      if ((meta.width ?? 0) >= 96 || /\.svg$/i.test(f)) return await sharp(f, { density: 384 }).resize(1024, 1024, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).flatten({ background: accent }).png().toBuffer();
    } catch { /* ícone ilegível: tenta o próximo */ }
  }
  const letter = (String(name).trim()[0] ?? "A").toUpperCase().replace(/[<&>]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="#111118"/></linearGradient></defs><rect width="1024" height="1024" rx="220" fill="url(#g)"/><text x="512" y="640" font-family="Arial, sans-serif" font-weight="800" font-size="520" text-anchor="middle" fill="#ffffff">${letter}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const MIPMAP = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
/** grava o ícone em todos os tamanhos do Android (e tira o ícone adaptativo padrão do Capacitor) */
export async function writeIcons(androidDir, png) {
  const sharp = (await import("sharp")).default;
  const res = path.join(androidDir, "app", "src", "main", "res");
  fs.rmSync(path.join(res, "mipmap-anydpi-v26"), { recursive: true, force: true });
  for (const [d, px] of Object.entries(MIPMAP)) {
    const dir = path.join(res, `mipmap-${d}`);
    fs.mkdirSync(dir, { recursive: true });
    const buf = await sharp(png).resize(px, px).png().toBuffer();
    for (const n of ["ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"]) fs.writeFileSync(path.join(dir, n), buf);
  }
}

/** versão do app (a cada geração sobe 1: a Play Store exige número maior) */
export function setVersion(androidDir, code) {
  const f = path.join(androidDir, "app", "build.gradle");
  if (!fs.existsSync(f)) return false;
  const s = fs.readFileSync(f, "utf8").replace(/versionCode\s+\d+/, `versionCode ${code}`).replace(/versionName\s+"[^"]*"/, `versionName "1.${code - 1}"`);
  fs.writeFileSync(f, s);
  return true;
}

/** confere o APK por dentro: tem o site e o manifesto */
export async function apkHasSite(apk) {
  const r = await run("unzip", ["-l", apk], path.dirname(apk), {}, 60_000);
  return r.ok && /assets\/public\/index\.html/.test(r.out) && /AndroidManifest\.xml/.test(r.out);
}

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** artes e textos da Play Store: ícone 512, destaque 1024×500, prints de celular e política de privacidade (modelo para revisar) */
export async function storeAssets(web, out, { name, tagline = "", accent = "#6d5efc", icon, chromiumPath }) {
  const sharp = (await import("sharp")).default;
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "icone-512.png"), await sharp(icon).resize(512, 512).png().toBuffer());
  const shots = [];
  try {
    const http = await import("node:http");
    const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".woff2": "font/woff2", ".ttf": "font/ttf" };
    const srv = http.createServer((q, r) => {
      let f = path.join(web, decodeURIComponent(String(q.url).split("?")[0]));
      if (!f.startsWith(web)) { r.statusCode = 403; return r.end(); }
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(web, "index.html");
      r.setHeader("Content-Type", types[path.extname(f).toLowerCase()] ?? "application/octet-stream");
      r.end(fs.readFileSync(f));
    });
    await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ ...(chromiumPath ? { executablePath: chromiumPath } : {}), args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await page.goto(`http://127.0.0.1:${srv.address().port}/`, { waitUntil: "load", timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 640);
    for (const [i, f] of [0, 0.35, 0.7].entries()) {
      await page.evaluate((y) => scrollTo(0, y), Math.round(f * Math.max(0, h - 640))).catch(() => {});
      await page.waitForTimeout(700);
      const p = path.join(out, `print-celular-${i + 1}.png`);
      await page.screenshot({ path: p }).catch(() => {});
      if (fs.existsSync(p)) shots.push(p);
    }
    await browser.close();
    srv.close();
  } catch { /* sem navegador: segue sem os prints */ }
  // destaque 1024×500: print do app à direita, nome e frase à esquerda
  const back = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d0d14"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs><rect width="1024" height="500" fill="url(#g)"/><text x="60" y="230" font-family="Arial, sans-serif" font-weight="800" font-size="64" fill="#fff">${esc(name).slice(0, 22)}</text><text x="60" y="290" font-family="Arial, sans-serif" font-size="26" fill="#ffffffcc">${esc(tagline).slice(0, 52)}</text></svg>`;
  const layers = [];
  if (shots[0]) layers.push({ input: await sharp(shots[0]).resize(230, 409, { fit: "cover", position: "top" }).png().toBuffer(), left: 730, top: 46 });
  layers.push({ input: await sharp(icon).resize(110, 110).png().toBuffer(), left: 60, top: 60 });
  fs.writeFileSync(path.join(out, "destaque-1024x500.png"), await sharp(Buffer.from(back)).composite(layers).png().toBuffer());
  fs.writeFileSync(path.join(out, "politica-de-privacidade.html"), `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Política de privacidade — ${esc(name)}</title><body style="font-family:system-ui;max-width:720px;margin:40px auto;padding:0 20px;line-height:1.6"><h1>Política de privacidade — ${esc(name)}</h1><p><b>Modelo gerado pela Nexus: revise e complete antes de publicar.</b> A Play Store exige que este texto descreva o que o app realmente faz com os dados.</p><h2>Dados coletados</h2><p>[Descreva aqui quais dados o app coleta (ex.: nome e telefone num formulário, dados salvos no aparelho) ou escreva que não coleta dados pessoais.]</p><h2>Uso dos dados</h2><p>[Para que cada dado é usado.]</p><h2>Compartilhamento</h2><p>[Com quem os dados são compartilhados, se forem.]</p><h2>Contato</h2><p>[E-mail ou WhatsApp do responsável.]</p></body></html>`);
  fs.writeFileSync(path.join(out, "textos-da-loja.txt"), `Nome do app (até 30 caracteres): ${String(name).slice(0, 30)}\nDescrição curta (até 80 caracteres): ${String(tagline || name).slice(0, 80)}\nDescrição completa (até 4000 caracteres): [escreva aqui o que o app faz, para quem é e os principais recursos]\nCategoria sugerida: [escolha no Play Console]\nClassificação: responda o questionário de classificação no Play Console.\n`);
  return { shots: shots.length };
}
