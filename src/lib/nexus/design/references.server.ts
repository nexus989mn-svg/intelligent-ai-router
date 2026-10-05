// Nexus Design — pesquisa ampla de referências ANTES de criar qualquer peça.
// Server-only. Nada de template fixo: cada pedido gera sua própria pesquisa em
// várias fontes abertas (Behance, Dribbble, Pinterest, Canva, Freepik,
// Awwwards, Designspiration, Unsplash) e a arte nasce dessas referências.

import type { DesignSpec } from "./brief";

export interface DesignReference {
  source: string;
  url: string;
  title: string;
  keywords: string[];
  verified?: boolean;
  /** trechos reais lidos na fonte, usados como moodboard textual */
  notes?: string[];
  imageUrl?: string;
  imageData?: string;
  mime?: string;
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

type RunnerReference = {
  source: string;
  pageUrl: string;
  imageUrl: string;
  imageData: string;
  mime: string;
  title: string;
  bytes: number;
};

async function gatherWithRunner(spec: DesignSpec, topic: string, jobId: string): Promise<DesignReference[]> {
  const { browserRunConfigured } = await import("@/lib/browser/cloudflare.server");
  if (browserRunConfigured()) {
    const { researchWithManagedBrowser } = await import("./cloudflare-research.server");
    const references = await researchWithManagedBrowser({ query: topic, niche: spec.niche, kind: spec.kind });
    return references.map((item) => ({
      source: item.source,
      url: item.pageUrl,
      title: item.title,
      keywords: [spec.niche, spec.kind, item.title],
      notes: [item.title],
      verified: true,
      imageUrl: item.imageUrl,
      imageData: item.imageData,
      mime: item.mime,
    }));
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("design_jobs").update({
    stage: "research_queued",
    refs: [],
    review_notes: JSON.stringify({ research_request: { query: topic, niche: spec.niche, kind: spec.kind } }),
  }).eq("id", jobId);

  const started = Date.now();
  while (Date.now() - started < 180_000) {
    const { data: job } = await supabaseAdmin
      .from("design_jobs")
      .select("stage, refs, error")
      .eq("id", jobId)
      .maybeSingle();
    if (job?.stage === "research_failed") throw new Error(job.error || "Pesquisa visual falhou no Executor");
    if (job?.stage === "references" && Array.isArray(job.refs)) {
      const payload = job.refs as unknown as RunnerReference[];
      const references = payload
        .filter((item) => item.imageUrl?.startsWith("http") && item.bytes >= 12_000)
        .map((item) => ({
          source: item.source,
          url: item.pageUrl,
          title: item.title,
          keywords: [spec.niche, spec.kind, item.title],
          notes: [item.title],
          verified: true,
          imageUrl: item.imageUrl,
          mime: item.mime,
        }));
      if (references.length < 3) throw new Error(`Referências visuais reais insuficientes (${references.length}/3)`);
      return references.slice(0, 6);
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("Pesquisa visual demorou além do limite no navegador gerenciado");
  /* c8 ignore next */
  return [];
}

/** Pesquisa referências visuais reais no navegador gerenciado antes de criar. */
export async function gatherReferences(spec: DesignSpec, jobId: string): Promise<ReferenceHarvest> {
  const { topic } = queriesFor(spec);
  const refs = await gatherWithRunner(spec, topic, jobId);
  const words = new Set<string>();
  const mood = new Set<string>();
  for (const reference of refs) {
    const found = STYLE_WORDS.filter((word) => reference.title.toLowerCase().includes(word));
    found.forEach((word) => words.add(word));
    mood.add(reference.title);
  }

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
    refs: refs.sort((a, b) => Number(b.source === "pinterest") - Number(a.source === "pinterest")),
    styleWords: [...words].slice(0, 8),
    moodboard: [...mood].slice(0, 18),
    // Nunca extrair hexes do HTML: eles pertencem à interface da fonte, não à referência visual.
    paletteHints: [],
    topic,
  };
}
