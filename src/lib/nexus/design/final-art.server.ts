import { designLanguageRule } from "../language";
// Nexus Design — arte final guiada por referências reais, sem modelos pagos.
// Fluxo: direção de arte da IA principal Nexus (analyst/director) → fila de mídia
// Nexus (Pollinations da aba Provedores, modelo não pago gpt-image-2) recebendo
// as capturas REAIS das referências como imagens → inspeção visual → a IA
// principal Nexus define a estratégia de correção → nova versão editando a
// anterior (tentativas limitadas). Se o texto não puder ser validado, o runner
// recorre à composição determinística existente. Server-only.

import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import type { DesignReference } from "./references.server";
import { catalogPageItems } from "./catalog-layout";

const VISUAL_MODEL_KEY = "pollinations|gpt-image-2";
export const FINAL_ART_MAX_ATTEMPTS = Math.max(1, Math.min(4, Number(process.env["DESIGN_FINAL_ART_MAX_ATTEMPTS"] ?? 3) || 3));

export interface FinalArtAttempt {
  attempt: number;
  url: string | null;
  score: number;
  approved: boolean;
  reviewer: string;
  problems: string[];
  error?: string;
  prompt: string;
  ms: number;
}

export interface FinalArtResult {
  url: string | null;
  approved: boolean;
  score: number;
  model: string;
  provider: string;
  attempts: FinalArtAttempt[];
  referencesUsed: string[];
  terminal?: string;
}

function sizeFor(width: number, height: number) {
  const r = width / height;
  if (r > 1.2) return { width: 1536, height: 1024 };
  if (r < 0.85) return { width: 1024, height: 1536 };
  return { width: 1024, height: 1024 };
}

function literalContent(spec: DesignSpec, page: number) {
  const items = spec.kind === "catalog" || spec.kind === "menu" ? catalogPageItems(spec, page) : spec.items;
  return { brand: spec.brand ?? null, headline: spec.copy[0] ?? null, copy: spec.copy.slice(1), items, contacts: spec.contacts };
}

export function buildFinalArtPrompt(spec: DesignSpec, direction: ArtDirection, page: { page: number; prompt: string }, refCount: number) {
  return [
    `Create a finished, print-ready ${spec.kind} for a ${spec.niche} business, designed by a senior human art director. FINAL artwork including all typography.`,
    refCount
      ? `The ${refCount} attached images are real reference screenshots from research of this niche. Study composition, photography, lighting, color and typographic hierarchy; create an ORIGINAL piece of equal or higher level. Never copy their text, logos, watermarks or UI.`
      : "",
    `Concept: ${direction.concept}.`,
    `Layout: ${direction.layout}.`,
    `Typography: ${direction.typography}. Clear hierarchy: brand, headline, items with prices, small contact line.`,
    `Palette: ${direction.palette.join(", ")}.`,
    direction.recipe?.length ? `Decisions taken from the references: ${direction.recipe.slice(0, 6).join("; ")}.` : "",
    direction.visualDetails?.length ? `Signature details: ${direction.visualDetails.slice(0, 5).join("; ")}.` : "",
    spec.kind === "catalog" || spec.kind === "menu"
      ? "Editorial catalog: structured grid or list, photography inside designed modules, each item name aligned with its price, generous margins. NOT a photo with text pasted on top, NOT a blank white page with lines."
      : "Advertising: realistic hero photography with professional lighting and depth, text integrated in planned negative space with strong contrast.",
    `Page direction: ${page.prompt.slice(0, 700)}`,
    designLanguageRule(spec.language),
    `EXACT TEXT — render every string exactly (spelling, accents, prices) and NO other words or numbers: ${JSON.stringify(literalContent(spec, page.page))}`,
    spec.notes ? `Client instructions (highest priority): ${spec.notes.slice(0, 500)}` : "",
    "Forbidden: watermarks, signatures, generator logos, UI, mockup frames, invented prices/phones/addresses/slogans, misspellings, cropped text.",
  ].filter(Boolean).join("\n");
}

/** A IA principal Nexus transforma os defeitos da inspeção numa estratégia de correção. */
async function correctionStrategy(admin: any, problems: string[], correction: string, language?: unknown) {
  const fallback = `${problems.join("; ")}. ${correction}`.slice(0, 900);
  try {
    const { runGateway } = await import("../gateway");
    const res = await runGateway(admin, {
      messages: [
        { role: "system", content: "Você é a diretora de arte da Nexus. Converta os defeitos da inspeção em instruções de edição curtas, em inglês, para um gerador de imagem. Mantenha o que está bom. Máximo 600 caracteres. Sem preâmbulo." },
        { role: "user", content: `Defeitos: ${problems.join("; ")}. Sugestão do revisor: ${correction}. Regra obrigatória a repetir na instrução: ${designLanguageRule(language)}` },
      ],
      max_tokens: 400,
      temperature: 0.3,
    });
    const keep = ` ${designLanguageRule(language)}`;
    return (res.ok && res.text.trim() ? res.text.trim().slice(0, 700) : fallback) + keep;
  } catch {
    return `${fallback} ${designLanguageRule(language)}`;
  }
}

/** Gera, inspeciona e corrige a arte final integrada de uma página. */
export async function createFinalArt(
  admin: any,
  opts: {
    spec: DesignSpec;
    direction: ArtDirection;
    page: { page: number; label: string; prompt: string };
    width: number;
    height: number;
    references: DesignReference[];
    onStep: (stage: string, message: string) => Promise<void>;
    maxAttempts?: number;
  },
): Promise<FinalArtResult> {
  const result: FinalArtResult = { url: null, approved: false, score: 0, model: "gpt-image-2", provider: "pollinations", attempts: [], referencesUsed: [] };
  const { reviewGeneratedVisual } = await import("./reviewer.server");
  const { runMedia } = await import("../media/router");

  // Só referências com pixels verificados entram como imagem no gerador.
  const refs = opts.references.filter((r) => r.verified !== false && (r.imageData?.startsWith("data:image/") || r.imageUrl?.startsWith("https://"))).slice(0, 3);
  const refImages = refs.map((r) => (r.imageData?.startsWith("data:image/") ? r.imageData : r.imageUrl!) as string);
  result.referencesUsed = refs.map((r) => `${r.source}:${r.url}`);
  const basePrompt = buildFinalArtPrompt(opts.spec, opts.direction, opts.page, refs.length);
  const size = sizeFor(opts.width, opts.height);
  let correction = "";
  let previousUrl: string | null = null;

  const max = Math.max(1, Math.min(opts.maxAttempts ?? FINAL_ART_MAX_ATTEMPTS, 4));
  for (let attempt = 1; attempt <= max; attempt++) {
    const started = Date.now();
    const prompt = correction && previousUrl
      ? `The FIRST attached image is the previous version of this artwork; edit it. Fix ONLY: ${correction}\n\nOriginal brief:\n${basePrompt}`
      : basePrompt;
    await opts.onStep(attempt === 1 ? "generating" : "correcting", `${opts.page.label}: ${attempt === 1 ? "gerando arte final" : `correção ${attempt - 1}`} · fila de mídia Nexus (gpt-image-2) · ${refs.length} referência(s) enviadas como imagem`);
    const gen = await runMedia(admin, {
      kind: "image",
      prompt,
      width: size.width,
      height: size.height,
      referenceImages: previousUrl && correction ? [previousUrl, ...refImages].slice(0, 4) : refImages,
      source: "design:final-art",
      forceKey: VISUAL_MODEL_KEY,
      onlyProviders: ["pollinations"],
      allowKeyless: false,
      minQuality: 0.9,
      maxAttempts: 2,
    });
    if (!gen.ok || !gen.url) {
      const message = gen.error ?? "fila de mídia sem resultado";
      result.attempts.push({ attempt, url: null, score: 0, approved: false, reviewer: "none", problems: [], error: message, prompt, ms: Date.now() - started });
      await opts.onStep("generation_failed", `${opts.page.label}: geração falhou (${message.slice(0, 140)})`);
      return { ...result, terminal: message };
    }
    result.model = gen.model ?? result.model;
    result.provider = gen.provider ?? result.provider;
    previousUrl = gen.url;

    await opts.onStep("inspecting", `${opts.page.label}: inspeção visual da versão ${attempt}`);
    const review = await reviewGeneratedVisual(admin, { imageUrl: gen.url, spec: opts.spec, direction: opts.direction, final: true });
    result.attempts.push({ attempt, url: gen.url, score: review.score, approved: review.approved, reviewer: review.reviewer, problems: review.problems, prompt, ms: Date.now() - started });
    if (review.skipped) {
      await opts.onStep("human_review", `${opts.page.label}: inspeção visual indisponível — enviada para revisão humana`);
      result.url = gen.url;
      return result;
    }
    await opts.onStep(review.approved ? "inspection_approved" : "inspection_rejected", `${opts.page.label}: ${review.score}/10 (${review.reviewer})${review.problems.length ? ` · ${review.problems.slice(0, 3).join("; ").slice(0, 220)}` : ""}`);
    if (review.score >= result.score) { result.url = gen.url; result.score = review.score; }
    if (review.approved) { result.url = gen.url; result.approved = true; return result; }
    if (attempt < max) correction = await correctionStrategy(admin, review.problems, review.correction, opts.spec.language);
  }
  return result;
}
