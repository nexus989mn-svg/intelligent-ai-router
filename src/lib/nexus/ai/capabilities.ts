// Catálogo dinâmico: lê a lista de modelos de cada provedor e descobre capacidades.
// Regra: capacidade vinda de METADADOS do provedor ou de TESTE real é confiável; a que vem
// só do nome do modelo fica marcada como "estimada" até ser testada.
import type { Capability } from "./specialties";

export type CapSource = "metadados" | "teste" | "estimado";

export interface CatalogModel {
  provider_slug: string;
  model_id: string;
  name: string;
  context: number | null;
  caps: Partial<Record<Capability, CapSource>>;
  free: boolean | null;
  pricing: { prompt?: number; completion?: number } | null;
  raw_owner?: string | null;
}

const has = (v: unknown, x: string) => Array.isArray(v) && v.map(String).includes(x);

/** Estimativa pelo nome — só usada quando o provedor não informa nada. */
export function estimateCaps(id: string): Partial<Record<Capability, CapSource>> {
  const m = id.toLowerCase();
  const caps: Partial<Record<Capability, CapSource>> = {};
  const set = (c: Capability) => (caps[c] = "estimado");
  if (/whisper|transcri|stt|speech-to-text|asr/.test(m)) {
    set("stt");
    return caps;
  }
  if (/(^|[-/_])(tts|speech|voxtral-.*tts|kokoro|melo|orpheus|playai-tts)/.test(m)) {
    set("tts");
    if (/voxtral.*tts|clone|xtts|chatterbox|f5/.test(m)) set("voice_clone");
    return caps;
  }
  if (/embed|bge-|e5-|gte-|nomic-embed/.test(m)) {
    set("embeddings");
    return caps;
  }
  if (/flux|sdxl|stable-diffusion|dall-?e|imagen|gpt-image|seedream|ideogram|recraft/.test(m)) {
    set("image_gen");
    return caps;
  }
  if (/veo|kling|wan-?2|hunyuan-?video|ltx|seedance|minimax-video|sora/.test(m)) {
    set("video_gen");
    return caps;
  }
  if (/guard|moderation|rerank/.test(m)) return caps;
  set("chat");
  if (
    /coder|code|codestral|devstral|qwen3?-coder|deepseek-(v3|coder)|glm-[45]|kimi|starcoder|codegemma/.test(
      m,
    )
  )
    set("code");
  if (
    /r1|reason|think|qwq|o[134](-|$)|gpt-oss|magistral|deepseek-v3\.[12]|glm-[45]|kimi-k2/.test(m)
  )
    set("reasoning");
  if (
    /vision|vl\b|-vl-|llava|pixtral|gemini|gpt-4o|gpt-4\.1|gpt-5|llama-?4|scout|maverick|gemma-?3|qwen2\.5-vl|qwen3-vl|mistral-(small|medium)-3/.test(
      m,
    )
  )
    set("vision");
  if (
    /llama-?3\.[13]|llama-?4|qwen|mistral|gpt|gemini|command-[ar]|glm|kimi|deepseek|hermes/.test(m)
  )
    set("tools");
  return caps;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Converte a resposta de /models (formato OpenAI, OpenRouter ou Gemini) no catálogo. */
export function parseModelList(providerSlug: string, body: any): CatalogModel[] {
  const list: any[] = Array.isArray(body?.data)
    ? body.data
    : Array.isArray(body?.models)
      ? body.models
      : Array.isArray(body)
        ? body
        : [];
  const out: CatalogModel[] = [];
  const seen = new Set<string>();
  for (const it of list) {
    let id = String(it?.id ?? it?.name ?? "").trim();
    if (!id) continue;
    if (id.startsWith("models/")) id = id.slice(7); // Gemini
    if (seen.has(id)) continue;
    seen.add(id);
    const caps: Partial<Record<Capability, CapSource>> = estimateCaps(id);

    // OpenRouter / OmniRoute com metadados de arquitetura
    const arch = it?.architecture;
    const inMods = arch?.input_modalities ?? it?.input_modalities;
    const outMods = arch?.output_modalities ?? it?.output_modalities;
    if (Array.isArray(inMods) || Array.isArray(outMods)) {
      for (const k of Object.keys(caps)) delete (caps as any)[k];
      if (has(outMods, "text")) caps.chat = "metadados";
      if (has(inMods, "image")) caps.vision = "metadados";
      if (has(outMods, "image")) caps.image_gen = "metadados";
      if (has(outMods, "audio")) caps.tts = "metadados";
      if (has(inMods, "audio") && !has(outMods, "audio")) caps.stt = "metadados";
      if (has(outMods, "video")) caps.video_gen = "metadados";
      const est = estimateCaps(id);
      if (caps.chat && est.code) caps.code = "estimado";
      if (caps.chat && est.reasoning) caps.reasoning = "estimado";
    }
    const params = it?.supported_parameters;
    if (has(params, "tools")) caps.tools = "metadados";
    if (has(params, "reasoning") || has(params, "include_reasoning")) caps.reasoning = "metadados";

    // Gemini: métodos suportados
    const methods = it?.supportedGenerationMethods;
    if (Array.isArray(methods)) {
      if (methods.includes("embedContent")) {
        for (const k of Object.keys(caps)) delete (caps as any)[k];
        caps.embeddings = "metadados";
      } else if (methods.includes("generateContent")) caps.chat = "metadados";
    }

    const p = it?.pricing;
    const prompt = p ? Number(p.prompt) : NaN;
    const completion = p ? Number(p.completion) : NaN;
    const free =
      Number.isFinite(prompt) && Number.isFinite(completion)
        ? prompt === 0 && completion === 0
        : /:free$/.test(id)
          ? true
          : null;

    out.push({
      provider_slug: providerSlug,
      model_id: id,
      name: String(it?.name && it.name !== it.id ? it.name : (it?.displayName ?? id)).replace(
        /^models\//,
        "",
      ),
      context:
        num(it?.context_length) ??
        num(it?.context_window) ??
        num(it?.max_model_len) ??
        num(it?.inputTokenLimit) ??
        num(it?.top_provider?.context_length),
      caps,
      free,
      pricing:
        Number.isFinite(prompt) || Number.isFinite(completion)
          ? {
              prompt: Number.isFinite(prompt) ? prompt * 1e6 : undefined,
              completion: Number.isFinite(completion) ? completion * 1e6 : undefined,
            }
          : null,
      raw_owner: it?.owned_by ?? null,
    });
  }
  return out;
}

/** Junta capacidades novas (descoberta) com as já testadas, sem perder os testes. */
export function mergeCaps(
  previous: Partial<Record<Capability, CapSource>> | null | undefined,
  next: Partial<Record<Capability, CapSource>>,
): Partial<Record<Capability, CapSource>> {
  const out = { ...next };
  for (const [k, v] of Object.entries(previous ?? {})) if (v === "teste") (out as any)[k] = "teste";
  return out;
}

/** Endereço da lista de modelos de cada provedor cadastrado. */
export function modelsEndpoint(
  slug: string,
  baseUrl: string,
): { url: string; auth: "bearer" | "query" } {
  const base = baseUrl.replace(/\/+$/, "");
  if (slug === "gemini") return { url: `${base}/models?pageSize=200`, auth: "query" };
  return { url: `${base}/models`, auth: "bearer" };
}

/**
 * Provedores cadastrados na Nexus que funcionam pelo plano GRATUITO deles.
 * DeepInfra, Fireworks e Novita ficam de fora: só dão crédito inicial e depois cobram.
 */
export const FREE_TIER_PROVIDERS = new Set([
  // Puter: usa o crédito da conta Puter do dono (ele escolheu colocar), fica no fim da fila
  "puter",
  // acesso anônimo, sem conta (catálogo do FreeLLMAPI)
  "llm7",
  "ovh",
  "groq",
  "cerebras",
  "gemini",
  "github",
  "cohere",
  "sambanova",
  "nvidia",
  "cloudflare",
  "mistral",
  "huggingface",
  "pollinations",
  "gtts",
]);

/**
 * A Nexus só usa modelos gratuitos. Regra:
 *  - preço informado pelo provedor manda (0 = grátis, maior que 0 = pago);
 *  - OpenRouter: só os ":free";
 *  - OmniRoute: só modelos/combos marcados como free (ex.: "auto/coding:free");
 *  - demais: grátis se o provedor está na lista de planos gratuitos.
 */
export function isFreeModel(
  slug: string,
  modelId: string,
  free: boolean | null | undefined,
): boolean {
  if (free === true) return true;
  if (free === false) return false;
  if (slug === "openrouter") return /:free$/i.test(modelId);
  if (slug === "omniroute") return /(^|[:/_-])free\b/i.test(modelId);
  // Kilo Gateway: só as rotas ":free" são grátis e anônimas
  if (slug === "kilo") return /:free$/i.test(modelId);
  return FREE_TIER_PROVIDERS.has(slug);
}
