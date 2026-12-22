// V38: estudar um site que está no ar pelo link (Biblioteca → Estudos). Partes puras (testáveis).

/** Só endereços públicos http(s): nada de localhost, rede interna ou IP privado. */
export function publicUrl(raw: unknown): URL | null {
  try {
    const u = new URL(String(raw ?? "").trim());
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password) return null;
    const h = u.hostname.toLowerCase();
    if (!h.includes(".") || h === "localhost" || /\.(local|internal|lan|home|localhost)$/.test(h) || h.startsWith("[") || h === "0.0.0.0") return null;
    const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (ip) {
      const [a, b] = [Number(ip[1]), Number(ip[2])];
      if (a === 10 || a === 127 || a === 0 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127))
        return null;
    }
    u.hash = "";
    return u;
  } catch {
    return null;
  }
}

/** Arquivos que a página carrega (CSS e JS) e os blocos <style>/<script> dentro dela. */
export function pageAssets(html: string, base: URL) {
  const abs = (href: string) => {
    try {
      const u = publicUrl(new URL(href, base).toString());
      return u ? u.toString() : null;
    } catch {
      return null;
    }
  };
  const css = [...html.matchAll(/<link\b[^>]*rel=["']?[^"'>]*stylesheet[^>]*>/gi)]
    .map((m) => /href=["']?([^"'\s>]+)/i.exec(m[0])?.[1])
    .filter(Boolean)
    .map((h) => abs(h!))
    .filter(Boolean) as string[];
  const js = [...html.matchAll(/<script\b[^>]*\bsrc=["']?([^"'\s>]+)[^>]*>/gi)].map((m) => abs(m[1]!)).filter(Boolean) as string[];
  const inlineCss = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]!.trim()).filter(Boolean);
  const inlineJs = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1]!.trim())
    .filter((t) => t && !/^\s*\{[\s\S]*\}\s*$/.test(t)); // JSON-LD e similares ficam de fora
  return { css: [...new Set(css)], js: [...new Set(js)], inlineCss, inlineJs };
}

/** Código minificado (uma linha gigante) vira linhas legíveis para o estudo e para a trava contra cópia. */
export function unminify(code: string) {
  const lines = code.split("\n");
  if (lines.length > 20 && lines.every((l) => l.length < 400)) return code;
  return code
    .replace(/;(?=\S)/g, ";\n")
    .replace(/\{(?=\S)/g, "{\n")
    .replace(/\}(?=[^\s,;)\]])/g, "}\n")
    .split("\n")
    .map((l) => l.slice(0, 400))
    .join("\n");
}

/** Arquivos originais de um source map (quando o site publica), sem node_modules. */
export function sourcesFromMap(map: any) {
  const out: { path: string; content: string }[] = [];
  const names: string[] = Array.isArray(map?.sources) ? map.sources : [];
  const contents: unknown[] = Array.isArray(map?.sourcesContent) ? map.sourcesContent : [];
  names.forEach((n, i) => {
    const c = contents[i];
    if (typeof c !== "string" || !c.trim() || /node_modules|webpack\/runtime|vite\/|\(webpack\)/.test(n)) return;
    const path = n.replace(/^(webpack|vite):\/\/\/?/, "").replace(/^(\.\.\/|\.\/|\/)+/, "").slice(0, 160);
    out.push({ path, content: c });
  });
  return out;
}

const LIBS: [string, RegExp][] = [
  ["GSAP", /\bgsap\b|GreenSock/],
  ["ScrollTrigger", /ScrollTrigger/],
  ["Three.js", /\bTHREE\b|three\.module|WebGLRenderer/],
  ["React Three Fiber", /@react-three|useFrame\(/],
  ["Lenis", /\blenis\b|Lenis\(/i],
  ["Locomotive Scroll", /locomotive-scroll|LocomotiveScroll/i],
  ["Framer Motion", /framer-motion|motion\.div/],
  ["Swiper", /swiper/i],
  ["Lottie", /lottie/i],
  ["Barba.js", /barba/i],
  ["SplitText/SplitType", /SplitText|SplitType|splitting/i],
  ["React", /react-dom|createRoot\(|__REACT/],
  ["Vue", /createApp\(|__VUE__/],
  ["Tailwind", /--tw-|tailwind/],
];
/** Bibliotecas de movimento/interface que o site usa (pela assinatura no código). */
export function detectLibs(text: string) {
  return LIBS.filter(([, re]) => re.test(text)).map(([n]) => n);
}
