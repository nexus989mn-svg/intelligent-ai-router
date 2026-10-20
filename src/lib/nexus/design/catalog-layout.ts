import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import { usesPriceTable } from "./price-table";

export type CatalogLayout = "product-grid" | "editorial" | "service-list" | "price-table";

/** Client instructions take precedence over reference-derived structure and niche defaults. */
export function catalogLayout(spec: DesignSpec, direction: ArtDirection): CatalogLayout {
  if (usesPriceTable(spec)) return "price-table";
  const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const choose = (value: string): CatalogLayout | undefined => {
    if (/grade|grid|vitrine|duas colunas|2 colunas|tres colunas|3 colunas/.test(value)) return "product-grid";
    if (/lookbook|revista|editorial|assimetr|produto por pagina/.test(value)) return "editorial";
    if (/lista|tabela|servicos|sem foto|sem imagem/.test(value)) return "service-list";
  };
  return choose(normalize(spec.notes ?? ""))
    ?? choose(normalize(direction.layout))
    ?? (/barbear|clinica|odonto|advoc|academia/.test(normalize(spec.niche)) ? "service-list"
      : /moda|joalh|imobil|turismo/.test(normalize(spec.niche)) ? "editorial" : "product-grid");
}

/** Contiguous reading order, never interleave products across catalog pages. */
export function catalogPageItems(spec: DesignSpec, page: number): string[] {
  const pageIndex = Math.max(0, page - 1);
  const start = Math.floor(pageIndex * spec.items.length / spec.pages);
  const end = Math.floor((pageIndex + 1) * spec.items.length / spec.pages);
  return spec.items.slice(start, end);
}

export function catalogColumns(spec: DesignSpec, layout: CatalogLayout, count: number) {
  if (layout === "service-list" || layout === "price-table" || count < 2) return 1;
  const notes = (spec.notes ?? "").toLowerCase();
  if (/uma coluna|1 coluna/.test(notes)) return 1;
  if (/tres colunas|três colunas|3 colunas/.test(notes)) return Math.min(3, count);
  return Math.min(2, count);
}