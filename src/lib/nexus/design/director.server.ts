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
}

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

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
    "fotografia real do produto com luz lateral de estúdio",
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
  const key = process.env["LOVABLE_API_KEY"];
  const fallback = fallbackDirection(spec, styleWords, refs, moodboard);
  if (!key) return fallback;

  const system = `Você é um diretor de arte sênior humano. Recebe o pedido de um cliente e referências reais pesquisadas agora em Behance, Dribbble, Pinterest, Canva, Freepik, Awwwards e Designspiration.
Regras:
- NUNCA use template pronto nem solução genérica de IA. Cada decisão deve nascer das referências recebidas.
- Referências servem para pesquisa visual, nunca devem aparecer como captura, interface, moldura, logo ou marca d'água na arte.
- Todo nome, produto, serviço, preço, contato e texto enviado pelo cliente é obrigatório e deve ser reproduzido literalmente. Não invente conteúdo para preencher espaço.
- Cite decisões concretas em "recipe" (grid, enquadramento, luz, textura, tratamento tipográfico, uso de espaço negativo).
- Devolva SOMENTE JSON válido com as chaves: concept, palette (array de hex), typography, layout, styleWords (array), recipe (array de 4 a 7 decisões), negative, pages (array de { page, label, prompt }).
- Cada prompt em inglês, longo e específico do nicho, descrevendo composição, enquadramento, luz, materiais, tipografia e o conteúdo exato da peça. Nunca mencione "AI".`;

  const user = JSON.stringify({
    tipo: spec.kind,
    nicho: spec.niche,
    marca: spec.brand,
    itens: spec.items,
    textos: spec.copy,
    contatos: spec.contacts,
    paleta_pedida: spec.palette,
    paleta_das_referencias: paletteHints,
    formato: spec.format,
    pecas: spec.pages,
    observacoes: spec.notes,
    referencias: refs.map((r) => ({ fonte: r.source, titulo: r.title, palavras: r.keywords, notas: r.notes })),
    moodboard,
    estilos_dominantes: styleWords,
  });

  try {
    const res = await fetch(GATEWAY, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        reasoning_effort: "medium",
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
      typography: typeof parsed.typography === "object" && parsed.typography
        ? Object.entries(parsed.typography).map(([k, v]) => `${k}: ${v}`).join(" · ")
        : String(parsed.typography ?? fallback.typography),
      layout: typeof parsed.layout === "object" && parsed.layout
        ? Object.entries(parsed.layout).map(([k, v]) => `${k}: ${v}`).join(" · ")
        : String(parsed.layout ?? fallback.layout),
      styleWords: Array.isArray(parsed.styleWords) ? parsed.styleWords.map(String) : styleWords,
      recipe: Array.isArray(parsed.recipe) && parsed.recipe.length ? parsed.recipe.map(String) : fallback.recipe,
      pages,
      negative: String(parsed.negative ?? fallback.negative),
      checklist: [],
    };
  } catch {
    return fallback;
  }
}
