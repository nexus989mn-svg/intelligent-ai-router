// Nexus Design — Direção de arte. Transforma pedido + referências pesquisadas
// em um briefing visual detalhado (conceito, paleta, tipografia, receita
// anti-genérico e prompt por peça). Sem template fixo: tudo deriva das
// referências lidas na hora. Server-only.

import type { DesignSpec } from "./brief";
import type { DesignReference } from "./references.server";
import type { NexusDesignAnalysis } from "./analyst.server";
import { catalogPageItems } from "./catalog-layout";
import { playbookFor } from "./skills";

export interface ArtDirection {
  concept: string;
  palette: string[];
  typography: string;
  layout: string;
  styleWords: string[];
  /** decisões concretas tiradas das referências (o "como fazer") */
  recipe: string[];
  pages: { page: number; label: string; prompt: string }[];
  negative: string;
  checklist: string[];
  /** resumo das referências efetivamente consultadas */
  referenceSummary?: string;
  /** famílias seguras usadas pelo compositor vetorial */
  titleFamily?: string;
  bodyFamily?: string;
  /** detalhes concretos que diferenciam esta peça do resultado genérico */
  visualDetails?: string[];
}

function fallbackDirection(
  spec: DesignSpec,
  styleWords: string[],
  refs: DesignReference[],
  moodboard: string[],
): ArtDirection {
  // Paleta do cliente > paleta do playbook do nicho (antes caía sempre em preto/amarelo).
  const playbook = playbookFor(spec.niche, spec.notes ?? "");
  const palette = spec.palette.length ? spec.palette : playbook.palette;
  const brand = spec.brand ?? spec.niche;
  const recipe = [
    `composição derivada das referências: ${
      moodboard.slice(0, 3).join(" / ") ||
      refs
        .slice(0, 3)
        .map((r) => r.source)
        .join(", ")
    }`,
    "grid assimétrico com margem generosa e um único ponto focal",
    `símbolo vetorial original relacionado ao nicho ${spec.niche}`,
    "hierarquia tipográfica em 3 níveis: título display, subtítulo, preço/detalhe",
  ];
  const visualDetails = nicheDetails(spec.niche, spec.kind, spec.notes);
  const base = `${styleWords.join(", ")} ${spec.niche} ${spec.kind} design, paleta ${palette.join(
    " ",
  )}, ${recipe.join(", ")}`;
  const pages = Array.from({ length: spec.pages }, (_, i) => ({
    page: i + 1,
    label: `peça ${i + 1}`,
    prompt: `${base}. Página ${i + 1} de ${spec.pages} para ${brand}. ${
      spec.items[i] ? `Destaque: ${spec.items[i]}.` : ""
    } ${spec.copy[0] ?? ""}`.trim(),
  }));
  return {
    concept: `${brand} — direção ${styleWords.slice(0, 3).join(" + ")} construída a partir de ${refs.length} referências reais`,
    palette,
    typography: "display grotesk para títulos + humanista para textos",
    layout:
      spec.kind === "menu"
        ? "grid de duas colunas com blocos de preço"
        : "grid modular assimétrico",
    styleWords,
    recipe,
    pages,
    negative:
      "arte genérica de IA, template pronto, texto embaralhado, marca d'água, deformações, clipart, gradiente roxo padrão",
    checklist: [],
    referenceSummary: refs
      .slice(0, 4)
      .map((ref) => `${ref.source}: ${ref.title}`)
      .join(" · "),
    titleFamily:
      styleWords.includes("elegant") || styleWords.includes("editorial")
        ? "Georgia, serif"
        : playbook.titleFamily,
    bodyFamily: playbook.bodyFamily,
    visualDetails,
  };
}

function nicheDetails(niche: string, kind: DesignSpec["kind"], notes?: string) {
  const key = niche.toLowerCase();
  const details = /barbear/.test(key)
    ? [
        "lâmina navalha geométrica",
        "pente com dentes finos",
        "listras clássicas de barber pole",
        "selo de corte preciso",
      ]
    : /pizza|restaurante|caf[eé]|confeitaria|hamburg/.test(key)
      ? [
          "ingredientes desenhados em linha",
          "selos de preparo artesanal",
          "divisores inspirados em cardápios",
          "marcadores claros para preços",
        ]
      : /cl[ií]nica|odonto|est[eé]tica/.test(key)
        ? [
            "linhas clínicas precisas",
            "símbolo de cuidado original",
            "módulos informativos limpos",
            "selo de atendimento",
          ]
        : /academia|fitness/.test(key)
          ? [
              "linhas de movimento",
              "marcadores de intensidade",
              "pesos geométricos",
              "numeração esportiva",
            ]
          : /moda|joalheria/.test(key)
            ? [
                "monograma editorial",
                "filetes finos",
                "etiqueta de coleção",
                "composição de revista",
              ]
            : [
                "símbolo próprio do segmento",
                "microdetalhes editoriais",
                "selos informativos",
                "grid de conteúdo autoral",
              ];
  details.push(
    kind === "menu" || kind === "catalog"
      ? "grade específica para itens e valores"
      : "ponto focal específico para a oferta",
  );
  if (notes) details.push(`orientação do cliente aplicada: ${notes.slice(0, 180)}`);
  return details;
}

/** Gera a direção de arte detalhada para o pedido, a partir das referências. */
export async function buildArtDirection(
  spec: DesignSpec,
  refs: DesignReference[],
  styleWords: string[],
  moodboard: string[] = [],
  paletteHints: string[] = [],
  nexusAnalysis?: NexusDesignAnalysis,
): Promise<ArtDirection> {
  const fallback = fallbackDirection(spec, styleWords, refs, moodboard);
  const requestedPalette = spec.palette.length
    ? spec.palette
    : nexusAnalysis?.palette.length
      ? nexusAnalysis.palette
      : paletteHints;
  const palette = requestedPalette.length ? requestedPalette.slice(0, 4) : fallback.palette;
  const referenceNotes = refs
    .flatMap((ref) => ref.notes ?? [ref.title])
    .filter(Boolean)
    .slice(0, 8);
  const recipe = nexusAnalysis
    ? [
        ...nexusAnalysis.referenceApplications,
        nexusAnalysis.composition,
        nexusAnalysis.paletteRationale,
        "tipografia final aplicada separadamente para preservar todo conteúdo obrigatório sem erros",
        "nenhum conteúdo adicional além do briefing do cliente",
      ]
    : [
        `hierarquia derivada de ${styleWords.slice(0, 4).join(", ") || "editorial premium"}`,
        `pesquisa consultada em ${[...new Set(refs.map((ref) => ref.source))].slice(0, 6).join(", ")}`,
        spec.kind === "menu" || spec.kind === "catalog"
          ? "grade editorial com leitura rápida de todos os itens e preços"
          : "composição assimétrica com marca dominante e respiro controlado",
        `motivo vetorial original relacionado ao nicho ${spec.niche}`,
        "tipografia aplicada como texto vetorial legível, sem texto sintetizado em imagem",
        "nenhum conteúdo adicional além do briefing do cliente",
      ];
  const pinterestNotes = refs
    .filter((ref) => ref.source === "pinterest")
    .flatMap((ref) => ref.notes ?? [ref.title])
    .filter(Boolean)
    .slice(0, 6);
  const pageCompositions = [
    "plano próximo, assunto principal deslocado para o terço direito e área limpa à esquerda",
    "plano médio, composição diagonal com profundidade e área limpa no terço inferior",
    "vista de cima ou composição frontal, elementos organizados em ritmo editorial e área limpa central",
    "detalhe macro de material e acabamento, contraste forte e área limpa no terço superior",
  ];
  const pages = fallback.pages.map((page) => {
    const pageItems =
      spec.kind === "catalog" || spec.kind === "menu"
        ? catalogPageItems(spec, page.page)
        : spec.items.filter((_, index) => index % spec.pages === page.page - 1);
    const focus = pageItems.length
      ? pageItems.join("; ")
      : (spec.copy[page.page - 1] ?? spec.brand ?? spec.niche);
    const referenceUse =
      nexusAnalysis?.referenceApplications[
        (page.page - 1) % Math.max(1, nexusAnalysis.referenceApplications.length)
      ] ??
      referenceNotes[page.page - 1] ??
      "";
    const detail =
      nexusAnalysis?.visualDetails[
        (page.page - 1) % Math.max(1, nexusAnalysis.visualDetails.length)
      ] ??
      fallback.visualDetails?.[page.page - 1] ??
      "";
    const base = nexusAnalysis?.imagePrompt || page.prompt;
    return {
      ...page,
      label: spec.pages > 1 ? `${page.label} · ${String(focus).slice(0, 48)}` : page.label,
      prompt: [
        base,
        `Assunto visual exclusivo desta página: ${focus}`,
        spec.kind === "catalog" || spec.kind === "menu"
          ? "Fotografia ou ilustração de apoio em módulo próprio; a diagramação editorial não deve virar uma foto de fundo com textos por cima"
          : pageCompositions[(page.page - 1) % pageCompositions.length],
        referenceUse ? `Aplicar desta referência apenas esta decisão visual: ${referenceUse}` : "",
        detail ? `Detalhe obrigatório: ${detail}` : "",
        `Esta página deve ser visualmente diferente das demais; variação ${page.page} de ${spec.pages}`,
        `Evitar: ${nexusAnalysis?.avoid.join(", ") ?? fallback.negative}`,
      ]
        .filter(Boolean)
        .join(". "),
    };
  });
  return {
    ...fallback,
    concept:
      nexusAnalysis?.concept ??
      `${spec.brand ?? spec.niche} — ${styleWords.slice(0, 3).join(" + ") || "direção editorial"}`,
    palette,
    typography: nexusAnalysis?.typography || fallback.typography,
    layout: nexusAnalysis?.composition || fallback.layout,
    recipe,
    referenceSummary: [...pinterestNotes, ...referenceNotes]
      .filter((value, index, values) => values.indexOf(value) === index)
      .slice(0, 10)
      .join(" · "),
    visualDetails: nexusAnalysis?.visualDetails.length
      ? nexusAnalysis.visualDetails
      : nicheDetails(spec.niche, spec.kind, spec.notes),
    pages,
  };
}
