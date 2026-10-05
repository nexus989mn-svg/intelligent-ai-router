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
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean).slice(0, limit);
  }
  if (typeof value === "string") {
    return value
      .split(/\n+|\s*[;•]\s*/)
      .map((item) => item.replace(/^[-*\d.)\s]+/, "").trim())
      .filter(Boolean)
      .slice(0, limit);
  }
  return [];
}

function validPalette(value: unknown) {
  const entries = strings(value, 8).flatMap((entry) => entry.match(/#[0-9a-f]{6}/gi) ?? []);
  return [...new Set(entries.map((entry) => entry.toUpperCase()))].slice(0, 5);
}

function field(parsed: Record<string, unknown>, ...names: string[]) {
  for (const name of names) {
    const value = parsed[name];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function parseAnalysis(response: Extract<Awaited<ReturnType<typeof runGateway>>, { ok: true }>): NexusDesignAnalysis {
  const parsed = extractJson(response.text);
  return {
    concept: String(field(parsed, "concept", "conceito", "c") ?? "").trim(),
    composition: String(field(parsed, "composition", "composicao", "composição", "o") ?? "").trim(),
    typography: String(field(parsed, "typography", "tipografia", "t") ?? "").trim(),
    paletteRationale: String(field(parsed, "paletteRationale", "palette_rationale", "justificativaPaleta", "justificativa_paleta", "h") ?? "").trim(),
    palette: validPalette(field(parsed, "palette", "paleta", "colors", "cores", "p")),
    referenceApplications: strings(field(parsed, "referenceApplications", "reference_applications", "aplicacoesReferencias", "aplicacoes_referencias", "r"), 12),
    visualDetails: strings(field(parsed, "visualDetails", "visual_details", "detalhesVisuais", "detalhes_visuais", "d"), 12),
    imagePrompt: String(field(parsed, "imagePrompt", "image_prompt", "promptImagem", "prompt_imagem", "i") ?? "").trim(),
    avoid: strings(field(parsed, "avoid", "evitar", "negative", "negativo", "a"), 12),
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
  const requestedSignals = [spec.niche, spec.brand, ...spec.items.slice(0, 4), ...spec.copy.slice(0, 2)]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/))
    .filter((term) => term.length > 3);
  const normalized = joined.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const concreteReferences = analysis.referenceApplications.filter((entry) => entry.length >= 24);
  const concreteDetails = analysis.visualDetails.filter((entry) => entry.length >= 12);
  return Boolean(
    analysis.concept.length >= 20 &&
    analysis.composition.length >= 30 &&
    analysis.typography.length >= 12 &&
    analysis.imagePrompt.length >= 80 &&
    analysis.palette.length >= 3 &&
    concreteReferences.length >= 3 &&
    concreteDetails.length >= 4 &&
    requestedSignals.some((term) => normalized.includes(term)),
  );
}

function validationFeedback(analysis: NexusDesignAnalysis, spec: DesignSpec) {
  const missing: string[] = [];
  if (analysis.concept.length < 20) missing.push("conceito específico");
  if (analysis.composition.length < 30) missing.push("composição executável");
  if (analysis.typography.length < 12) missing.push("tipografia");
  if (analysis.palette.length < 3) missing.push("3 a 5 cores hexadecimais");
  if (analysis.referenceApplications.filter((entry) => entry.length >= 24).length < 3) missing.push("3 aplicações concretas das referências");
  if (analysis.visualDetails.filter((entry) => entry.length >= 12).length < 4) missing.push("4 detalhes visuais específicos");
  if (analysis.imagePrompt.length < 80) missing.push("prompt de imagem detalhado");
  const expected = [spec.niche, spec.brand, ...spec.items.slice(0, 2)].filter(Boolean).join(", ");
  return `Corrija estes campos: ${missing.join("; ") || "fidelidade ao pedido"}. Cite concretamente pelo menos um destes sinais do pedido: ${expected}.`;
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
    "Responda somente um objeto JSON compacto e completo, em uma linha, sem markdown nem comentários.",
    "Use exatamente estas chaves curtas: c=conceito, o=composição, t=tipografia, h=justificativa da paleta, p=paleta, r=aplicações das referências, d=detalhes visuais, i=prompt da imagem, a=itens a evitar.",
    "Limites obrigatórios: c até 120 caracteres; o até 180; t até 100; h até 100; p com 3 a 5 cores hexadecimais; r com exatamente 3 itens de 40 a 110 caracteres; d com exatamente 4 itens de 20 a 80 caracteres; i entre 120 e 350 caracteres; a com até 6 itens de até 35 caracteres. A resposta inteira deve ficar abaixo de 950 tokens.",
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
  let lastReason = "resposta vazia";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await runGateway(admin, {
      model: "nexus-auto",
      messages: attempt === 0 ? messages : [
        ...messages,
        { role: "user" as const, content: `A tentativa anterior foi rejeitada e não será reenviada porque pode estar truncada. ${lastReason} Gere novamente o objeto JSON completo, compacto e dentro dos limites informados.` },
      ],
      temperature: 0.2,
      max_tokens: 1000,
    });
    if (!response.ok) throw new Error(`A fila principal Nexus não conseguiu analisar o pedido: ${response.error}`);
    try {
      const analysis = parseAnalysis(response);
      if (isSpecific(analysis, spec)) return analysis;
      lastReason = validationFeedback(analysis, spec);
    } catch (error) {
      lastReason = `JSON inválido: ${error instanceof Error ? error.message : String(error)}.`;
    }
  }
  throw new Error(`A análise Nexus não ficou completa após 3 tentativas; a criação foi interrompida para evitar arte genérica. ${lastReason}`);
}