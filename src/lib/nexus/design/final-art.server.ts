// Nexus Design — arte final integrada guiada por referências reais.
// O modelo de imagem do gateway recebe as capturas verificadas das referências
// (multipart /v1/images/edits) e cria a peça COMPLETA, com tipografia integrada.
// Cada versão é inspecionada por um modelo de visão (reviewer final=true) e, se
// reprovada, a próxima tentativa edita a versão anterior com a correção da
// revisão em vez de recomeçar do zero. Server-only.

import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import type { DesignReference } from "./references.server";
import { catalogPageItems } from "./catalog-layout";

const BUCKET = "nexus-media";
const SIGNED_TTL = 60 * 60 * 24 * 365;
const MODEL = "openai/gpt-image-2.5-sunburst";
export const FINAL_ART_MAX_ATTEMPTS = 3;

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
  /** erro terminal do engine (402/403/401): não adianta tentar de novo */
  terminal?: string;
}

function sizeFor(width: number, height: number) {
  const r = width / height;
  if (r > 1.2) return "1536x1024";
  if (r < 0.85) return "1024x1536";
  return "1024x1024";
}

function literalContent(spec: DesignSpec, page: number) {
  const items = spec.kind === "catalog" || spec.kind === "menu" ? catalogPageItems(spec, page) : spec.items;
  return {
    brand: spec.brand ?? null,
    headline: spec.copy[0] ?? null,
    copy: spec.copy.slice(1),
    items,
    contacts: spec.contacts,
  };
}

export function buildFinalArtPrompt(spec: DesignSpec, direction: ArtDirection, page: { page: number; prompt: string }, refCount: number) {
  const content = literalContent(spec, page.page);
  const lines = [
    `Create a finished, print-ready ${spec.kind} for a ${spec.niche} business, designed by a senior human art director. This is the FINAL artwork including all typography — not a background.`,
    refCount
      ? `The ${refCount} attached images are real reference screenshots from design research of this niche. Study their composition, photography style, lighting, color handling and typographic hierarchy; create an ORIGINAL piece of equal or higher professional level. Never copy their text, logos, watermarks or interface elements.`
      : "",
    `Concept: ${direction.concept}.`,
    `Layout and composition: ${direction.layout}.`,
    `Typography: ${direction.typography}. Clear 3-level hierarchy: brand/title, headline, items with prices, small contact line.`,
    `Palette: ${direction.palette.join(", ")}.`,
    direction.recipe?.length ? `Art direction decisions: ${direction.recipe.slice(0, 6).join("; ")}.` : "",
    direction.visualDetails?.length ? `Signature details: ${direction.visualDetails.slice(0, 5).join("; ")}.` : "",
    spec.kind === "catalog" || spec.kind === "menu"
      ? "Real editorial catalog layout: structured grid or list, product/service photography integrated in designed modules, consistent alignment, each item name aligned with its price, generous margins. NOT a photo with text pasted on top, NOT a blank white document with lines."
      : "Advertising composition: appetizing/realistic hero photography with professional lighting and depth, text integrated in planned negative space with strong contrast. NOT a stock photo with text pasted on top.",
    `Page-specific direction: ${page.prompt.slice(0, 900)}`,
    `EXACT TEXT — render every string below exactly as written (same spelling, accents and prices), and render NO other words or numbers (no invented slogans, taglines, labels or decorative phrases): ${JSON.stringify(content)}`,
    spec.notes ? `Client instructions (highest priority): ${spec.notes.slice(0, 600)}` : "",
    "Forbidden: watermarks, signatures, generator logos, UI, browser frames, mockup frames, invented prices/phones/addresses/promotions, misspellings, cropped text.",
  ];
  return lines.filter(Boolean).join("\n");
}

async function referenceBlobs(refs: DesignReference[]) {
  const out: { blob: Blob; name: string }[] = [];
  for (const ref of refs.filter((r) => r.verified !== false && (r.imageData || r.imageUrl))) {
    if (out.length >= 3) break;
    try {
      if (ref.imageData?.startsWith("data:")) {
        const [meta, b64] = ref.imageData.split(",", 2);
        const mime = meta.match(/data:([^;]+)/)?.[1] ?? "image/png";
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        out.push({ blob: new Blob([bytes], { type: mime }), name: `${ref.source}:${ref.url}` });
      } else if (ref.imageUrl) {
        const res = await fetch(ref.imageUrl, { signal: AbortSignal.timeout(20_000) });
        const type = res.headers.get("content-type") ?? "";
        if (!res.ok || !/image\/(png|jpe?g|webp)/.test(type)) continue;
        out.push({ blob: new Blob([await res.arrayBuffer()], { type }), name: `${ref.source}:${ref.url}` });
      }
    } catch {
      /* referência inacessível: não conta como usada */
    }
  }
  return out;
}

async function readImageStream(res: Response): Promise<string | null> {
  if (!res.body) return null;
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let b64: string | null = null;
  const consume = (block: string) => {
    let event = "";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length || data.join("") === "[DONE]") return;
    let payload: any;
    try { payload = JSON.parse(data.join("\n")); } catch { return; }
    if (event === "error" || payload.type === "error") throw new Error(payload.error?.message ?? "geração recusada");
    if (payload.b64_json && /completed/.test(event || payload.type || "")) b64 = payload.b64_json;
    else if (payload.b64_json && !b64) b64 = payload.b64_json;
    if (payload.data?.[0]?.b64_json) b64 = payload.data[0].b64_json;
  };
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += chunk.value;
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop() ?? "";
    for (const block of blocks) consume(block);
  }
  if (pending.trim()) consume(pending);
  return b64;
}

class TerminalError extends Error {}

async function callGateway(key: string, prompt: string, size: string, images: { blob: Blob; name: string }[]) {
  const headers = { Authorization: `Bearer ${key}` };
  let res: Response;
  if (images.length) {
    const form = new FormData();
    form.append("model", MODEL);
    form.append("prompt", prompt);
    form.append("size", size);
    form.append("quality", "high");
    form.append("output_format", "png");
    form.append("stream", "true");
    images.forEach((img, i) => form.append("image[]", img.blob, `ref-${i}.png`));
    res = await fetch("https://ai.gateway.lovable.dev/v1/images/edits", { method: "POST", headers, body: form });
  } else {
    res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, prompt, size, quality: "high", output_format: "png", stream: true }),
    });
  }
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 240);
    if ([400, 401, 402, 403, 404].includes(res.status)) throw new TerminalError(`HTTP ${res.status} ${text}`);
    throw new Error(`HTTP ${res.status} ${text}`);
  }
  const b64 = await readImageStream(res);
  if (!b64) throw new Error("gateway sem dados de imagem");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function store(admin: any, bytes: Uint8Array) {
  const path = `design/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.png`;
  const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: "image/png", upsert: true });
  if (up.error) throw new Error(up.error.message);
  const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
  if (!signed.data?.signedUrl) throw new Error("URL assinada indisponível");
  return signed.data.signedUrl as string;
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
  const key = process.env["LOVABLE_API_KEY"];
  const result: FinalArtResult = { url: null, approved: false, score: 0, model: MODEL, provider: "lovable-ai", attempts: [], referencesUsed: [] };
  if (!key) return { ...result, terminal: "LOVABLE_API_KEY ausente" };
  const { reviewGeneratedVisual } = await import("./reviewer.server");
  const { logActivity } = await import("../activity-log.server");

  const refs = await referenceBlobs(opts.references);
  result.referencesUsed = refs.map((r) => r.name);
  const basePrompt = buildFinalArtPrompt(opts.spec, opts.direction, opts.page, refs.length);
  const size = sizeFor(opts.width, opts.height);
  let previous: { blob: Blob; name: string } | null = null;
  let correction = "";

  const max = Math.max(1, Math.min(opts.maxAttempts ?? FINAL_ART_MAX_ATTEMPTS, 4));
  for (let attempt = 1; attempt <= max; attempt++) {
    const started = Date.now();
    // Correção localizada: edita a versão anterior preservando o que estava certo.
    const prompt = previous
      ? `${basePrompt}\n\nREVISION ${attempt}: the first attached image is the previous version. Keep its good composition and style; fix ONLY these reviewed defects: ${correction}`
      : basePrompt;
    const inputs = previous ? [previous, ...refs.slice(0, 2)] : refs;
    await opts.onStep(attempt === 1 ? "generating" : "correcting", `${opts.page.label}: ${attempt === 1 ? "gerando arte final" : `correção ${attempt - 1}`} · ${MODEL} · ${refs.length} referência(s) visuais enviadas`);
    let url: string | null = null;
    try {
      const bytes = await callGateway(key, prompt, size, inputs);
      url = await store(admin, bytes);
      previous = { blob: new Blob([bytes as BlobPart], { type: "image/png" }), name: "previous" };
      await logActivity(admin, { queue: "designer", caller: "designer:final-art", provider: "lovable-ai", model: MODEL, success: true, latencyMs: Date.now() - started, status: "generated" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await logActivity(admin, { queue: "designer", caller: "designer:final-art", provider: "lovable-ai", model: MODEL, success: false, latencyMs: Date.now() - started, error: message });
      result.attempts.push({ attempt, url: null, score: 0, approved: false, reviewer: "none", problems: [], error: message, prompt, ms: Date.now() - started });
      await opts.onStep("generation_failed", `${opts.page.label}: geração falhou (${message.slice(0, 140)})`);
      if (error instanceof TerminalError) return { ...result, terminal: message };
      continue;
    }

    await opts.onStep("inspecting", `${opts.page.label}: inspeção visual da versão ${attempt}`);
    const review = await reviewGeneratedVisual(admin, { imageUrl: url, spec: opts.spec, direction: opts.direction, final: true });
    result.attempts.push({ attempt, url, score: review.score, approved: review.approved, reviewer: review.reviewer, problems: review.problems, prompt, ms: Date.now() - started });
    if (review.skipped) {
      await opts.onStep("human_review", `${opts.page.label}: inspeção visual indisponível — enviada para revisão humana`);
      result.url = url;
      return result;
    }
    await opts.onStep(review.approved ? "inspection_approved" : "inspection_rejected", `${opts.page.label}: ${review.score}/10 (${review.reviewer})${review.problems.length ? ` · ${review.problems.slice(0, 3).join("; ").slice(0, 220)}` : ""}`);
    if (review.score >= result.score) {
      result.url = url;
      result.score = review.score;
    }
    if (review.approved) {
      result.url = url;
      result.approved = true;
      return result;
    }
    correction = `${review.problems.join("; ")}. ${review.correction}`.slice(0, 900);
  }
  return result;
}
