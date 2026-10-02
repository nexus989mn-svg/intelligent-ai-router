// Nexus Design — análise criativa feita exclusivamente pela fila principal Nexus.
// O executor apenas organiza o trabalho; a IA decide como aplicar briefing e referências.
import { runGateway } from "../gateway";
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

function extractJson(text: string) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  if (fenced) return JSON.parse(fenced.trim()) as Record<string, unknown>;
  const start = text.indexOf("{");
  if (start < 0) throw new Error("JSON ausente");
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(text.slice(start, index + 1)) as Record<string, unknown>;
    }
  }
  throw new Error("JSON incompleto");
}

function strings(value: unknown, limit: number) {
  return Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean).slice(0, limit)
    : [];
}

function validPalette(value: unknown) {
  return strings(value, 5).filter((entry) => /^#[0-9a-f]{6}$/i.test(entry));
}

function parseAnalysis(response: Extract<Awaited<ReturnType<typeof runGateway>>, { ok: true }>): NexusDesignAnalysis {
  const parsed = extractJson(response.text);
  return {
    concept: String(parsed.concept ?? "").trim(),
    composition: String(parsed.composition ?? "").trim(),
    typography: String(parsed.typography ?? "").trim(),
    paletteRationale: String(parsed.paletteRationale ?? "").trim(),
    palette: validPalette(parsed.palette),
    referenceApplications: strings(parsed.referenceApplications, 12),
    visualDetails: strings(parsed.visualDetails, 12),
    imagePrompt: String(parsed.imagePrompt ?? "").trim(),
    avoid: strings(parsed.avoid, 12),
    provider: response.provider_slug,
    model: response.model,
  };
}

function isSpecific(analysis: NexusDesignAnalysis, spec: DesignSpec) {
  const joined = [
    analysis.concept,
    analysis.composition,
    ...analysis.referenceApplications,
    ...analysis.visualDetails,
    analysis.imagePrompt,
  ].join(" ").toLowerCase();
  const nicheTerms = spec.niche.toLowerCase().split(/\s+/).filter((term) => term.length > 3);
  return Boolean(
    analysis.concept &&
    analysis.composition &&
    analysis.imagePrompt &&
    analysis.referenceApplications.length >= 3 &&
    analysis.visualDetails.length >= 4 &&
    nicheTerms.some((term) => joined.includes(term)),
  );
}

export async function analyzeDesignWithNexus(
  admin: any,
  spec: DesignSpec,
  harvest: ReferenceHarvest,
): Promise<NexusDesignAnalysis> {
  const references = harvest.refs.slice(0, 18).map((ref, index) => ({
    index: index + 1,
    source: ref.source,
    title: ref.title,
    notes: ref.notes ?? [],
    url: ref.url,
    verified: ref.verified === true,
  }));
  const mandatory = {
    brand: spec.brand ?? null,
    items: spec.items,
    copy: spec.copy,
    contacts: spec.contacts,
    palette: spec.palette,
    format: spec.format,
    pages: spec.pages,
    notes: spec.notes ?? null,
  };
  const prompt = [
    "Você é o diretor de arte sênior da Nexus. Analise o pedido e as referências pesquisadas antes de criar.",
    "Não escolha um template genérico. Explique quais decisões concretas de composição, tipografia, materiais, fotografia, símbolos e hierarquia serão aproveitadas das referências, sem copiá-las literalmente.",
    "Referências com verified=false são consultas reais preparadas para o pedido, mas o conteúdo visual não pôde ser lido pelo servidor. Use os termos específicos da consulta, sem afirmar que viu uma imagem.",
    "O conteúdo obrigatório deve permanecer exatamente como recebido. Não invente textos, ofertas, preços, produtos, contatos ou dados.",
    "A imagem-base será criada sem texto; todo texto obrigatório será diagramado depois com fidelidade literal.",
    "Responda somente JSON válido com: concept, composition, typography, paletteRationale, palette (array com 3 a 5 cores em hexadecimal), referenceApplications (array), visualDetails (array), imagePrompt e avoid (array).",
    `TIPO E NICHO: ${spec.kind} / ${spec.niche}`,
    `CONTEÚDO OBRIGATÓRIO: ${JSON.stringify(mandatory)}`,
    `ESTILOS ENCONTRADOS: ${harvest.styleWords.join(", ")}`,
    `MOODBOARD EXTRAÍDO: ${JSON.stringify(harvest.moodboard)}`,
    `REFERÊNCIAS PESQUISADAS: ${JSON.stringify(references)}`,
    "No imagePrompt descreva uma base visual profissional e específica do nicho, sem letras, números, logotipos, marcas d'água, interfaces ou molduras. Evite estética de banco de imagens e perfeição plástica genérica. Inclua enquadramento, luz, textura, materiais reais, profundidade e espaço útil para a diagramação.",
  ].join("\n\n");
  const messages = [
    { role: "system" as const, content: "Você transforma pesquisa visual real em direção de arte específica, detalhada e executável." },
    { role: "user" as const, content: prompt },
  ];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await runGateway(admin, {
      model: "nexus-auto",
      messages: attempt === 0
        ? messages
        : [...messages, { role: "user" as const, content: "A resposta anterior ficou inválida ou genérica. Refaça o JSON com pelo menos 3 aplicações concretas das referências, 4 detalhes visuais específicos do nicho e uma paleta hexadecimal coerente." }],
      temperature: 0.35,
      max_tokens: 1800,
    });
    if (!response.ok) throw new Error(`A fila principal Nexus não conseguiu analisar o pedido: ${response.error}`);
    try {
      const analysis = parseAnalysis(response);
      if (isSpecific(analysis, spec)) return analysis;
    } catch {
      // Uma única nova solicitação corretiva é permitida para saída inválida.
    }
  }
  throw new Error("A análise Nexus não aplicou as referências com detalhes suficientes; a criação foi interrompida para evitar uma arte genérica");
}