// Navegação da Nexus — funções puras (sem rede), testáveis.

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i;

/** Bloqueia endereços internos (proteção contra o servidor ser usado para acessar a rede interna). */
export function isPublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (PRIVATE_HOST.test(host)) return false;
  // IPv4 literal
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  // IPv6 literal: só bloqueia loopback/local
  if (host.includes(":")) {
    const h = host.toLowerCase();
    if (
      h === "::1" ||
      h.startsWith("fc") ||
      h.startsWith("fd") ||
      h.startsWith("fe80") ||
      h === "::"
    )
      return false;
  }
  return true;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  ccedil: "ç",
  atilde: "ã",
  otilde: "õ",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  acirc: "â",
  ecirc: "ê",
  ocirc: "ô",
  agrave: "à",
};

export function decodeEntities(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** HTML → texto legível (títulos, parágrafos e listas), sem scripts, menus e rodapés. */
export function htmlToText(html: string, maxChars = 12_000): { title: string; text: string } {
  const title = decodeEntities(
    /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() ?? "",
  ).replace(/\s+/g, " ");
  let body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|noscript|svg|iframe|nav|footer|header|form|aside|template)\b[\s\S]*?<\/\1>/gi,
      " ",
    );
  const main = /<(main|article)\b[\s\S]*?<\/\1>/i.exec(body)?.[0];
  if (main && main.length > 800) body = main;
  const text = decodeEntities(
    body
      .replace(/<(h[1-6])[^>]*>/gi, "\n\n## ")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<(p|div|section|br|tr|table|blockquote|pre)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, text: text.slice(0, maxChars) };
}

/** Lê os resultados da página HTML do DuckDuckGo (html.duckduckgo.com / lite). */
export function parseDuckDuckGo(html: string, max = 8): SearchResult[] {
  const out: SearchResult[] = [];
  const re =
    /<a[^>]+class="[^"]*result(?:__a|-link)[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippets = [
    ...html.matchAll(
      /class="[^"]*result(?:__snippet|-snippet)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/gi,
    ),
  ].map((m) =>
    decodeEntities(m[1].replace(/<[^>]+>/g, ""))
      .replace(/\s+/g, " ")
      .trim(),
  );
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(html)) && out.length < max) {
    let href = decodeEntities(m[1]);
    const uddg = /[?&]uddg=([^&]+)/.exec(href)?.[1];
    if (uddg) href = decodeURIComponent(uddg);
    if (href.startsWith("//")) href = `https:${href}`;
    if (!/^https?:\/\//.test(href) || /duckduckgo\.com\/(y\.js|l\/)/.test(href)) {
      i++;
      continue;
    }
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, ""))
      .replace(/\s+/g, " ")
      .trim();
    if (title && !out.some((r) => r.url === href))
      out.push({ title, url: href, snippet: snippets[i] ?? "", source: "duckduckgo" });
    i++;
  }
  return out;
}

export function extractUrls(text: string): string[] {
  return [
    ...new Set(
      (text.match(/https?:\/\/[^\s<>"')\]]+/g) ?? []).map((u) => u.replace(/[.,;:!?]+$/, "")),
    ),
  ].slice(0, 3);
}

/** O pedido precisa de informação atual ou da internet? (sem gastar IA) */
export function needsWeb(text: string): boolean {
  const t = text.toLowerCase();
  if (extractUrls(text).length) return true;
  return /\b(pesquis\w*|busc\w* na (internet|web)|procure? na (internet|web)|na internet|no google|not[íi]cias?|hoje|agora|atual(mente|izad\w*)?|[úu]ltim[oa]s?|pre[çc]o atual|cota[çc][ãa]o|202[5-9]|quem (é|e) o atual|ainda existe|site oficial|link d[eo])\b/.test(
    t,
  );
}

/** Monta o bloco de contexto com fontes numeradas para a IA citar. */
export function buildWebContext(
  pages: { title: string; url: string; text: string }[],
  perPage = 3500,
) {
  return pages
    .map((p, i) => `[${i + 1}] ${p.title || p.url}\nURL: ${p.url}\n${p.text.slice(0, perPage)}`)
    .join("\n\n---\n\n");
}
