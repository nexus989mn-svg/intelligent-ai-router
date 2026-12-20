// Prévia dos projetos criados: tipos de arquivo e regras de segurança (partes puras).
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
  eot: "application/vnd.ms-fontobject",
  wasm: "application/wasm",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  txt: "text/plain; charset=utf-8",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
};
export function mimeOf(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[ext] ?? "application/octet-stream";
}

/** Arquivos sem extensão são rotas SPA e usam o index.html como fallback. */
export function shouldFallbackToIndex(file: string) {
  return file !== "index.html" && !/\.[a-z0-9]{1,6}$/i.test(file);
}

/** Move the generated preview diagnostics below the page instead of covering it. */
export function placePreviewErrorBelow(html: string) {
  return html.replace(
    'b.style.cssText="position:fixed;inset:auto 8px 8px;',
    'b.style.cssText="position:relative;display:block;box-sizing:border-box;margin:12px auto 8px;max-width:min(1200px,calc(100% - 16px));z-index:1;',
  );
}

/** Attach a stored stylesheet to older preview HTML that was published without one. */
export function attachPreviewStylesheet(html: string, href: string | null) {
  if (!href || /<style\b[^>]*>[\s\S]*?\S[\s\S]*?<\/style\s*>/i.test(html)) return html;
  if (html.includes(href)) return html;
  const safeHref = href.replace(/["<>]/g, "");
  return html.replace(/<head\b[^>]*>/i, (head) => head + '<link rel="stylesheet" href="' + safeHref + '">');
}

/** Caminho pedido → arquivo guardado. Sem extensão = rota do app (index.html). */
export function previewFile(rest: string) {
  const raw = String(rest ?? "").split("?")[0]!.replace(/\\/g, "/");
  let clean: string;
  try {
    clean = decodeURIComponent(raw).replace(/^\/+/, "");
  } catch {
    return null;
  }
  const parts = clean.split("/");
  // Rejeita traversal inclusive quando o segmento veio percent-encoded.
  if (parts.some((x) => x === ".." || x === "." || x.includes("\0"))) return null;
  if (!clean || clean.endsWith("/")) return `${clean}index.html`;
  return /\.[a-z0-9]{1,8}$/i.test(clean) ? clean : "index.html";
}

/** A prévia roda isolada: o código gerado não enxerga a sessão da Nexus (CSP sandbox = origem opaca). */
export const PREVIEW_HEADERS = {
  // O isolamento é aplicado no atributo sandbox do iframe. Repetir CSP sandbox aqui
  // cria uma segunda camada cumulativa sem benefício e pode quebrar a renderização.
  // Mantemos proteções de framing, objetos e URL base no documento servido.
  "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  // origem opaca: os módulos JS e as fontes do próprio site precisam de CORS liberado
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};
