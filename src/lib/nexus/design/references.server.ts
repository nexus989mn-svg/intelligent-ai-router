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
  verified?: boolean;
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
  const clientSignals = [spec.brand, ...spec.items.slice(0, 3), ...spec.copy.slice(0, 2), spec.notes]
    .filter(Boolean)
    .join(" ")
    .slice(0, 260);
  const topic = `${KIND_WORD[spec.kind] ?? "graphic design"} ${spec.niche} ${clientSignals}`.trim();
  const variants = [
    topic,
    `${spec.niche} ${KIND_WORD[spec.kind] ?? "graphic design"} ${spec.palette.length ? spec.palette.join(" ") : "award winning"}`,
    `${spec.niche} ${spec.kind === "menu" ? "menu pricing layout typography" : "editorial composition typography"} professional`,
    `${spec.niche} branding details visual identity symbols materials`,
  ];
  const q = (s: string) => encodeURIComponent(s.trim());
  const list: { source: string; url: string }[] = [];
  for (const v of variants) {
    list.push(
      { source: "pinterest", url: `https://www.pinterest.com/search/pins/?q=${q(v)}` },
      { source: "behance", url: `https://www.behance.net/search/projects?search=${q(v)}` },
      { source: "dribbble", url: `https://dribbble.com/search/${q(v)}` },
    );
  }
  list.push(
    { source: "pinterest", url: `https://www.pinterest.com/search/pins/?q=${q(`${spec.niche} ${spec.kind} visual identity details`)}` },
    { source: "pinterest", url: `https://www.pinterest.com/search/pins/?q=${q(`${spec.niche} premium graphic design references`)}` },
  );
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
  const technical = /(middleware|buildResponder|redirect|webpack|javascript|window\.|document\.|function\b|search\s*\d*$|cookie|sessionParser|bodyParser|trailingSlash|__next|csrf)/i;
  const generic = /^(pinterest|behance|dribbble|awwwards nominees|canva|freepik|unsplash|designspiration)(\s*[-|:].*)?$/i;
  const re =
    /<(?:h1|h2|h3|title)[^>]*>([^<]{6,140})<\/(?:h1|h2|h3|title)>|"(?:title|name|alt)"\s*:\s*"([^"]{8,120})"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < limit) {
    const clean = (m[1] ?? m[2] ?? "").replace(/\\u[0-9a-f]{4}/gi, " ").replace(/\s+/g, " ").trim();
    if (clean && !generic.test(clean) && !technical.test(clean) && !/[{}<>]/.test(clean) && !out.includes(clean)) out.push(clean);
  }
  return out;
}

const STYLE_WORDS = [
  "minimal", "bold", "editorial", "retro", "vintage", "modern", "luxury", "elegant",
  "handmade", "organic", "geometric", "gradient", "neon", "monochrome", "rustic",
  "playful", "premium", "brutalist", "swiss", "art deco", "duotone", "collage",
  "hand drawn", "photographic", "textured", "grid", "serif", "grotesk", "risograph",
  "analog", "matte finish", "grainy texture", "depth of field", "high contrast",
  "editorial photography", "raw materials", "natural lighting", "film grain",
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

  await Promise.all(
    list.map(async (q) => {
      const html = await grab(q.url);
       const titles = html ? titlesFrom(html).filter((title) => {
         const meaningful = title.toLowerCase();
         const nicheWords = spec.niche.toLowerCase().split(/\s+/).filter((word) => word.length > 3);
         return nicheWords.some((word) => meaningful.includes(word)) || spec.brand?.toLowerCase() === meaningful;
       }) : [];
      const hay = (titles.join(" ") + " " + topic).toLowerCase();
      const found = STYLE_WORDS.filter((w) => hay.includes(w));
      found.forEach((w) => words.add(w));
      titles.slice(0, 4).forEach((t) => mood.add(t));
       if (titles.length > 0) {
         refs.push({
           source: q.source,
           url: q.url,
           title: titles[0],
           keywords: [...new Set([...found, ...titles.slice(0, 3)])].slice(0, 8),
           notes: titles.slice(0, 4),
            verified: true,
         });
       }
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

  // Pinterest e os demais catálogos frequentemente entregam apenas um shell
  // JavaScript no runtime do servidor. Nesse caso preservamos as buscas reais
  // e específicas como alvos de pesquisa, sem fingir que imagens não lidas
  // foram analisadas. A análise Nexus recebe essa distinção explicitamente.
  if (refs.length < 3) {
    const existing = new Set(refs.map((ref) => ref.url));
    for (const entry of list) {
      if (refs.length >= 8) break;
      if (existing.has(entry.url)) continue;
      const query = decodeURIComponent(new URL(entry.url).searchParams.get("q") ?? topic)
        .replace(/\+/g, " ")
        .trim();
      refs.push({
        source: entry.source,
        url: entry.url,
        title: `Pesquisa específica: ${query}`,
        keywords: [...new Set([spec.niche, spec.kind, ...spec.items.slice(0, 3), ...spec.copy.slice(0, 2)])],
        notes: [`Consulta criada para o pedido: ${query}`],
        verified: false,
      });
      mood.add(query);
    }
  }

   return {
    refs: refs.sort((a, b) => Number(b.source === "pinterest") - Number(a.source === "pinterest")),
    styleWords: [...words].slice(0, 8),
    moodboard: [...mood].slice(0, 18),
    // Nunca extrair hexes do HTML: eles pertencem à interface da fonte, não à referência visual.
    paletteHints: [],
    topic,
  };
}
