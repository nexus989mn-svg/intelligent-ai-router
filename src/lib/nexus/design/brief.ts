// Nexus Design — leitura do pedido (briefing) do cliente.
// Puro, sem I/O. Garante que cada pedido seja atendido detalhe por detalhe.

export type DesignKind =
  | "catalog"
  | "menu"
  | "logo"
  | "brand_identity"
  | "social_post"
  | "flyer"
  | "video";

export const DESIGN_KINDS: { id: DesignKind; label: string; pages: number }[] = [
  { id: "catalog", label: "Catálogo de produtos", pages: 3 },
  { id: "menu", label: "Cardápio", pages: 2 },
  { id: "logo", label: "Logo", pages: 3 },
  { id: "brand_identity", label: "Identidade visual", pages: 4 },
  { id: "social_post", label: "Post / carrossel", pages: 3 },
  { id: "flyer", label: "Flyer / panfleto", pages: 1 },
  { id: "video", label: "Vídeo curto", pages: 1 },
];

export interface DesignSpec {
  kind: DesignKind;
  /** nicho do cliente: pizzaria, barbearia, moda, clínica… */
  niche: string;
  /** nome da marca / empresa que aparece na arte */
  brand?: string;
  /** itens obrigatórios (produtos, pratos, preços, serviços) */
  items: string[];
  /** paleta pedida pelo cliente */
  palette: string[];
  /** telefone, site, @ do instagram, endereço */
  contacts: string[];
  /** textos obrigatórios (slogan, chamadas) */
  copy: string[];
  /** formato: square, story, a4, wide */
  format: "square" | "story" | "a4" | "wide";
  pages: number;
  language: string;
  notes?: string;
}

const KIND_HINTS: [RegExp, DesignKind][] = [
  [/cat[áa]logo/i, "catalog"],
  [/card[áa]pio|menu/i, "menu"],
  [/identidade\s+visual|manual\s+de\s+marca/i, "brand_identity"],
  [/logo|logotipo|marca/i, "logo"],
  [/v[íi]deo|reels|short/i, "video"],
  [/post|carrossel|instagram|stories?/i, "social_post"],
  [/flyer|panfleto|folheto/i, "flyer"],
];

const FORMAT_HINTS: [RegExp, DesignSpec["format"]][] = [
  [/story|stories|9:16|vertical/i, "story"],
  [/a4|impress|folheto|panfleto/i, "a4"],
  [/wide|16:9|banner|capa/i, "wide"],
];

export function detectKind(text: string, fallback: DesignKind = "catalog"): DesignKind {
  for (const [re, kind] of KIND_HINTS) if (re.test(text)) return kind;
  return fallback;
}

export function defaultPages(kind: DesignKind) {
  return DESIGN_KINDS.find((k) => k.id === kind)?.pages ?? 1;
}

function list(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === "string")
    return value
      .split(/[\n;•]|,\s(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/g)
      .map((v) => v.trim())
      .filter(Boolean);
  return [];
}

/** Normaliza o pedido: aceita texto livre do n8n + campos estruturados. */
export function parseBrief(brief: string, raw: Record<string, unknown> = {}): DesignSpec {
  const text = brief.trim();
  const kind = (raw.kind as DesignKind) ?? detectKind(text);
  const format =
    (raw.format as DesignSpec["format"]) ??
    FORMAT_HINTS.find(([re]) => re.test(text))?.[1] ??
    (kind === "video" ? "story" : kind === "menu" ? "a4" : "square");
  const palette = list(raw.palette ?? raw.colors);
  const hexes = text.match(/#[0-9a-f]{6}/gi) ?? [];

  const pages = Math.min(
    8,
    Math.max(1, Number(raw.pages ?? raw.quantity ?? defaultPages(kind)) || defaultPages(kind)),
  );

  return {
    kind,
    niche: String(raw.niche ?? raw.segment ?? "").trim() || inferNiche(text),
    brand: String(raw.brand ?? raw.company_name ?? "").trim() || undefined,
    items: list(raw.items ?? raw.products ?? raw.dishes),
    palette: [...new Set([...palette, ...hexes])],
    contacts: list(raw.contacts ?? raw.contact),
    copy: list(raw.copy ?? raw.texts ?? raw.slogan),
    format,
    pages: kind === "logo" ? Math.min(4, pages) : pages,
    language: String(raw.language ?? "pt-BR"),
    notes: String(raw.notes ?? "").trim() || undefined,
  };
}

const NICHES = [
  "pizzaria", "hamburgueria", "cafeteria", "restaurante", "padaria", "confeitaria",
  "barbearia", "salão de beleza", "estética", "clínica", "odontologia", "academia",
  "moda", "joalheria", "pet shop", "advocacia", "imobiliária", "automotivo",
  "tecnologia", "construção", "turismo", "eventos",
];

export function inferNiche(text: string) {
  const low = text.toLowerCase();
  return NICHES.find((n) => low.includes(n)) ?? "negócio local";
}

/** Checagem final: a entrega cumpre item por item do pedido? */
export function checklist(spec: DesignSpec) {
  const required: string[] = [];
  if (spec.brand) required.push(`marca "${spec.brand}" visível`);
  if (spec.items.length) required.push(`${spec.items.length} item(ns) do pedido`);
  if (spec.contacts.length) required.push("contatos aplicados");
  if (spec.palette.length) required.push(`paleta ${spec.palette.join(", ")}`);
  required.push(`${spec.pages} peça(s) no formato ${spec.format}`);
  return required;
}
