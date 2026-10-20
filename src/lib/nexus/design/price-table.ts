import type { DesignSpec } from "./brief";

/** Price tables are a document structure, not a poster or a loose service list. */
export function isPriceTableRequest(text: string): boolean {
  const value = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b(?:tabela\s+(?:(?:de|com)\s+)?(?:precos?|valores?|servicos?)|price\s+(?:table|list)|pricing\s+table|tabla\s+(?:de\s+)?(?:precios?|tarifas?|servicios?))\b/.test(value);
}

export function usesPriceTable(spec: DesignSpec): boolean {
  const notes = spec.notes ?? "";
  return spec.kind !== "video" && (isPriceTableRequest(notes)
    || (spec.kind === "catalog" && /cat[aá]logo\s+de\s+servi[çc]os|service\s+catalog|catalogo\s+de\s+servicios/i.test(notes) && spec.items.some((item) => priceTableRow(item).price !== null)));
}

/** Split only a terminal supplied amount; keep client spelling and currency literal. */
export function priceTableRow(value: string): { item: string; price: string | null; original: string } {
  const match = value.trim().match(/^(.*?)\s+(?:[-–—:|]\s*)?((?:(?:R\$|US\$|\$|€|£|BRL|USD|EUR)\s*)?\d[\d.,]*(?:\s*(?:€|£|BRL|USD|EUR))?)\s*$/i);
  if (!match?.[1]?.trim()) return { item: value, price: null, original: value };
  return { item: match[1].trim().replace(/\s*[-–—:|]\s*$/, ""), price: match[2], original: value };
}