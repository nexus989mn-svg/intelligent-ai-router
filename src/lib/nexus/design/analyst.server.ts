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

function validate(parsed: Record<string, unknown>, spec: DesignSpec): NexusDesignAnalysis {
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
    provider: "lovable-ai",
    model: MODEL,
  };
  const combined = [analysis.concept, analysis.composition, analysis.imagePrompt, ...analysis.referenceApplications, ...analysis.visualDetails]
    .join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const signals = [spec.niche, spec.brand, ...spec.items.slice(0, 4)].filter(Boolean).flatMap((value) => String(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/)).filter((term) => term.length > 3);
  if (analysis.concept.length < 20 || analysis.composition.length < 40 || analysis.typography.length < 12 || analysis.palette.length < 3 || analysis.referenceApplications.length < 3 || analysis.visualDetails.length < 4 || analysis.imagePrompt.length < 140 || !signals.some((signal) => combined.includes(signal))) {
    throw new Error("A análise visual não trouxe decisões específicas suficientes");
  }
  return analysis;
}

export async function analyzeDesignWithNexus(
  _admin: any,
  spec: DesignSpec,
  harvest: ReferenceHarvest,
): Promise<NexusDesignAnalysis> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("LOVABLE_API_KEY ausente para análise visual");
  const refs = harvest.refs.filter((reference) => reference.verified && (reference.imageData || reference.imageUrl)).slice(0, 6);
  if (refs.length < 3) throw new Error("A criação exige pelo menos 3 referências visuais verificadas");
  const mandatory = { kind: spec.kind, niche: spec.niche, brand: spec.brand ?? null, items: spec.items, copy: spec.copy, contacts: spec.contacts, format: spec.format, pages: spec.pages, notes: spec.notes ?? null };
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
      { type: "input_text", text: `Produza JSON compacto. PEDIDO: ${JSON.stringify(mandatory)}. Referências na ordem: ${refs.map((ref, index) => `${index + 1}:${ref.source}:${ref.title}`).join(" | ")}. O campo i deve ser um prompt visual de 140-500 caracteres com composição, assunto, materiais, luz, lente, textura e espaço negativo.` },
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