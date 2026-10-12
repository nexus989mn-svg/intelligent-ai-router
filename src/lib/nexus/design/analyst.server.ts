// Nexus Design — análise multimodal compacta de referências visuais reais.
import type { DesignSpec } from "./brief";
import type { ReferenceHarvest } from "./references.server";

export interface NexusDesignAnalysis {
  concept: string;
  composition: string;
  typography: string;
  paletteRationale: string;
  palette: string[];
  referenceApplications: string[];
  visualDetails: string[];
  imagePrompt: string;
  avoid: string[];
  provider: string;
  model: string;
}

const MODEL = "openai/gpt-6-astra";
const GATEWAY = "https://ai.gateway.lovable.dev/v1";

const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    c: { type: "string" },
    o: { type: "string" },
    t: { type: "string" },
    h: { type: "string" },
    p: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
    r: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
    d: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 8 },
    i: { type: "string" },
    a: { type: "array", items: { type: "string" }, maxItems: 8 },
  },
  required: ["c", "o", "t", "h", "p", "r", "d", "i", "a"],
};

function validPalette(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((entry) => String(entry).match(/#[0-9a-f]{6}/gi) ?? []).map((entry) => entry.toUpperCase()))].slice(0, 5);
}

function strings(value: unknown, limit: number) {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean).slice(0, limit) : [];
}

function parseOutput(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null) return value as Record<string, unknown>;
  if (typeof value !== "string") throw new Error("Resposta visual sem JSON");
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Resposta visual sem JSON");
  return JSON.parse(value.slice(start, end + 1)) as Record<string, unknown>;
}

async function readResponsesStream(response: Response) {
  if (!response.body) throw new Error("A análise visual retornou resposta vazia");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let text = "";
  let errorMessage = "";
  const consume = (block: string) => {
    for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === "[DONE]") continue;
      try {
        const event = JSON.parse(raw) as any;
        if (event.type === "response.output_text.delta") text += String(event.delta ?? "");
        if (event.type === "response.completed" && !text) text = String(event.response?.output_text ?? "");
        if (event.type === "error" || event.type === "response.failed") errorMessage = event.error?.message ?? event.response?.error?.message ?? "Falha na análise visual";
      } catch { /* keep reading complete SSE frames */ }
    }
  };
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += chunk.value;
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop() ?? "";
    blocks.forEach(consume);
  }
  if (pending.trim()) consume(pending);
  if (errorMessage) throw new Error(errorMessage);
  return text;
}

function validate(parsed: Record<string, unknown>, spec: DesignSpec, provider = "lovable-ai", model = MODEL): NexusDesignAnalysis {
  const analysis: NexusDesignAnalysis = {
    concept: String(parsed.c ?? "").trim(),
    composition: String(parsed.o ?? "").trim(),
    typography: String(parsed.t ?? "").trim(),
    paletteRationale: String(parsed.h ?? "").trim(),
    palette: validPalette(parsed.p),
    referenceApplications: strings(parsed.r, 5),
    visualDetails: strings(parsed.d, 8),
    imagePrompt: String(parsed.i ?? "").trim(),
    avoid: strings(parsed.a, 8),
    provider,
    model,
  };
  const combined = [analysis.concept, analysis.composition, analysis.imagePrompt, ...analysis.referenceApplications, ...analysis.visualDetails]
    .join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const signals = [spec.niche, spec.brand, ...spec.items.slice(0, 4)].filter(Boolean).flatMap((value) => String(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/)).filter((term) => term.length > 3);
  if (analysis.concept.length < 20 || analysis.composition.length < 40 || analysis.typography.length < 12 || analysis.palette.length < 3 || analysis.referenceApplications.length < 3 || analysis.visualDetails.length < 4 || analysis.imagePrompt.length < 140 || !signals.some((signal) => combined.includes(signal))) {
    throw new Error("A análise visual não trouxe decisões específicas suficientes");
  }
  return analysis;
}


const KEYS_HINT = 'Chaves JSON: c=conceito, o=composição, t=tipografia, h=justificativa da paleta, p=3-5 cores hex, r=3-5 aplicações das referências, d=4-8 detalhes visuais concretos, i=prompt visual em inglês de 140-500 caracteres sem texto na imagem, a=até 8 itens a evitar.';

function briefPayload(spec: DesignSpec) {
  return { kind: spec.kind, niche: spec.niche, brand: spec.brand ?? null, items: spec.items, copy: spec.copy, contacts: spec.contacts, format: spec.format, pages: spec.pages, notes: spec.notes ?? null };
}

const DIRECTOR = [
  "Você é diretor de arte humano sênior.",
  "Extraia das referências somente princípios observáveis: enquadramento, hierarquia, materiais, iluminação, símbolos e ritmo. Não copie marcas nem layouts.",
  "Use símbolos reconhecíveis do nicho com intenção. Não invente ofertas, preços, contatos ou textos. A imagem-base não deve conter texto.",
  "Para catálogo/cardápio, o campo o deve começar com grade de produtos, editorial assimétrico ou tabela de serviços, conforme as instruções literais do cliente e os pixels das referências. Planeje sequência de leitura, colunas e hierarquia, não uma foto com texto por cima. Campo i descreve apenas a imagem de apoio específica dos produtos, não um ambiente genérico da loja.",
  "Evite resultado genérico, clipart, banco de imagens, template pronto e marca d'água. Responda apenas JSON.",
].join(" ");

async function providerRow(admin: any, slug: string) {
  const { data } = await admin.from("providers").select("slug, enabled, status, default_model, secret_name").eq("slug", slug).maybeSingle();
  if (!data?.enabled || data.status === "no_credit") return null;
  const key = process.env[data.secret_name];
  return key ? { ...data, key } : null;
}

/** 1ª opção: Gemini da aba Provedores, lendo os pixels das referências. */
async function analyzeWithGeminiVision(admin: any, spec: DesignSpec, harvest: ReferenceHarvest) {
  const row = await providerRow(admin, "gemini");
  if (!row) throw new Error("gemini indisponível");
  const model = String(row.default_model || "gemini-2.5-flash").replace(/-image.*$/, "");
  const refs = harvest.refs.filter((ref) => ref.imageData?.startsWith("data:")).slice(0, 4);
  const parts: any[] = [{ text: `${DIRECTOR} ${KEYS_HINT} PEDIDO: ${JSON.stringify(briefPayload(spec))}. Notas das referências: ${harvest.moodboard.slice(0, 8).join(" | ").slice(0, 1200)}` }];
  for (const ref of refs) {
    const [meta, data] = String(ref.imageData).split(",");
    parts.push({ inline_data: { mime_type: meta.match(/data:([^;]+)/)?.[1] ?? "image/png", data } });
  }
  const started = Date.now();
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${row.key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 6144, temperature: 0.7, thinkingConfig: { thinkingBudget: 1024 } } }),
    signal: AbortSignal.timeout(90_000),
  });
  const body = await response.text();
  const { logActivity } = await import("../activity-log.server");
  await logActivity(admin, { queue: "designer", caller: "design:analise", provider: "gemini", model, success: response.ok, latencyMs: Date.now() - started, error: response.ok ? null : body.slice(0, 300) });
  if (!response.ok) throw new Error(`gemini HTTP ${response.status}`);
  const text = (JSON.parse(body).candidates?.[0]?.content?.parts ?? []).map((part: any) => part.text ?? "").join("");
  return validate(parseOutput(text), spec, "gemini", model);
}

/** 2ª opção: fila principal do Gateway Nexus (rotação entre provedores ativos). */
async function analyzeWithGateway(admin: any, spec: DesignSpec, harvest: ReferenceHarvest) {
  const { runGateway } = await import("../gateway");
  const result = await runGateway(admin, {
    messages: [
      { role: "system", content: DIRECTOR },
      { role: "user", content: `${KEYS_HINT} PEDIDO: ${JSON.stringify(briefPayload(spec))}. Referências reais coletadas no navegador (títulos e textos dos pins): ${harvest.moodboard.slice(0, 10).join(" | ").slice(0, 1800)}. Estilos observados: ${harvest.styleWords.join(", ")}.` },
    ],
    max_tokens: 1800,
    temperature: 0.7,
  });
  if (!result.ok) throw new Error(result.error);
  return validate(parseOutput(result.text), spec, `nexus-gateway:${result.provider_slug}`, result.model);
}

const NICHE_LOOK: Record<string, { scene: string; palette: string[]; details: string[]; type: string }> = {
  barbearia: { scene: "moody vintage barbershop interior, leather barber chair, brass details, straight razor and comb on dark walnut counter, warm tungsten light, cinematic shadows", palette: ["#121212", "#C9A24B", "#F2E9DA", "#7A1F1F"], details: ["navalha e pente em metal escovado", "listras de barber pole", "couro e madeira escura", "luz quente lateral com sombras profundas"], type: "serifa display condensada para a marca + grotesca forte para serviços" },
  pizzaria: { scene: "rustic wood-fired pizza on a dark slate, flour dust, fresh basil, glowing oven in the background, overhead warm light", palette: ["#1A120D", "#D9481C", "#F5E6C8", "#3F6B2A"], details: ["massa com bordas tostadas", "forno a lenha ao fundo", "farinha e manjericão", "madeira rústica"], type: "serifa italiana robusta + sans de leitura rápida para preços" },
  hamburgueria: { scene: "juicy craft burger with melted cheese on dark board, smoke, side fries, dramatic rim light", palette: ["#141010", "#F2A71B", "#F7EFE1", "#B3261E"], details: ["queijo derretendo", "fumaça leve", "tábua de madeira", "luz de recorte dramática"], type: "display bold condensada + sans robusta" },
  cafeteria: { scene: "specialty coffee cup with latte art on light wood, coffee beans, soft morning window light", palette: ["#2B1D14", "#C08A5B", "#F4ECE1", "#6E7F5C"], details: ["latte art", "grãos torrados", "vapor suave", "madeira clara"], type: "serifa humanista elegante + sans leve" },
};

/** Última opção, sem tokens: direção determinística baseada no nicho e nas referências coletadas. */
function localAnalysis(spec: DesignSpec, harvest: ReferenceHarvest): NexusDesignAnalysis {
  const key = Object.keys(NICHE_LOOK).find((niche) => spec.niche.toLowerCase().includes(niche));
  const look = key ? NICHE_LOOK[key] : {
    scene: `premium ${spec.niche} environment, authentic materials and tools of the trade, editorial lighting, shallow depth of field`,
    palette: ["#111111", "#D4AF37", "#F5F1EA", "#2F4858"],
    details: [`ferramentas reais do nicho ${spec.niche}`, "materiais autênticos em close", "iluminação editorial", "composição com espaço negativo planejado"],
    type: "display contrastada + sans legível",
  };
  const brand = spec.brand ?? spec.niche;
  return {
    concept: `${brand}: ${spec.kind} autoral para ${spec.niche}, inspirado em ${harvest.refs.length} referências reais do nicho`,
    composition: "assunto principal no terço direito, área limpa à esquerda para marca, serviços e preços, hierarquia em três níveis e margens generosas",
    typography: look.type,
    paletteRationale: "paleta extraída do repertório visual do nicho, com alto contraste para leitura dos preços",
    palette: spec.palette.length >= 3 ? spec.palette : look.palette,
    referenceApplications: harvest.moodboard.slice(0, 3).map((note) => `aplicar enquadramento e materiais observados em: ${note}`).concat(["hierarquia tipográfica forte", "ritmo editorial"]).slice(0, 5),
    visualDetails: [...look.details, ...(spec.notes ? [spec.notes.slice(0, 120)] : [])].slice(0, 8),
    imagePrompt: `${look.scene}, professional advertising photography for ${spec.niche} brand ${brand}, ${harvest.styleWords.join(", ")}, high detail, 85mm lens, rich textures, clean negative space on the left, no text, no letters, no logo, no watermark`,
    avoid: ["texto na imagem", "marca d'água", "clipart", "banco de imagens genérico", "pessoas deformadas", "logotipos de terceiros"],
    provider: "nexus-local",
    model: "nexus-art-director-local",
  };
}

/**
 * Análise criativa com cascata: provedores da aba Provedores primeiro, depois
 * a fila principal do Gateway, depois o Lovable AI (segunda opção paga) e, por
 * fim, a direção local sem tokens. Nunca trava a criação.
 */
export async function analyzeDesignWithNexus(
  admin: any,
  spec: DesignSpec,
  harvest: ReferenceHarvest,
): Promise<NexusDesignAnalysis & { attempts?: string[] }> {
  const attempts: string[] = [];
  const steps: [string, () => Promise<NexusDesignAnalysis>][] = [
    ["gemini-vision", () => analyzeWithGeminiVision(admin, spec, harvest)],
    ["gateway", () => analyzeWithGateway(admin, spec, harvest)],
  ];
  for (const [name, run] of steps) {
    try {
      return { ...(await run()), attempts };
    } catch (error) {
      attempts.push(`${name}: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
    }
  }
  return { ...localAnalysis(spec, harvest), attempts };
}

// Desativado: nenhum modelo pago no Designer.
export async function analyzeWithLovable(
  _admin: any,
  spec: DesignSpec,
  harvest: ReferenceHarvest,
): Promise<NexusDesignAnalysis> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("LOVABLE_API_KEY ausente para análise visual");
  const refs = harvest.refs.filter((reference) => reference.verified && (reference.imageData || reference.imageUrl)).slice(0, 6);
  if (refs.length < 3) throw new Error("A criação exige pelo menos 3 referências visuais verificadas");
  const mandatory = { language: spec.language, kind: spec.kind, niche: spec.niche, brand: spec.brand ?? null, items: spec.items, copy: spec.copy, contacts: spec.contacts, format: spec.format, pages: spec.pages, notes: spec.notes ?? null };
  const instructions = [
    "Você é diretor de arte humano sênior. Analise pixels reais das referências anexadas antes de decidir.",
    "Extraia de cada referência somente princípios observáveis: enquadramento, hierarquia, materiais, iluminação, símbolos e ritmo. Não copie marcas nem layouts.",
    "Se o nicho usar símbolos culturalmente reconhecíveis, incorpore-os com intenção. Exemplo: barbearia pode usar barber pole, navalha, pente, caveira ou tipografia de barbershop quando coerente com o pedido.",
    "Para logo, crie conceito de símbolo original e escalável a partir do nome e nicho, mesmo quando o cliente fornecer apenas o nome.",
    "Não invente ofertas, preços, contatos ou textos. A imagem-base não deve conter texto; ele será aplicado depois.",
    "Evite resultado genérico, clipart, banco de imagens, template pronto, marca d'água e aparência de outra ferramenta.",
  ].join(" ");
  const input = [{
    role: "user",
    content: [
      { type: "input_text", text: `Produza JSON compacto. Idioma da peça (todo texto visível): ${spec.language}. PEDIDO: ${JSON.stringify(mandatory)}. Referências na ordem: ${refs.map((ref, index) => `${index + 1}:${ref.source}:${ref.title}`).join(" | ")}. O campo i deve ser um prompt visual de 140-500 caracteres com composição, assunto, materiais, luz, lente, textura e espaço negativo.` },
      ...refs.map((reference) => ({ type: "input_image", image_url: reference.imageData ?? reference.imageUrl })),
    ],
  }];
  const response = await fetch(`${GATEWAY}/responses`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({
      model: MODEL,
      input,
      instructions,
      stream: true,
      store: false,
      reasoning: { effort: "medium", summary: "auto" },
      include: ["reasoning.encrypted_content"],
      text: { format: { type: "json_schema", name: "design_analysis", strict: true, schema: ANALYSIS_SCHEMA } },
    }),
  });
  if (!response.ok) throw new Error(`A análise visual Nexus falhou: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  return validate(parseOutput(await readResponsesStream(response)), spec);
}