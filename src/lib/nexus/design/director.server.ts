// Nexus Design — Direção de arte. Transforma pedido + referências pesquisadas
// em um briefing visual detalhado (conceito, paleta, tipografia, receita
// anti-genérico e prompt por peça). Sem template fixo: tudo deriva das
// referências lidas na hora. Server-only.

import type { DesignSpec } from "./brief";
import type { DesignReference } from "./references.server";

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
}

function fallbackDirection(
  spec: DesignSpec,
  styleWords: string[],
  refs: DesignReference[],
  moodboard: string[],
): ArtDirection {
  const palette = spec.palette.length ? spec.palette : ["#111111", "#FFD700", "#FFFFFF"];
  const brand = spec.brand ?? spec.niche;
  const recipe = [
    `composição derivada das referências: ${moodboard.slice(0, 3).join(" / ") || refs.slice(0, 3).map((r) => r.source).join(", ")}`,
    "grid assimétrico com margem generosa e um único ponto focal",
    `símbolo vetorial original relacionado ao nicho ${spec.niche}`,
    "hierarquia tipográfica em 3 níveis: título display, subtítulo, preço/detalhe",
  ];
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
    layout: spec.kind === "menu" ? "grid de duas colunas com blocos de preço" : "grid modular assimétrico",
    styleWords,
    recipe,
    pages,
    negative:
      "arte genérica de IA, template pronto, texto embaralhado, marca d'água, deformações, clipart, gradiente roxo padrão",
    checklist: [],
    referenceSummary: refs.slice(0, 4).map((ref) => `${ref.source}: ${ref.title}`).join(" · "),
    titleFamily: styleWords.includes("elegant") || styleWords.includes("editorial") ? "Georgia, serif" : "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
  };
}

/** Gera a direção de arte detalhada para o pedido, a partir das referências. */
export async function buildArtDirection(
  spec: DesignSpec,
  refs: DesignReference[],
  styleWords: string[],
  moodboard: string[] = [],
  paletteHints: string[] = [],
): Promise<ArtDirection> {
  const fallback = fallbackDirection(spec, styleWords, refs, moodboard);
  const requestedPalette = spec.palette.length ? spec.palette : paletteHints;
  const palette = requestedPalette.length ? requestedPalette.slice(0, 4) : fallback.palette;
  const referenceNotes = refs
    .flatMap((ref) => ref.notes ?? [ref.title])
    .filter(Boolean)
    .slice(0, 8);
  const recipe = [
    `hierarquia derivada de ${styleWords.slice(0, 4).join(", ") || "editorial premium"}`,
    `pesquisa consultada em ${[...new Set(refs.map((ref) => ref.source))].slice(0, 6).join(", ")}`,
    spec.kind === "menu" || spec.kind === "catalog"
      ? "grade editorial com leitura rápida de todos os itens e preços"
      : "composição assimétrica com marca dominante e respiro controlado",
    `motivo vetorial original relacionado ao nicho ${spec.niche}`,
    "tipografia aplicada como texto vetorial legível, sem texto sintetizado em imagem",
    "nenhum conteúdo adicional além do briefing do cliente",
  ];
  return {
    ...fallback,
    concept: `${spec.brand ?? spec.niche} — ${styleWords.slice(0, 3).join(" + ") || "direção editorial"}`,
    palette,
    recipe,
    referenceSummary: referenceNotes.join(" · "),
  };
}
