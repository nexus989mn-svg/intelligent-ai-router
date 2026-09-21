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
  referenceApplications: string[];
  visualDetails: string[];
  imagePrompt: string;
  avoid: string[];
  provider: string;
  model: string;
}

function extractJson(text: string) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  const candidate = fenced ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(candidate) as Record<string, unknown>;
}

function strings(value: unknown, limit: number) {
  return Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean).slice(0, limit)
    : [];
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
    "O conteúdo obrigatório deve permanecer exatamente como recebido. Não invente textos, ofertas, preços, produtos, contatos ou dados.",
    "A imagem-base será criada sem texto; todo texto obrigatório será diagramado depois com fidelidade literal.",
    "Responda somente JSON válido com: concept, composition, typography, paletteRationale, referenceApplications (array), visualDetails (array), imagePrompt e avoid (array).",
    `TIPO E NICHO: ${spec.kind} / ${spec.niche}`,
    `CONTEÚDO OBRIGATÓRIO: ${JSON.stringify(mandatory)}`,
    `ESTILOS ENCONTRADOS: ${harvest.styleWords.join(", ")}`,
    `MOODBOARD EXTRAÍDO: ${JSON.stringify(harvest.moodboard)}`,
    `REFERÊNCIAS PESQUISADAS: ${JSON.stringify(references)}`,
    "No imagePrompt descreva uma base visual profissional, específica do nicho, sem letras, números, logotipos, marcas d'água, interfaces ou molduras. Inclua enquadramento, luz, textura, materiais e espaço útil para a diagramação.",
  ].join("\n\n");

  const response = await runGateway(admin, {
    model: "nexus-auto",
    messages: [
      { role: "system", content: "Você transforma pesquisa visual real em direção de arte específica, detalhada e executável." },
      { role: "user", content: prompt },
    ],
    temperature: 0.35,
    max_tokens: 1800,
  });
  if (!response.ok) {
    throw new Error(`A fila principal Nexus não conseguiu analisar o pedido: ${response.error}`);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = extractJson(response.text);
  } catch {
    throw new Error("A fila principal Nexus retornou uma direção de arte inválida; a criação foi interrompida para não entregar algo genérico");
  }
  const analysis: NexusDesignAnalysis = {
    concept: String(parsed.concept ?? "").trim(),
    composition: String(parsed.composition ?? "").trim(),
    typography: String(parsed.typography ?? "").trim(),
    paletteRationale: String(parsed.paletteRationale ?? "").trim(),
    referenceApplications: strings(parsed.referenceApplications, 12),
    visualDetails: strings(parsed.visualDetails, 12),
    imagePrompt: String(parsed.imagePrompt ?? "").trim(),
    avoid: strings(parsed.avoid, 12),
    provider: response.provider_slug,
    model: response.model,
  };
  if (!analysis.concept || !analysis.composition || !analysis.imagePrompt || analysis.referenceApplications.length === 0) {
    throw new Error("A análise Nexus não detalhou como usar as referências; a criação foi interrompida para evitar uma arte genérica");
  }
  return analysis;
}