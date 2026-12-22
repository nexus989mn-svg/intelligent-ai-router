// V38: baixa um site que está no ar para a Nexus estudar a técnica (não copia; a trava contra cópia continua).
import { detectLibs, pageAssets, publicUrl, sourcesFromMap, unminify } from "./site-study";

const LIMIT_FILE = 1_500_000;
const LIMIT_TOTAL = 6_000_000;
const MAX_FILES = 24;

async function get(url: string, max = LIMIT_FILE) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Nexus IA; estudo de técnica)", Accept: "*/*" } });
    // o redirecionamento final também precisa ser público
    if (!r.ok || !publicUrl(r.url || url)) return null;
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > max) return null;
    const text = await r.text();
    return text.length > max ? text.slice(0, max) : text;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export type SiteFile = { path: string; content: string };

/** Página + CSS + JS (e o código original, se o site publicar source map). */
export async function fetchSite(raw: string) {
  const base = publicUrl(raw);
  if (!base) throw new Error("Link inválido: use o endereço público do site (https://…).");
  const html = await get(base.toString(), 2_000_000);
  if (!html) throw new Error("Não consegui abrir esse site (fora do ar, bloqueado ou exige login).");
  const files: SiteFile[] = [{ path: "index.html", content: html }];
  let total = html.length;
  const push = (f: SiteFile) => {
    if (files.length >= MAX_FILES || total + f.content.length > LIMIT_TOTAL) return false;
    files.push(f);
    total += f.content.length;
    return true;
  };
  const a = pageAssets(html, base);
  a.inlineCss.forEach((c, i) => push({ path: `inline/style-${i + 1}.css`, content: c }));
  a.inlineJs.slice(0, 6).forEach((c, i) => push({ path: `inline/script-${i + 1}.js`, content: unminify(c) }));
  let originals = 0;
  for (const href of [...a.css, ...a.js].slice(0, 16)) {
    const body = await get(href);
    if (!body) continue;
    const name = new URL(href).pathname.replace(/^\/+/, "").slice(0, 120) || "asset";
    // source map: o código original (componentes, estilos) quando o site publica
    if (/\.m?js(\?|$)/i.test(href)) {
      const mapRef = /\/\/[#@]\s*sourceMappingURL=([^\s'"]+)\s*$/m.exec(body)?.[1];
      if (mapRef && !mapRef.startsWith("data:")) {
        const mapUrl = publicUrl(new URL(mapRef, href).toString());
        const mapText = mapUrl ? await get(mapUrl.toString(), 4_000_000) : null;
        if (mapText) {
          try {
            for (const s of sourcesFromMap(JSON.parse(mapText)).slice(0, 14)) if (push(s)) originals++;
          } catch {
            /* mapa inválido: segue com o minificado */
          }
        }
      }
    }
    push({ path: name, content: /\.m?js(\?|$)/i.test(href) ? unminify(body) : body });
  }
  const libs = detectLibs(files.map((f) => f.content).join("\n"));
  return { url: base.toString(), files, libs, originals };
}

/** Baixa, estuda e guarda o site como referência (mq_jobs kind "build_ref"). Usado pela Biblioteca e pelo chat. */
export async function studySite(db: any, url: string, opts: { type: "landing" | "sistema" | "livre"; name?: string; userId: string | null; source: "build" | "chat" }) {
  const site = await fetchSite(url);
  const name = opts.name || new URL(site.url).hostname.replace(/^www\./, "");
  const { writeStudy, briefEmbedding } = await import("./build.server");
  const { extractTechniques, fingerprint } = await import("./build-ref");
  const forStudy = site.files.map((f) => ({ path: f.path, content: f.content.slice(0, 40_000) }));
  const w = await writeStudy(db, `${name} (site no ar: ${site.url}${site.libs.length ? `; usa ${site.libs.join(", ")}` : ""})`, forStudy);
  const emb = await briefEmbedding(`${name}\n${w.study.slice(0, 1500)}`);
  const { data: row, error } = await db
    .from("mq_jobs")
    .insert({
      kind: "build_ref",
      prompt: name,
      status: "succeeded",
      model: w.model,
      source: opts.source,
      created_by: opts.userId,
      finished_at: new Date().toISOString(),
      meta: {
        type: opts.type,
        study: w.study,
        fingerprint: fingerprint(site.files),
        emb,
        active: true,
        techniques: extractTechniques(site.files),
        source_url: site.url,
        libs: site.libs,
        original_sources: site.originals,
      },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: row.id as string, name, study: w.study, model: w.model, libs: site.libs, files: site.files.length, originals: site.originals };
}
