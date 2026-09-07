// Nexus Design — Direção de arte. Transforma pedido + referências em um
// briefing visual detalhado (conceito, paleta, tipografia e prompt por peça).
// Server-only. Usa Lovable AI (sem chave do usuário) e cai em heurística se falhar.

import type { DesignSpec } from "./brief";
import type { DesignReference } from "./references.server";

export interface ArtDirection {
  concept: string;
  palette: string[];
  typography: string;
  layout: string;
  styleWords: string[];
  pages: { page: number; label: string; prompt: string }[];
  negative: string;
  checklist: string[];
}

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

function fallbackDirection(
  spec: DesignSpec,
  styleWords: string[],
  refs: DesignReference[],
): ArtDirection {
  const palette = spec.palette.length ? spec.palette : ["#111111", "#FFD700", "#FFFFFF"];
  const brand = spec.brand ?? spec.niche;
  const base = `${styleWords.join(", ")} ${spec.niche} ${spec.kind} design, paleta ${palette.join(
    " ",
  )}, composição de designer profissional, grid tipográfico, hierarquia clara, fotografia de produto realista, iluminação de estúdio, sem texto ilegível`;
  const pages = Array.from({ length: spec.pages }, (_, i) => ({
    page: i + 1,
    label: `peça ${i + 1}`,
    prompt: `${base}. Página ${i + 1} de ${spec.pages} para ${brand}. ${
      spec.items[i] ? `Destaque: ${spec.items[i]}.` : ""
    } ${spec.copy[0] ?? ""}`.trim(),
  }));
  return {
    concept: `${brand} — direção ${styleWords.slice(0, 3).join(" + ")} inspirada em ${refs
      .slice(0, 3)
      .map((r) => r.source)
      .join(", ")}`,
    palette,
    typography: "sans-serif geométrica para títulos + humanista para textos",
    layout: spec.kind === "menu" ? "grid de duas colunas com blocos de preço" : "grid modular 12 col",
    styleWords,
    pages,
    negative: "arte genérica de IA, texto embaralhado, marca d'água, deformações, clipart",
    checklist: [],
  };
}

/** Gera a direção de arte detalhada para o pedido. */
export async function buildArtDirection(
  spec: DesignSpec,
  refs: DesignReference[],
  styleWords: string[],
): Promise<ArtDirection> {
  const key = process.env["LOVABLE_API_KEY"];
  const fallback = fallbackDirection(spec, styleWords, refs);
  if (!key) return fallback;

  const system = `Você é diretor de arte sênior. Recebe um pedido de cliente e referências reais de Behance/Dribbble/Pinterest.
Devolva SOMENTE JSON válido com as chaves: concept, palette (array de hex), typography, layout, styleWords (array), negative, pages (array de { page, label, prompt }).
Cada prompt deve ser em inglês, altamente específico do nicho, citando composição, enquadramento, luz, materiais, estilo tipográfico e o que aparece na peça. Nunca genérico. Nunca mencione "AI".`;

  const user = JSON.stringify({
    tipo: spec.kind,
    nicho: spec.niche,
    marca: spec.brand,
    itens: spec.items,
    textos: spec.copy,
    contatos: spec.contacts,
    paleta: spec.palette,
    formato: spec.format,
    pecas: spec.pages,
    observacoes: spec.notes,
    referencias: refs.map((r) => ({ fonte: r.source, titulo: r.title, palavras: r.keywords })),
    estilos_dominantes: styleWords,
  });

  try {
    const res = await fetch(GATEWAY, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
      body: JSON.stringify({
        model: "google/gemini-3.7-flash",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as any;
    const raw = data?.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(String(raw).replace(/^```json|```$/g, "").trim());
    const pages = Array.isArray(parsed.pages) && parsed.pages.length
      ? parsed.pages.slice(0, spec.pages).map((p: any, i: number) => ({
          page: Number(p.page ?? i + 1),
          label: String(p.label ?? `peça ${i + 1}`),
          prompt: String(p.prompt ?? fallback.pages[i]?.prompt ?? ""),
        }))
      : fallback.pages;
    while (pages.length < spec.pages) {
      const i = pages.length;
      pages.push(fallback.pages[i] ?? { page: i + 1, label: `peça ${i + 1}`, prompt: fallback.pages[0].prompt });
    }
    return {
      concept: String(parsed.concept ?? fallback.concept),
      palette: Array.isArray(parsed.palette) && parsed.palette.length ? parsed.palette.map(String) : fallback.palette,
      typography: String(parsed.typography ?? fallback.typography),
      layout: String(parsed.layout ?? fallback.layout),
      styleWords: Array.isArray(parsed.styleWords) ? parsed.styleWords.map(String) : styleWords,
      pages,
      negative: String(parsed.negative ?? fallback.negative),
      checklist: [],
    };
  } catch {
    return fallback;
  }
}
