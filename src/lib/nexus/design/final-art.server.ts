// Nexus Design — arte final criada pela IA principal da Nexus e executada pelo Executor.
// 1) O cérebro (fila principal runGateway, provedores gratuitos da aba Provedores)
//    escreve a peça completa em HTML/CSS com os textos exatos do pedido.
// 2) O Executor (Runner Chromium externo) abre essa página e tira a captura → PNG.
// 3) A captura é inspecionada (Gemini da aba Provedores) e, se reprovada, o
//    cérebro corrige o próprio HTML. Nenhum modelo pago é usado. Server-only.

import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import type { DesignReference } from "./references.server";
import { catalogPageItems } from "./catalog-layout";

const BUCKET = "nexus-media";
const SIGNED_TTL = 60 * 60 * 24 * 365;
const PUBLISHED_URL = "https://intelligent-ai-router.lovable.app";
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
  terminal?: string;
}

function literalContent(spec: DesignSpec, page: number) {
  const items = spec.kind === "catalog" || spec.kind === "menu" ? catalogPageItems(spec, page) : spec.items;
  return { brand: spec.brand ?? null, headline: spec.copy[0] ?? null, copy: spec.copy.slice(1), items, contacts: spec.contacts };
}

const BRAIN_SYSTEM = [
  "Você é a IA principal da Nexus atuando como diretora de arte sênior e desenvolvedora front-end.",
  "Você cria a peça FINAL inteira em um único documento HTML com CSS inline (<style>), que o Executor abrirá num navegador e fotografará.",
  "Regras: a peça ocupa exatamente 100vw x 100vh (html,body{margin:0;width:100vw;height:100vh;overflow:hidden}); use unidades vw/vh/vmin para escalar.",
  "Fontes: pode usar <link> do Google Fonts. Imagens: apenas fotos reais via https://images.unsplash.com/... ou gradientes, formas, SVG inline e texturas CSS. Sem JavaScript.",
  "Qualidade de agência: hierarquia clara, grade, ritmo, contraste, detalhes do nicho (ornamentos, molduras, ícones SVG inline), nada de folha branca com linhas, nada de foto com texto jogado por cima.",
  "Use SOMENTE os textos fornecidos, exatamente como escritos. Não invente slogans, preços, telefones, endereços ou promoções.",
  "Responda apenas com o HTML completo, começando por <!doctype html>.",
].join(" ");

export function buildFinalArtPrompt(spec: DesignSpec, direction: ArtDirection, page: { page: number; prompt: string }, refs: DesignReference[]) {
  return [
    `Peça: ${spec.kind} para ${spec.niche}. Formato/proporção da tela: ${spec.format}.`,
    `Conceito: ${direction.concept}.`,
    `Composição: ${direction.layout}.`,
    `Tipografia: ${direction.typography}.`,
    `Paleta: ${direction.palette.join(", ")}.`,
    direction.recipe?.length ? `Decisões tiradas das referências: ${direction.recipe.slice(0, 6).join("; ")}.` : "",
    direction.visualDetails?.length ? `Detalhes assinatura: ${direction.visualDetails.slice(0, 6).join("; ")}.` : "",
    refs.length ? `Referências reais analisadas: ${refs.slice(0, 5).map((r) => `${r.source}: ${r.title}`).join(" | ")}.` : "",
    spec.kind === "catalog" || spec.kind === "menu"
      ? "Layout de catálogo editorial: módulos em grade/lista, nome alinhado ao preço, cabeçalho de marca, rodapé de contato."
      : "Layout publicitário: herói visual forte, título dominante, blocos de informação planejados.",
    `Direção específica desta página: ${page.prompt.slice(0, 800)}`,
    `TEXTOS EXATOS (usar todos, nenhum outro): ${JSON.stringify(literalContent(spec, page.page))}`,
    spec.notes ? `Instruções do cliente (prioridade máxima): ${spec.notes.slice(0, 600)}` : "",
  ].filter(Boolean).join("\n");
}

function extractHtml(text: string) {
  const fenced = text.match(/```(?:html)?\s*([\s\S]*?)```/i)?.[1] ?? text;
  const start = fenced.search(/<!doctype html|<html/i);
  if (start < 0) throw new Error("A IA Nexus não devolveu HTML");
  const html = fenced.slice(start);
  return /<\/html>/i.test(html) ? html : `${html}</body></html>`;
}

function baseUrl() {
  return (process.env["NEXUS_PUBLIC_URL"] || PUBLISHED_URL).replace(/\/+$/, "");
}

async function brainWrite(admin: any, prompt: string) {
  const { runGateway } = await import("../gateway");
  const res = await runGateway(admin, {
    messages: [{ role: "system", content: BRAIN_SYSTEM }, { role: "user", content: prompt }],
    max_tokens: 6000,
    temperature: 0.6,
  });
  if (!res.ok) throw new Error(`IA Nexus indisponível: ${res.error}`);
  return { html: extractHtml(res.text), provider: res.provider_slug, model: res.model };
}

/** O Executor abre o HTML no Chromium do Runner e captura a peça em PNG. */
async function executorRender(admin: any, html: string) {
  const id = crypto.randomUUID();
  const htmlPath = `design/html/${id}.html`;
  const up = await admin.storage.from(BUCKET).upload(htmlPath, new Blob([html], { type: "text/plain" }), { contentType: "text/plain", upsert: true });
  if (up.error) throw new Error(`upload html: ${up.error.message}`);
  const { runBrowserActions, screenshotResult, base64Bytes } = await import("@/lib/browser/external-runner.server");
  const result = await runBrowserActions([
    { action: "navigate", url: `${baseUrl()}/api/public/v1/design/render/${id}` },
    { action: "wait", ms: 2500 },
    { action: "screenshot" },
  ]);
  const shot = screenshotResult(result.results);
  if (!shot?.image) throw new Error("Executor não retornou captura da peça");
  const pngPath = `design/${new Date().toISOString().slice(0, 10)}/${id}.png`;
  const png = await admin.storage.from(BUCKET).upload(pngPath, base64Bytes(shot.image), { contentType: "image/png", upsert: true });
  if (png.error) throw new Error(`upload png: ${png.error.message}`);
  const { data } = await admin.storage.from(BUCKET).createSignedUrl(pngPath, SIGNED_TTL);
  if (!data?.signedUrl) throw new Error("URL assinada indisponível");
  return data.signedUrl as string;
}

/** Cérebro Nexus cria → Executor renderiza → inspeção → cérebro corrige. */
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
  const result: FinalArtResult = { url: null, approved: false, score: 0, model: "nexus-brain", provider: "nexus-gateway+executor", attempts: [], referencesUsed: [] };
  const { reviewGeneratedVisual } = await import("./reviewer.server");
  const refs = opts.references.filter((r) => r.verified !== false);
  result.referencesUsed = refs.slice(0, 5).map((r) => `${r.source}:${r.url}`);
  const basePrompt = buildFinalArtPrompt(opts.spec, opts.direction, opts.page, refs);
  let previousHtml = "";
  let correction = "";

  const max = Math.max(1, Math.min(opts.maxAttempts ?? FINAL_ART_MAX_ATTEMPTS, 4));
  for (let attempt = 1; attempt <= max; attempt++) {
    const started = Date.now();
    const prompt = correction
      ? `${basePrompt}\n\nREVISÃO ${attempt}: corrija SOMENTE estes defeitos apontados na inspeção: ${correction}\n\nHTML anterior:\n${previousHtml.slice(0, 12000)}`
      : basePrompt;
    await opts.onStep(attempt === 1 ? "generating" : "correcting", `${opts.page.label}: ${attempt === 1 ? "IA Nexus criando a peça" : `IA Nexus corrigindo (${attempt - 1})`} · Executor renderiza`);
    let url: string | null = null;
    try {
      const brain = await brainWrite(admin, prompt);
      previousHtml = brain.html;
      result.model = brain.model;
      result.provider = `nexus:${brain.provider}+executor`;
      url = await executorRender(admin, brain.html);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result.attempts.push({ attempt, url: null, score: 0, approved: false, reviewer: "none", problems: [], error: message, prompt, ms: Date.now() - started });
      await opts.onStep("generation_failed", `${opts.page.label}: ${message.slice(0, 160)}`);
      return { ...result, terminal: message };
    }

    await opts.onStep("inspecting", `${opts.page.label}: inspeção visual da versão ${attempt}`);
    const review = await reviewGeneratedVisual(admin, { imageUrl: url, spec: opts.spec, direction: opts.direction, final: true });
    result.attempts.push({ attempt, url, score: review.score, approved: review.approved, reviewer: review.reviewer, problems: review.problems, prompt, ms: Date.now() - started });
    if (review.skipped) {
      await opts.onStep("human_review", `${opts.page.label}: inspeção indisponível — revisão humana`);
      result.url = url;
      return result;
    }
    await opts.onStep(review.approved ? "inspection_approved" : "inspection_rejected", `${opts.page.label}: ${review.score}/10 (${review.reviewer})${review.problems.length ? ` · ${review.problems.slice(0, 3).join("; ").slice(0, 220)}` : ""}`);
    if (review.score >= result.score) { result.url = url; result.score = review.score; }
    if (review.approved) { result.url = url; result.approved = true; return result; }
    correction = `${review.problems.join("; ")}. ${review.correction}`.slice(0, 900);
  }
  return result;
}
