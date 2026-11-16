// Nexus Design — leitura do pedido (briefing) do cliente.
// Puro, sem I/O. Garante que cada pedido seja atendido detalhe por detalhe.

import { normalizeLanguage, resolveCallLanguage } from "../language";
import { isPriceTableRequest } from "./price-table";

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
  if (isPriceTableRequest(text)) return "catalog";
  for (const [re, kind] of KIND_HINTS) if (re.test(text)) return kind;
  return fallback;
}

export function defaultPages(kind: DesignKind) {
  return DESIGN_KINDS.find((k) => k.id === kind)?.pages ?? 1;
}

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) { const v = o[k]; if (v !== undefined && v !== null && String(v).trim()) return String(v).trim(); }
  return "";
};

/** Converte item estruturado do n8n ({nome, preco, descricao} / {name, price, description}) no texto do item. */
function itemText(v: unknown): string {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const name = pick(o, ["nome", "name", "nombre", "titulo", "title", "produto", "product", "servico", "service", "item", "prato"]);
    let price = pick(o, ["preco", "preço", "price", "precio", "valor", "value"]);
    if (price && /^\d+(?:[.,]\d{1,2})?$/.test(price)) price = `R$ ${Number(price.replace(",", ".")).toFixed(2).replace(".", ",")}`;
    const desc = pick(o, ["descricao", "descrição", "description", "descripcion", "descripción", "detalhes", "details"]);
    const head = [name, price].filter(Boolean).join(" ");
    return [head, desc].filter(Boolean).join(" — ");
  }
  return String(v ?? "").trim();
}

/** Procura em qualquer nível um array de itens com nome (n8n às vezes aninha em body/dados/catalogo). */
function findItemArray(value: unknown, depth = 0): unknown[] | undefined {
  if (typeof value === "string" && /^\s*\[/.test(value)) { try { value = JSON.parse(value); } catch { return undefined; } }
  if (depth > 4 || !value || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    if (value.length && value.every((v) => v && typeof v === "object" && !Array.isArray(v) && itemText(v))) return value;
    for (const v of value) { const f = findItemArray(v, depth + 1); if (f) return f; }
    return undefined;
  }
  for (const v of Object.values(value as Record<string, unknown>)) { const f = findItemArray(v, depth + 1); if (f) return f; }
  return undefined;
}

function list(value: unknown): string[] {
  if (typeof value === "string" && /^\s*[\[{]/.test(value)) {
    try { value = JSON.parse(value); } catch { /* texto comum */ }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) value = [value];
  if (Array.isArray(value)) return value.map(itemText).filter(Boolean);
  if (typeof value === "string")
    return value
      .split(/[\n;•]|,\s(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/g)
      .map((v) => v.trim())
      .filter(Boolean);
  return [];
}

const SECTION_NAMES: Record<string, string> = {
  brand: "marca|nome|empresa|estabelecimento|loja",
  items: "servi[çc]os|produtos|itens|pratos|sabores|op[çc][õo]es|pre[çc]os|tabela",
  copy: "texto|textos|slogan|chamada|frase|t[íi]tulo|headline|oferta|promo[çc][ãa]o",
  contacts: "contato|contatos|telefone|whatsapp|endere[çc]o|instagram|site|e-?mail",
  notes: "observa[çc][õo]es|obs|estilo|cores|paleta",
  metadata: "material|nicho|proposta|proposal|propuesta|segmento",
};

/** Divide o texto em seções "Rótulo: conteúdo" até o próximo rótulo conhecido. */
function sections(text: string) {
  const all = Object.values(SECTION_NAMES).join("|");
  const re = new RegExp(`(?<=^|[\\n.;!?,]\\s*)(${all})\\s*:`, "gi");
  const marks = [...text.matchAll(re)].map((m) => ({ label: m[1].toLowerCase(), start: (m.index ?? 0) + m[0].length, at: m.index ?? 0 }));
  const out: Record<string, string[]> = {};
  marks.forEach((mark, index) => {
    const end = index + 1 < marks.length ? marks[index + 1].at : text.length;
    const value = text.slice(mark.start, end).trim().replace(/[.;]\s*$/, "");
    const key = Object.entries(SECTION_NAMES).find(([, names]) => new RegExp(`^(?:${names})$`, "i").test(mark.label))?.[0];
    if (key && value) (out[key] ??= []).push(value);
  });
  return out;
}

function splitItems(value: string) {
  // separa por ; quebra • | e por vírgula que não esteja dentro de um preço (49,90)
  return value
    .split(/\s*(?:[;\n•|]|,(?!\d{2}\b))\s*/)
    .map((item) => item.trim().replace(/\.$/, ""))
    .filter((item) => item.length > 1);
}

const BUSINESS_WORDS = "barbearia|pizzaria|hamburgueria|cafeteria|restaurante|padaria|confeitaria|academia|cl[ií]nica|loja|sal[aã]o|pet shop|studio|est[uú]dio|doceria|lanchonete|a[çc]aiteria|sorveteria|boutique";
const BUSINESS = BUSINESS_WORDS.split("|").map((word) => `[${word[0]}${word[0].toUpperCase()}]${word.slice(1)}`).join("|");
const KEEP_WORD = /^(?:studio|est[uú]dio|boutique|loja|cl[ií]nica|academia)$/i;

/** Extrai marca, itens, textos e contatos do texto livre enviado pelo n8n, sem IA. */
export function extractFromText(text: string) {
  const sec = sections(text);
  let brand = sec.brand?.[0] ?? text.match(/["“]([^"”]{2,40})["”]/)?.[1] ?? "";
  if (!brand) {
    const m = text.match(new RegExp(`\\b(${BUSINESS})[ \\t]+((?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][\\wÀ-ú'&]*)(?:[ \\t]+(?:(?:d[aeo]s?|di|del|della|la|le)[ \\t]+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][\\wÀ-ú'&]*){0,3})`));
    if (m) brand = KEEP_WORD.test(m[1]) ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}` : m[2];
  }
  let items = (sec.items ?? []).flatMap(splitItems);
  if (!items.length) {
    items = [...text.matchAll(/((?:[A-ZÁÉÍÓÚÂÊÔÃÕÇa-zà-ú+&][\wÀ-ú+&'-]*\s+){0,3}[A-ZÁÉÍÓÚÂÊÔÃÕÇa-zà-ú][\wÀ-ú'-]*)\s*[-–:]?\s*(R\$\s*\d+(?:[.,]\d{2})?)/g)]
      .map((m) => `${(m[1].split(/\s+(?:com|e|:)\s+/i).pop() ?? m[1]).replace(/^(?:com|e|de|da|do|por|a|o)\s+/i, "").trim()} ${m[2]}`);
  }
  items = items.map((item) => item.replace(/\s*[-–:]\s*(R\$)/, " $1").replace(/R\$\s*/, "R$ ").trim());
  const copy = (sec.copy ?? []).map((value) => value.trim()).filter(Boolean);
  const contacts = [
    // a seção termina na primeira frase seguinte: instruções de estilo não são contato
    ...(sec.contacts ?? []).map((value) => value.split(/\.\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/)[0]).flatMap(splitItems),
    ...(text.match(/\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g) ?? []),
    ...(text.match(/@[a-z0-9_.]{3,30}/gi) ?? []).map((handle) => handle.replace(/\.$/, "")),
    ...(text.match(/\b(?:https?:\/\/|www\.)[^\s,;]+/gi) ?? []),
  ].map((value) => value.trim());
  const uniqueContacts = contacts.filter((value, index) => value && !contacts.slice(0, index).some((other) => other.includes(value) || value.includes(other)));
  return { brand: brand.trim(), items, copy, contacts: uniqueContacts, notes: sec.notes?.join(". ") };
}

/** Normaliza o pedido: aceita texto livre do n8n + campos estruturados. */
export function parseBrief(brief: string, raw: Record<string, unknown> = {}): DesignSpec {
  // n8n may send the same structured fields inside spec instead of at the top level.
  const nested = raw.spec && typeof raw.spec === "object" && !Array.isArray(raw.spec) ? raw.spec as Record<string, unknown> : {};
  raw = { ...nested, ...Object.fromEntries(Object.entries(raw).filter(([key, value]) => key !== "spec" && value !== undefined)) };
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
    Math.max(1, Number(raw.pages ?? raw.quantity ?? (isPriceTableRequest(text) ? 1 : defaultPages(kind))) || defaultPages(kind)),
  );

  const extracted = extractFromText(text);
  let structuredItems = list(raw.items ?? raw.itens ?? raw.products ?? raw.produtos ?? raw.dishes ?? raw.pratos ?? raw.services ?? raw.servicos ?? raw["serviços"] ?? raw.productos ?? raw.servicios ?? raw.cardapio ?? raw.catalogo);
  if (!structuredItems.length) structuredItems = list(findItemArray(raw));
  const structuredCopy = list(raw.copy ?? raw.texts ?? raw.slogan);
  const structuredContacts = list(raw.contacts ?? raw.contact ?? raw.phone);
  return {
    kind,
    niche: String(raw.niche ?? raw.segment ?? "").trim() || inferNiche(text),
    brand: String(raw.brand ?? raw.marca ?? raw.company_name ?? raw.brand_name ?? raw.nome_empresa ?? raw.empresa_nome ?? "").trim() || extracted.brand || undefined,
    items: structuredItems.length ? structuredItems : extracted.items,
    palette: [...new Set([...palette, ...hexes])],
    contacts: structuredContacts.length ? structuredContacts : extracted.contacts,
    copy: structuredCopy.length ? structuredCopy : extracted.copy,
    format,
    pages: kind === "logo" ? Math.min(4, pages)
      : (kind === "catalog" || kind === "menu") && raw.pages == null && raw.quantity == null && (structuredItems.length || extracted.items.length)
        ? Math.min(8, Math.max(1, Math.ceil((structuredItems.length || extracted.items.length) / 6)))
        : pages,
    language: resolveCallLanguage(raw, [text]),
    notes: [...new Set([String(raw.notes ?? "").trim(), extracted.notes ?? "", text].filter(Boolean))].join("\n") || undefined,
  };
}

/** Missing listing data must never turn into a blank catalog or invented services. */
export function validateDesignContent(spec: DesignSpec): { code: string; message: string; missing_fields: string[] } | null {
  if ((spec.kind !== "catalog" && spec.kind !== "menu") || spec.items.length > 0) return null;
  const lang = normalizeLanguage(spec.language) ?? "pt-BR";
  const messages = {
    "pt-BR": "Envie os serviços, produtos ou pratos que devem aparecer no catálogo/cardápio e os preços, se desejar exibi-los. O pedido recebido não contém itens; nenhuma imagem vazia foi criada.",
    en: "Send the services, products or dishes for the catalog/menu, and prices if you want to display them. The request contains no items; no blank image was created.",
    es: "Envíe los servicios, productos o platos del catálogo/menú y los precios si desea mostrarlos. La solicitud no contiene elementos; no se creó una imagen vacía.",
  };
  return { code: "design_items_required", message: messages[lang], missing_fields: ["items"] };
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
