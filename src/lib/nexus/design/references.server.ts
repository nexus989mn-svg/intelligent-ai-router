// Nexus Design — pesquisa ampla de referências ANTES de criar qualquer peça.
// Server-only. Nada de template fixo: cada pedido gera sua própria pesquisa em
// várias fontes abertas (Behance, Dribbble, Pinterest, Canva, Freepik,
// Awwwards, Designspiration, Unsplash) e a arte nasce dessas referências.

import type { DesignSpec } from "./brief";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

export interface DesignReference {
  source: string;
  url: string;
  title: string;
  keywords: string[];
  /** trechos reais lidos na fonte, usados como moodboard textual */
  notes?: string[];
}

const KIND_WORD: Record<string, string> = {
  catalog: "product catalog design",
  menu: "menu design",
  logo: "logo design",
  brand_identity: "brand identity guidelines",
  social_post: "instagram post design",
  flyer: "flyer poster design",
  video: "promo video art direction",
};

/** Consultas por fonte — geradas do pedido, nunca de uma lista fixa de artes. */
function queriesFor(spec: DesignSpec) {
  const topic = `${KIND_WORD[spec.kind] ?? "graphic design"} ${spec.niche}`.trim();
  const variants = [
    topic,
    `${topic} ${spec.palette.length ? "color palette" : "award winning"}`,
    `${spec.niche} ${spec.kind === "menu" ? "menu layout typography" : "editorial layout typography"}`,
  ];
  const q = (s: string) => encodeURIComponent(s.trim());
  const list: { source: string; url: string }[] = [];
  for (const v of variants) {
    list.push(
      { source: "behance", url: `https://www.behance.net/search/projects?search=${q(v)}` },
      { source: "dribbble", url: `https://dribbble.com/search/${q(v)}` },
      { source: "pinterest", url: `https://www.pinterest.com/search/pins/?q=${q(v)}` },
    );
  }
  list.push(
    { source: "canva", url: `https://www.canva.com/templates/?query=${q(topic)}` },
    { source: "freepik", url: `https://www.freepik.com/search?format=search&query=${q(topic)}` },
    { source: "awwwards", url: `https://www.awwwards.com/websites/?text=${q(spec.niche)}` },
    { source: "designspiration", url: `https://www.designspiration.com/search/saves/?q=${q(topic)}` },
    { source: "unsplash", url: `https://unsplash.com/s/photos/${q(spec.niche)}` },
  );
  return { topic, list };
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

function titlesFrom(html: string, limit = 10) {
  const out: string[] = [];
  const re =
    /<(?:h1|h2|h3|title)[^>]*>([^<]{6,140})<\/(?:h1|h2|h3|title)>|"(?:title|name|alt)"\s*:\s*"([^"]{8,120})"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < limit) {
    const clean = (m[1] ?? m[2] ?? "").replace(/\\u[0-9a-f]{4}/gi, " ").replace(/\s+/g, " ").trim();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

function hexesFrom(html: string, limit = 6) {
  const found = html.match(/#[0-9a-f]{6}\b/gi) ?? [];
  const out: string[] = [];
  for (const h of found) {
    const up = h.toUpperCase();
    if (["#FFFFFF", "#000000"].includes(up)) continue;
    if (!out.includes(up)) out.push(up);
    if (out.length >= limit) break;
  }
  return out;
}

const STYLE_WORDS = [
  "minimal", "bold", "editorial", "retro", "vintage", "modern", "luxury", "elegant",
  "handmade", "organic", "geometric", "gradient", "neon", "monochrome", "rustic",
  "playful", "premium", "brutalist", "swiss", "art deco", "duotone", "collage",
  "hand drawn", "photographic", "textured", "grid", "serif", "grotesk", "risograph",
];

export interface ReferenceHarvest {
  refs: DesignReference[];
  styleWords: string[];
  moodboard: string[];
  paletteHints: string[];
  topic: string;
}

/**
 * Pesquisa referências reais em várias fontes e devolve um moodboard textual.
 * Nunca falha: se as fontes bloquearem, registra as consultas e usa a base
 * de estilo do nicho para manter a direção longe do genérico.
 */
export async function gatherReferences(spec: DesignSpec): Promise<ReferenceHarvest> {
  const { topic, list } = queriesFor(spec);
  const refs: DesignReference[] = [];
  const words = new Set<string>();
  const mood = new Set<string>();
  const hints = new Set<string>();

  await Promise.all(
    list.map(async (q) => {
      const html = await grab(q.url);
      const titles = html ? titlesFrom(html) : [];
      if (html) hexesFrom(html).forEach((h) => hints.add(h));
      const hay = (titles.join(" ") + " " + topic).toLowerCase();
      const found = STYLE_WORDS.filter((w) => hay.includes(w));
      found.forEach((w) => words.add(w));
      titles.slice(0, 4).forEach((t) => mood.add(t));
      refs.push({
        source: q.source,
        url: q.url,
        title: titles[0] ?? `${q.source}: ${topic}`,
        keywords: found.length ? found : titles.slice(0, 3),
        notes: titles.slice(0, 4),
      });
    }),
  );

  if (words.size === 0) {
    const byNiche: Record<string, string[]> = {
      pizzaria: ["rustic", "editorial", "bold", "textured"],
      hamburgueria: ["bold", "retro", "duotone", "textured"],
      cafeteria: ["minimal", "handmade", "organic"],
      barbearia: ["vintage", "monochrome", "bold"],
      moda: ["editorial", "elegant", "minimal", "grid"],
      joalheria: ["luxury", "elegant", "monochrome"],
      academia: ["bold", "neon", "geometric"],
    };
    (byNiche[spec.niche] ?? ["editorial", "premium", "grid", "photographic"]).forEach((w) => words.add(w));
  }

  return {
    refs,
    styleWords: [...words].slice(0, 8),
    moodboard: [...mood].slice(0, 18),
    paletteHints: [...hints].slice(0, 8),
    topic,
  };
}
