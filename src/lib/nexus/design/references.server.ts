// Nexus Design — pesquisa de referências ANTES de criar qualquer peça.
// Server-only. Usa fontes abertas (Behance, Dribbble, Pinterest, Unsplash,
// Wikipedia de estilos) e extrai títulos/palavras de estilo reais.

import { buildReferenceQueries, SUPPORTED_SOURCES } from "../engines/reference-engine";
import type { DesignSpec } from "./brief";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

export interface DesignReference {
  source: string;
  url: string;
  title: string;
  keywords: string[];
}

function topicFor(spec: DesignSpec) {
  const kindWord: Record<string, string> = {
    catalog: "product catalog design",
    menu: "menu design",
    logo: "logo design",
    brand_identity: "brand identity",
    social_post: "instagram post design",
    flyer: "flyer design",
    video: "promo video design",
  };
  return `${kindWord[spec.kind] ?? "graphic design"} ${spec.niche}`.trim();
}

async function grab(url: string) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12_000);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: ctl.signal });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function titlesFrom(html: string, limit = 6) {
  const out: string[] = [];
  const re = /<(?:h1|h2|h3|title)[^>]*>([^<]{6,120})<\/(?:h1|h2|h3|title)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < limit) {
    const clean = m[1].replace(/\s+/g, " ").trim();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

const STYLE_WORDS = [
  "minimal", "bold", "editorial", "retro", "vintage", "modern", "luxury", "elegant",
  "handmade", "organic", "geometric", "gradient", "neon", "monochrome", "rustic",
  "playful", "premium", "brutalist", "swiss", "art deco", "duotone", "collage",
];

/**
 * Busca referências reais e devolve também as palavras de estilo dominantes.
 * Nunca falha: se as fontes bloquearem, retorna as consultas registradas.
 */
export async function gatherReferences(spec: DesignSpec): Promise<{
  refs: DesignReference[];
  styleWords: string[];
}> {
  const topic = topicFor(spec);
  const queries = buildReferenceQueries(topic, SUPPORTED_SOURCES);
  const extra = [
    {
      source: "unsplash",
      url: `https://unsplash.com/s/photos/${encodeURIComponent(spec.niche)}`,
      title: `unsplash: ${spec.niche}`,
      metadata: {},
    },
  ];

  const refs: DesignReference[] = [];
  const words = new Set<string>();

  await Promise.all(
    [...queries, ...extra].map(async (q) => {
      const html = await grab(q.url);
      const titles = html ? titlesFrom(html) : [];
      const hay = (titles.join(" ") + " " + topic).toLowerCase();
      const found = STYLE_WORDS.filter((w) => hay.includes(w));
      found.forEach((w) => words.add(w));
      refs.push({
        source: String(q.source),
        url: q.url,
        title: titles[0] ?? String(q.title ?? q.source),
        keywords: found.length ? found : titles.slice(0, 3),
      });
    }),
  );

  if (words.size === 0) {
    // Base sólida por nicho para nunca cair no genérico.
    const byNiche: Record<string, string[]> = {
      pizzaria: ["rustic", "editorial", "bold"],
      hamburgueria: ["bold", "retro", "duotone"],
      cafeteria: ["minimal", "handmade", "organic"],
      barbearia: ["vintage", "monochrome", "bold"],
      moda: ["editorial", "elegant", "minimal"],
      joalheria: ["luxury", "elegant", "monochrome"],
      academia: ["bold", "neon", "geometric"],
    };
    (byNiche[spec.niche] ?? ["editorial", "minimal", "premium"]).forEach((w) => words.add(w));
  }

  return { refs, styleWords: [...words].slice(0, 6) };
}
