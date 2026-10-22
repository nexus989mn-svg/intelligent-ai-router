// Nexus Design — tabela de preços com direção de arte (sem gerador pago).
// Composições derivadas das referências reais de tabelas de barbearia/serviços:
// moldura premium com letreiro, faixas diagonais douradas, linhas em pílula,
// cantoneiras minimalistas, postes de barbeiro com faixa e madeira rústica.
// Itens, preços, marca, textos e contatos são impressos literalmente.
import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import { priceTableRow } from "./price-table";
import { serviceIcon } from "./service-icon";
import { normalizeLanguage } from "../language";

export type PriceTableFonts = Partial<Record<"display" | "script" | "serif" | "body", string>>;
export type PriceTableVariant = "frame" | "diagonal" | "pills" | "brackets" | "poles" | "wood";
export const PRICE_TABLE_VARIANTS: PriceTableVariant[] = ["frame", "diagonal", "pills", "brackets", "poles", "wood"];

type Page = { page: number; label: string; prompt: string };
type Row = { item: string; price: string | null; original: string };

const FAMILY = {
  display: "NxDisplay, 'Bebas Neue', Impact, 'Arial Narrow', sans-serif",
  script: "NxScript, Yellowtail, 'Brush Script MT', cursive",
  serif: "NxSerif, 'Abril Fatface', Georgia, serif",
  body: "NxBody, 'Barlow Condensed', 'Arial Narrow', Arial, sans-serif",
};
// Average advance per character (em) — embedded font vs. system fallback.
const ADVANCE = {
  display: [0.43, 0.56],
  script: [0.47, 0.52],
  serif: [0.72, 0.74],
  body: [0.53, 0.62],
} as const;

function esc(value: unknown) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}
function hash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) { h ^= value.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}
function rgb(hex: string) {
  const c = hex.replace("#", "");
  const full = c.length === 3 ? c.split("").map((x) => x + x).join("") : c.slice(0, 6);
  return /^[0-9a-f]{6}$/i.test(full) ? [0, 2, 4].map((o) => Number.parseInt(full.slice(o, o + 2), 16)) : null;
}
function lum(hex: string) { const v = rgb(hex); return v ? v[0] * 0.299 + v[1] * 0.587 + v[2] * 0.114 : 128; }
function sat(hex: string) { const v = rgb(hex); if (!v) return 0; return Math.max(...v) - Math.min(...v); }
function shade(hex: string, amount: number) {
  const v = rgb(hex) ?? [212, 166, 70];
  const t = amount < 0 ? 0 : 255;
  const p = Math.abs(amount);
  return `#${v.map((c) => Math.round((t - c) * p + c).toString(16).padStart(2, "0")).join("")}`;
}

export function pickPriceTableVariant(spec: DesignSpec, page: Page): PriceTableVariant {
  const notes = `${spec.notes ?? ""}`.toLowerCase();
  if (/madeira|wood|r[uú]stic|madera/.test(notes)) return "wood";
  if (/minimal|clean|limpo|cantoneira/.test(notes)) return "brackets";
  if (/p[ií]lula|pill|caixa|box/.test(notes)) return "pills";
  const barber = /barbear|barber|barber[ií]a/.test(spec.niche.toLowerCase());
  const pool = barber ? PRICE_TABLE_VARIANTS : PRICE_TABLE_VARIANTS.filter((v) => v !== "poles");
  return pool[hash(`${spec.brand ?? spec.niche}:${spec.items.join("|")}:${page.page}`) % pool.length];
}

function theme(spec: DesignSpec, direction: ArtDirection, variant: PriceTableVariant) {
  const client = spec.palette.filter((c) => rgb(c));
  const all = [...client, ...direction.palette.filter((c) => rgb(c))];
  const lightRequested = client.length > 0 && lum(client[0]) > 175;
  const barber = /barbear|barber/.test(spec.niche.toLowerCase());
  const bg = lightRequested ? client[0] : variant === "wood" ? "#2A160C" : (all.find((c) => lum(c) < 45) ?? (barber ? "#0B0B0C" : "#121212"));
  const accentPick = all.filter((c) => Math.abs(lum(c) - lum(bg)) > 70 && sat(c) > 40).sort((a, b) => sat(b) - sat(a))[0];
  const accent = accentPick ?? (lightRequested ? "#8A6A1F" : "#D4A646");
  const ink = lightRequested ? "#151515" : "#F4EFE6";
  return { bg, bg2: shade(bg, lightRequested ? -0.06 : 0.09), ink, muted: lightRequested ? "#4A4A4A" : "#B9B2A6", accent, gold1: shade(accent, -0.35), gold2: shade(accent, 0.45), light: lightRequested, barber };
}

const ART = {
  razor: (c: string) => `<path d="M0 10h62q6 0 6 6v4H9q-9 0-9-7z" fill="${c}"/><path d="M4 12h54" stroke="#000" stroke-opacity=".35" stroke-width="1.2"/><circle cx="68" cy="16" r="3.4" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M70 12 104 2q5 0 5 5v2L72 20z" fill="${c}" opacity=".85"/>`,
  comb: (c: string) => `<rect x="0" y="0" width="128" height="12" rx="4" fill="${c}"/>${Array.from({ length: 30 }, (_, i) => `<rect x="${3 + i * 4.1}" y="11" width="2.2" height="${i < 12 ? 16 : 22}" rx="1" fill="${c}"/>`).join("")}`,
  scissors: (c: string) => `<g fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"><circle cx="14" cy="64" r="12"/><circle cx="46" cy="64" r="12"/><path d="M22 54 62 2M38 54 -2 2"/></g><circle cx="30" cy="34" r="3" fill="${c}"/>`,
  clipper: (c: string) => `<rect x="0" y="14" width="40" height="78" rx="14" fill="${c}"/><rect x="-3" y="0" width="46" height="16" rx="3" fill="${c}" opacity=".85"/>${Array.from({ length: 9 }, (_, i) => `<rect x="${-1 + i * 5}" y="-6" width="2.4" height="8" fill="${c}"/>`).join("")}<rect x="8" y="38" width="24" height="5" rx="2.5" fill="#000" opacity=".35"/>`,
  mustache: (c: string) => `<path d="M60 14q-8-14-24-12Q14 4 4 22q-4 8-4 2 6 18 26 14 18-3 34-14 16 11 34 14 20 4 26-14 0 6-4-2Q106 4 84 2 68 0 60 14z" fill="${c}"/>`,
  crown: (c: string) => `<path d="M0 30 6 4l14 14L30 0l10 18L54 4l6 26z" fill="${c}"/><rect x="0" y="32" width="60" height="5" rx="2" fill="${c}"/>`,
  pole: (id: string, gold: string) => `<defs><clipPath id="${id}"><rect x="0" y="16" width="34" height="120" rx="6"/></clipPath></defs><ellipse cx="17" cy="8" rx="15" ry="8" fill="url(#${gold})"/><rect x="-2" y="12" width="38" height="6" rx="3" fill="url(#${gold})"/><rect x="0" y="16" width="34" height="120" rx="6" fill="#F4F1EA"/><g clip-path="url(#${id})">${Array.from({ length: 9 }, (_, i) => `<path d="M-40 ${i * 30 - 10} l120 70 v12 l-120 -70z" fill="${i % 2 ? "#1F4E9E" : "#C8102E"}"/>`).join("")}<rect x="4" y="16" width="7" height="120" fill="#fff" opacity=".35"/></g><rect x="-2" y="134" width="38" height="6" rx="3" fill="url(#${gold})"/><ellipse cx="17" cy="146" rx="13" ry="7" fill="url(#${gold})"/>`,
  whatsapp: (c: string) => `<circle cx="12" cy="12" r="10" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M5 20l1.4-4.2" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/><path d="M8.6 7.6q1-1 1.6.2l.7 1.6q.2.6-.5 1.2-.4.4 0 1 1.2 1.9 3 2.8.5.3.9-.2.6-.8 1.2-.5l1.6.8q1 .6 0 1.6-1.6 1.5-4.4-.2-2.6-1.6-4-4.4-1-2.2-.1-3.9z" fill="${c}"/>`,
  instagram: (c: string) => `<rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke="${c}" stroke-width="1.8"/><circle cx="12" cy="12" r="4.6" fill="none" stroke="${c}" stroke-width="1.8"/><circle cx="17.5" cy="6.5" r="1.3" fill="${c}"/>`,
  pin: (c: string) => `<path d="M12 22s7-7.6 7-13A7 7 0 0 0 5 9c0 5.4 7 13 7 13z" fill="none" stroke="${c}" stroke-width="1.8"/><circle cx="12" cy="9" r="2.6" fill="${c}"/>`,
  globe: (c: string) => `<circle cx="12" cy="12" r="10" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M2 12h20M12 2q5 5 0 20M12 2q-5 5 0 20" fill="none" stroke="${c}" stroke-width="1.5"/>`,
  clock: (c: string) => `<circle cx="12" cy="12" r="10" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M12 6v6l4 2" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`,
};

function contactIcon(value: string) {
  const v = value.toLowerCase();
  if (/@|insta/.test(v)) return "instagram" as const;
  if (/www|http|\.com|\.br/.test(v)) return "globe" as const;
  if (/rua|av\.|avenida|r\.\s|alameda|bairro|centro|street|calle|n[ºo°]\s?\d/.test(v)) return "pin" as const;
  if (/hor[aá]rio|seg|ter|qua|sex|s[aá]b|dom|\d{1,2}h/.test(v) && !/\d{4,}/.test(v.replace(/\D/g, " "))) return "clock" as const;
  return "whatsapp" as const;
}

type ArtOptions = {
  spec: DesignSpec; direction: ArtDirection; page: Page; items: string[]; width: number; height: number; fonts?: PriceTableFonts; variant?: PriceTableVariant;
};

/** Shrinks the header lettering before ever dropping or squeezing table rows. */
export function composePriceTableArt(opts: ArtOptions) {
  let last: unknown;
  for (const twoColumns of [true, false]) {
    for (const k of [1, 0.84, 0.7, 0.58]) {
      try { return composeOnce(opts, k, twoColumns); } catch (error) {
        last = error;
        if (!/mais páginas/.test(String(error))) throw error;
      }
    }
  }
  throw last;
}

function composeOnce(opts: ArtOptions, k: number, twoColumns: boolean) {
  const { spec, direction, page, width: W, height: H } = opts;
  const fonts = opts.fonts ?? {};
  const variant = opts.variant ?? pickPriceTableVariant(spec, page);
  const t = theme(spec, direction, variant);
  const lang = normalizeLanguage(spec.language) ?? "pt-BR";
  const L = { "pt-BR": { big: "Tabela", small: "de preços", flat: "Tabela de preços", ribbon: "Nossos serviços" }, en: { big: "Price", small: "list", flat: "Price list", ribbon: "Our services" }, es: { big: "Tabla", small: "de precios", flat: "Tabla de precios", ribbon: "Nuestros servicios" } }[lang];
  const upper = (value: string) => value.toLocaleUpperCase(lang);
  const adv = (kind: keyof typeof FAMILY) => ADVANCE[kind][fonts[kind] ? 0 : 1];
  const per = (value: string, kind: keyof typeof FAMILY) => adv(kind) * (kind !== "display" && /\p{Ll}/u.test(value) ? 0.84 : 1);
  const textW = (value: string, size: number, kind: keyof typeof FAMILY, spacing = 0) => value.length * size * (per(value, kind) + spacing);
  const fit = (value: string, maxW: number, preferred: number, kind: keyof typeof FAMILY, spacing = 0) => Math.min(preferred, maxW / Math.max(1, value.length * (per(value, kind) + spacing)));
  const id = `pt${page.page}${hash(spec.brand ?? spec.niche) % 9973}`;
  const gold = `${id}g`;
  const m = Math.round(Math.min(W, H) * 0.07);
  const unit = Math.min(W, H);
  const U = unit * k;
  const brand = spec.brand ?? spec.niche;
  const rows: Row[] = opts.items.map(priceTableRow);
  const mandatory: string[] = [];
  const T = (x: number, y: number, value: string, o: { size: number; kind: keyof typeof FAMILY; fill: string; anchor?: "start" | "middle" | "end"; spacing?: number; label?: string; display?: string; shadow?: boolean; weight?: number }) => {
    if (o.label) mandatory.push(o.label);
    const content = o.display ?? value;
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${esc(FAMILY[o.kind])}" font-size="${o.size.toFixed(1)}" font-weight="${o.weight ?? (o.kind === "body" ? 600 : 400)}" fill="${o.fill}" text-anchor="${o.anchor ?? "start"}"${o.spacing ? ` letter-spacing="${(o.spacing * o.size).toFixed(1)}"` : ""}${o.shadow ? ` filter="url(#${id}s)"` : ""}${o.label ? ` data-content="${esc(o.label)}" aria-label="${esc(o.label)}"` : ""}>${esc(content)}</text>`;
  };
  const art = (name: keyof typeof ART, x: number, y: number, scale: number, rotate = 0, opacity = 1, fill = `url(#${gold})`) =>
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rotate}) scale(${scale.toFixed(3)})" opacity="${opacity}">${name === "pole" ? ART.pole(`${id}p${Math.round(x)}`, gold) : (ART[name] as (c: string) => string)(fill)}</g>`;

  // ---------- defs: fonts, gold, light, textures ----------
  const fontFaces = (["display", "script", "serif", "body"] as const).filter((k) => fonts[k]).map((k) => `@font-face{font-family:Nx${k[0].toUpperCase()}${k.slice(1)};src:url(data:font/ttf;base64,${fonts[k]}) format('truetype');}`).join("");
  const defs = `<defs>${fontFaces ? `<style>${fontFaces}</style>` : ""}
<linearGradient id="${gold}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.gold1}"/><stop offset=".3" stop-color="${t.gold2}"/><stop offset=".55" stop-color="${t.accent}"/><stop offset=".8" stop-color="${t.gold2}"/><stop offset="1" stop-color="${t.gold1}"/></linearGradient>
<radialGradient id="${id}v" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="${t.bg2}"/><stop offset=".65" stop-color="${t.bg}"/><stop offset="1" stop-color="${shade(t.bg, t.light ? -0.12 : -0.55)}"/></radialGradient>
<filter id="${id}n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" seed="${hash(brand) % 89}"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 ${t.light ? ".05" : ".11"}"/></feComponentTransfer><feComposite in2="SourceGraphic" operator="in"/></filter>
<filter id="${id}w"><feTurbulence type="fractalNoise" baseFrequency=".004 .09" numOctaves="4" seed="${hash(brand) % 53}"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .22  0 0 0 0 .1  0 0 0 -1.1 .9"/><feComposite in2="SourceGraphic" operator="in"/></filter>
<filter id="${id}s" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="${(unit * 0.004).toFixed(1)}" stdDeviation="${(unit * 0.005).toFixed(1)}" flood-color="#000" flood-opacity="${t.light ? ".25" : ".75"}"/></filter>
<pattern id="${id}d" width="${unit * 0.09}" height="${unit * 0.09}" patternUnits="userSpaceOnUse"><path d="M${unit * 0.045} ${unit * 0.012} q${unit * 0.018} ${unit * 0.033} 0 ${unit * 0.066} q${-unit * 0.018} ${-unit * 0.033} 0 ${-unit * 0.066}zM${unit * 0.012} ${unit * 0.045} q${unit * 0.033} ${unit * 0.018} ${unit * 0.066} 0 q${-unit * 0.033} ${-unit * 0.018} ${-unit * 0.066} 0z" fill="none" stroke="${t.accent}" stroke-width="1" opacity=".09"/></pattern>
</defs>`;

  let back = `<rect width="${W}" height="${H}" fill="url(#${id}v)"/>`;
  if (variant === "wood") back = `<rect width="${W}" height="${H}" fill="#3A1F10"/><rect width="${W}" height="${H}" fill="#000" filter="url(#${id}w)"/><rect width="${W}" height="${H}" fill="url(#${id}v)" opacity=".55"/>`;
  if (variant === "frame" || variant === "poles") back += `<rect width="${W}" height="${H}" fill="url(#${id}d)"/>`;
  back += `<rect width="${W}" height="${H}" fill="#fff" filter="url(#${id}n)"/>`;

  // ---------- footer (contacts + copy) sized first ----------
  const contactSize = unit * 0.032 * Math.max(k, 0.8);
  const copyLines = spec.copy.slice(0, 3);
  const footerH = (spec.contacts.length ? spec.contacts.length * contactSize * 1.7 + contactSize : 0) + copyLines.length * unit * 0.075 * Math.max(k, 0.8) + (spec.contacts.length || copyLines.length ? unit * 0.02 : 0);
  const footerTop = H - m - footerH;

  // ---------- header per variant ----------
  let head = "";
  let tableTop = 0;
  const cx = W / 2;
  if (variant === "frame") {
    head += art("crown", cx - U * 0.035, m * 0.7, U * 0.00117);
    const brandSize = fit(upper(brand), W - m * 2, U * 0.04, "body", 0.25);
    head += T(cx, m * 0.7 + U * 0.09, brand, { size: brandSize, kind: "body", fill: t.muted, anchor: "middle", spacing: 0.25, label: brand, display: upper(brand) });
    const bigSize = fit(upper(L.big), W - m * 4, U * 0.17, "display", 0.04);
    const by = m * 0.7 + U * 0.09 + bigSize * 0.95;
    head += T(cx, by, upper(L.big), { size: bigSize, kind: "display", fill: t.ink, anchor: "middle", spacing: 0.04, shadow: true });
    const sSize = fit(L.small, W * 0.6, U * 0.085, "script");
    head += T(cx, by + sSize * 0.72, L.small, { size: sSize, kind: "script", fill: `url(#${gold})`, anchor: "middle", shadow: true });
    head += art(t.barber ? "razor" : "comb", m * 0.2, m * 0.6 + U * 0.2, U * 0.0024, -58, 0.22);
    head += art(t.barber ? "clipper" : "comb", W - m * 1.9, m * 0.9, U * 0.0022, 24, 0.2);
    tableTop = by + sSize * 1.15;
  } else if (variant === "diagonal") {
    const band = (x1: number, y1: number, x2: number, y2: number, w: number, o: number) => `<path d="M${x1} ${y1} L${x1 + w} ${y1} L${x2 + w} ${y2} L${x2} ${y2}z" fill="url(#${gold})" opacity="${o}"/>`;
    head += `<g>${band(-U * 0.25, H * 0.32, U * 0.32, -H * 0.02, U * 0.06, 0.95)}${band(-U * 0.18, H * 0.42, U * 0.42, -H * 0.02, U * 0.018, 0.8)}${band(W - U * 0.3, H + H * 0.02, W + U * 0.25, H * 0.66, U * 0.06, 0.95)}${band(W - U * 0.44, H + H * 0.02, W + U * 0.18, H * 0.56, U * 0.018, 0.8)}</g>`
      + `<path d="M${m * 1.2} ${H * 0.3} V${H - m * 0.9} H${W * 0.42}" fill="none" stroke="url(#${gold})" stroke-width="${U * 0.004}"/><path d="M${W - m * 1.2} ${H * 0.7} V${m * 0.9} H${W * 0.58}" fill="none" stroke="url(#${gold})" stroke-width="${U * 0.004}"/>`;
    const r = U * 0.075;
    head += `<g transform="translate(${cx} ${m + r})"><circle r="${r}" fill="${t.bg}" stroke="url(#${gold})" stroke-width="${U * 0.006}"/><circle r="${r * 0.84}" fill="none" stroke="${t.accent}" stroke-width="1" stroke-dasharray="3 4" opacity=".6"/></g>`;
    head += t.barber ? art("scissors", cx - r * 0.38, m + r * 0.42, r * 0.0125) : serviceIcon(spec.niche, spec.niche, cx - r * 0.55, m + r * 0.45, r * 1.1, t.accent);
    const brandSize = fit(brand, W - m * 3, U * 0.06, "serif");
    const y1 = m + r * 2 + brandSize * 1.15;
    head += T(cx, y1, brand, { size: brandSize, kind: "serif", fill: t.ink, anchor: "middle", label: brand, shadow: true });
    const ts = fit(L.flat, W - m * 3, U * 0.06, "script");
    head += T(cx, y1 + ts * 1.15, L.flat, { size: ts, kind: "script", fill: `url(#${gold})`, anchor: "middle" });
    tableTop = y1 + ts * 1.55;
  } else if (variant === "pills") {
    const brandSize = fit(upper(brand), W - m * 2, U * 0.034, "serif", 0.18);
    head += T(cx, m + brandSize, brand, { size: brandSize, kind: "serif", fill: t.muted, anchor: "middle", spacing: 0.18, label: brand, display: upper(brand) });
    const words = L.flat.split(" ");
    const top = upper(words.slice(0, -1).join(" "));
    const bottom = upper(words.at(-1) ?? "");
    const s1 = fit(top, W * 0.5, U * 0.06, "serif");
    const y1 = m + brandSize + s1 * 1.35;
    head += `<path d="M${m} ${y1 - s1 * 0.32} H${cx - textW(top, s1, "serif") / 2 - U * 0.025}M${cx + textW(top, s1, "serif") / 2 + U * 0.025} ${y1 - s1 * 0.32} H${W - m}" stroke="url(#${gold})" stroke-width="${U * 0.004}"/>`;
    head += T(cx, y1, top, { size: s1, kind: "serif", fill: `url(#${gold})`, anchor: "middle" });
    const s2 = fit(bottom, W - m * 2.4, U * 0.115, "serif");
    head += T(cx, y1 + s2 * 1.02, bottom, { size: s2, kind: "serif", fill: t.ink, anchor: "middle", shadow: true });
    tableTop = y1 + s2 * 1.35;
  } else if (variant === "brackets") {
    const b = U * 0.09;
    const bracket = (x: number, y: number, sx: number, sy: number) => `<path d="M${x} ${y + sy * b} V${y} H${x + sx * b}M${x + sx * U * 0.014} ${y + sy * b * 0.75} V${y + sy * U * 0.014} H${x + sx * b * 0.75}" fill="none" stroke="${t.ink}" stroke-width="${U * 0.003}"/>`;
    head += bracket(m * 0.7, m * 0.7, 1, 1) + bracket(W - m * 0.7, m * 0.7, -1, 1) + bracket(m * 0.7, H - m * 0.7, 1, -1) + bracket(W - m * 0.7, H - m * 0.7, -1, -1);
    const bs = fit(upper(brand), W - m * 4.2, U * 0.12, "display", 0.03);
    const y1 = m * 1.3 + bs * 0.9;
    head += T(cx, y1, brand, { size: bs, kind: "display", fill: t.ink, anchor: "middle", spacing: 0.03, label: brand, display: upper(brand), shadow: true });
    if (t.barber) head += art("pole", cx + textW(upper(brand), bs, "display", 0.03) / 2 + U * 0.02, y1 - bs * 0.85, bs * 0.0058);
    const ls = U * 0.034;
    const lw = textW(upper(L.flat), ls, "body", 0.12);
    const ly = y1 + bs * 0.5 + ls;
    head += T(cx, ly, upper(L.flat), { size: ls, kind: "body", fill: t.ink, anchor: "middle", spacing: 0.12, weight: 700 });
    head += art("scissors", cx - lw / 2 - U * 0.075, ly - ls * 1.1, U * 0.00075, 0, 1, t.ink);
    head += art("razor", cx + lw / 2 + U * 0.02, ly - ls * 0.2, U * 0.0008, -35, 1, t.ink);
    tableTop = ly + ls * 1.4;
  } else if (variant === "poles") {
    const poleScale = U * 0.0015;
    head += art("pole", m * 0.7, m * 0.7, poleScale) + art("pole", W - m * 0.7 - 34 * poleScale, m * 0.7, poleScale);
    const words = upper(brand).split(/\s+/);
    const half = Math.ceil(words.length / 2);
    const l1 = words.length > 1 ? words.slice(0, half).join(" ") : words[0];
    const l2 = words.length > 1 ? words.slice(half).join(" ") : "";
    const avail = W - m * 2 - 34 * poleScale * 2 - U * 0.06;
    const bs = Math.min(fit(l1, avail, U * 0.11, "display", 0.04), l2 ? fit(l2, avail, U * 0.11, "display", 0.04) : U * 0.11);
    const x0 = m * 0.7 + 34 * poleScale + U * 0.04;
    const y1 = m + bs * 0.95;
    head += `<g data-content="${esc(brand)}" aria-label="${esc(brand)}" transform="skewX(-8)">`;
    mandatory.push(brand);
    head += T(x0 + y1 * 0.14, y1, l1, { size: bs, kind: "display", fill: t.ink, spacing: 0.04, shadow: true });
    if (l2) head += T(W - x0 + (y1 + bs) * 0.14, y1 + bs * 0.95, l2, { size: bs, kind: "display", fill: t.ink, anchor: "end", spacing: 0.04, shadow: true });
    head += "</g>";
    const ry = y1 + (l2 ? bs * 0.95 : 0) + U * 0.05;
    const rh = U * 0.075;
    const rw = W * 0.62;
    head += `<path d="M${cx - rw / 2} ${ry} H${cx + rw / 2} l${-rh * 0.4} ${rh / 2} l${rh * 0.4} ${rh / 2} H${cx - rw / 2} l${rh * 0.4} ${-rh / 2}z" fill="${t.ink}"/><path d="M${cx - rw / 2 - rh * 0.6} ${ry + rh / 2} l${rh * 0.5} ${-rh * 0.4}v${rh * 0.8}zM${cx + rw / 2 + rh * 0.6} ${ry + rh / 2} l${-rh * 0.5} ${-rh * 0.4}v${rh * 0.8}z" fill="${t.ink}"/>`;
    const rs = fit(upper(L.ribbon), rw * 0.8, rh * 0.55, "display", 0.05);
    head += T(cx, ry + rh / 2 + rs * 0.36, upper(L.ribbon), { size: rs, kind: "display", fill: t.bg, anchor: "middle", spacing: 0.05 });
    tableTop = ry + rh + U * 0.035;
  } else {
    // wood
    head += art("scissors", m * 0.5, m * 0.4, U * 0.0034, -20, 0.14, t.ink) + `<path d="M${-U * 0.1} ${H * 0.18} q${W * 0.28} ${-H * 0.2} ${W * 0.36} ${H * 0.06}" fill="none" stroke="${t.ink}" stroke-width="${U * 0.003}" opacity=".18"/><circle cx="${m * 0.2}" cy="${H * 0.22}" r="${U * 0.18}" fill="none" stroke="${t.ink}" stroke-width="${U * 0.002}" opacity=".18"/>`;
    head += art("comb", W - m * 2.2, m * 0.5, U * 0.0022, 70, 0.16, t.ink);
    head += art(t.barber ? "scissors" : "crown", cx - U * 0.022, m * 1.1, U * 0.00075, 0, 1);
    const bs = fit(upper(brand), W - m * 3, U * 0.06, "serif", 0.04);
    const y1 = m * 1.1 + U * 0.07 + bs;
    head += T(cx, y1, brand, { size: bs, kind: "serif", fill: `url(#${gold})`, anchor: "middle", spacing: 0.04, label: brand, display: upper(brand), shadow: true });
    const ss = U * 0.026;
    head += `<path d="M${cx - U * 0.22} ${y1 + ss * 1.45} H${cx - U * 0.15}M${cx + U * 0.15} ${y1 + ss * 1.45} H${cx + U * 0.22}" stroke="${t.accent}" stroke-width="2"/>`;
    head += T(cx, y1 + ss * 1.8, upper(L.flat), { size: ss, kind: "body", fill: t.ink, anchor: "middle", spacing: 0.3 });
    tableTop = y1 + ss * 3;
  }

  // ---------- rows ----------
  const tableBottom = footerTop - unit * 0.025;
  const avail = tableBottom - tableTop;
  const wide = W > H * 1.15;
  const cols = twoColumns && ((wide && rows.length > 5) || (W >= H * 0.95 && rows.length > 6)) ? 2 : 1;
  const perCol = Math.ceil(rows.length / cols);
  const boxed = variant === "frame";
  const padX = boxed ? unit * 0.035 : 0;
  const innerX = (variant === "brackets" || variant === "diagonal" ? m * 1.9 : m) + padX;
  const gap = unit * 0.05;
  const colW = (W - innerX * 2 - gap * (cols - 1)) / cols;
  const rowH = Math.min(Math.max(unit * 0.095, H * 0.07), avail / perCol);
  if (rowH < unit * 0.05) throw new Error("A tabela precisa de mais páginas para manter todos os itens e preços legíveis.");
  const withIcon = variant === "frame" || variant === "wood" || variant === "pills";
  const iconSize = rowH * 0.5;
  const itemKind: keyof typeof FAMILY = variant === "frame" || variant === "poles" ? "display" : variant === "wood" ? "serif" : "body";
  const priceKind: keyof typeof FAMILY = variant === "wood" ? "serif" : variant === "frame" ? "display" : "body";
  const useUpper = itemKind === "display" || variant === "pills" || variant === "poles";
  const maxPrice = Math.max(4, ...rows.map((r) => (r.price ?? "").length));
  const pricePref = rowH * (variant === "frame" ? 0.6 : 0.46);
  const priceW = Math.min(colW * 0.38, maxPrice * pricePref * adv(priceKind) + unit * 0.02);
  const priceSize = Math.min(pricePref, (priceW - unit * 0.015) / Math.max(1, maxPrice * adv(priceKind)));
  const itemX0 = (withIcon ? iconSize + unit * 0.025 : 0) + (variant === "pills" ? unit * 0.025 : 0);
  const itemMaxW = colW - priceW - itemX0 - unit * (variant === "poles" || variant === "wood" ? 0.06 : 0.03);
  const itemSize = Math.min(rowH * (itemKind === "display" ? 0.56 : 0.44), ...rows.map((r) => fit(useUpper ? upper(r.item) : r.item, itemMaxW, rowH, itemKind)));
  if (itemSize < unit * 0.02 || priceSize < unit * 0.02) throw new Error("A tabela precisa de mais páginas para manter todos os itens e preços legíveis.");

  const used = perCol * rowH + (boxed ? unit * 0.03 : 0);
  tableTop += Math.max(0, avail - used) * 0.4;
  let body = "";
  if (boxed) {
    const h = perCol * rowH + unit * 0.03;
    body += `<rect x="${m}" y="${tableTop}" width="${W - m * 2}" height="${h}" rx="${unit * 0.02}" fill="${t.bg}" fill-opacity=".72" stroke="url(#${gold})" stroke-width="${unit * 0.0045}"/><rect x="${m + unit * 0.01}" y="${tableTop + unit * 0.01}" width="${W - m * 2 - unit * 0.02}" height="${h - unit * 0.02}" rx="${unit * 0.014}" fill="none" stroke="${t.accent}" stroke-opacity=".35"/>`;
    for (let c = 0; c < cols; c++) body += `<path d="M${innerX + c * (colW + gap) + colW - priceW} ${tableTop + unit * 0.025} V${tableTop + h - unit * 0.025}" stroke="url(#${gold})" stroke-width="${unit * 0.0025}"/>`;
  }
  rows.forEach((row, index) => {
    const c = Math.floor(index / perCol);
    const r = index % perCol;
    const x = innerX + c * (colW + gap);
    const top = tableTop + (boxed ? unit * 0.015 : 0) + r * rowH;
    const base = top + rowH / 2 + itemSize * (itemKind === "display" ? 0.36 : 0.34);
    const priceBase = top + rowH / 2 + priceSize * (priceKind === "display" ? 0.36 : 0.34);
    let g = "";
    if (variant === "pills") g += `<rect x="${x}" y="${top + rowH * 0.1}" width="${colW}" height="${rowH * 0.8}" rx="${rowH * 0.22}" fill="${t.ink}" fill-opacity=".04" stroke="url(#${gold})" stroke-width="${unit * 0.0032}"/>`;
    if (withIcon) {
      const ix = x + (variant === "pills" ? unit * 0.022 : 0);
      g += variant === "frame" || variant === "wood"
        ? `<circle cx="${ix + iconSize / 2}" cy="${top + rowH / 2}" r="${iconSize * 0.72}" fill="none" stroke="${t.accent}" stroke-opacity=".45"/>${serviceIcon(row.item, spec.niche, ix + iconSize * 0.2, top + rowH / 2 - iconSize * 0.3, iconSize * 0.6, t.gold2)}`
        : serviceIcon(row.item, spec.niche, ix, top + rowH / 2 - iconSize / 2, iconSize, t.gold2);
    }
    const shown = useUpper ? upper(row.item) : row.item;
    g += T(x + itemX0, base, row.item, { size: itemSize, kind: itemKind, fill: t.ink, display: shown, spacing: itemKind === "display" ? 0.03 : 0, weight: itemKind === "body" ? (variant === "pills" ? 700 : 500) : 400 });
    const px = x + colW - (variant === "pills" ? unit * 0.025 : 0);
    if (row.price) {
      const parts = row.price.match(/^((?:R\$|US\$|\$|€|£|BRL|USD|EUR))\s*(.+)$/i);
      if (parts && (variant === "frame" || variant === "wood")) {
        g += `<text x="${px.toFixed(1)}" y="${priceBase.toFixed(1)}" text-anchor="end"><tspan font-family="${esc(FAMILY.body)}" font-size="${(priceSize * 0.5).toFixed(1)}" font-weight="600" fill="${t.accent}">${esc(parts[1])} </tspan><tspan font-family="${esc(FAMILY[priceKind])}" font-size="${priceSize.toFixed(1)}" fill="url(#${gold})">${esc(parts[2])}</tspan></text>`;
      } else {
        g += T(px, priceBase, row.price, { size: priceSize, kind: priceKind, fill: variant === "brackets" ? t.ink : `url(#${gold})`, anchor: "end", weight: priceKind === "body" ? 700 : 400 });
      }
    }
    const lineY = top + rowH * (boxed ? 1 : 0.86);
    const itemEnd = x + itemX0 + textW(shown, itemSize, itemKind, itemKind === "display" ? 0.03 : 0) + unit * 0.012;
    const priceStart = px - (row.price ? textW(row.price, priceSize, priceKind) : 0) - unit * 0.012;
    if (variant === "frame" && r < perCol - 1 && index < rows.length - 1) g += `<path d="M${x} ${lineY} H${x + colW}" stroke="${t.accent}" stroke-opacity=".28"/>`;
    if (variant === "diagonal") g += `<path d="M${x + colW - priceW - unit * 0.03} ${base - itemSize * 0.32} h${unit * 0.025}" stroke="${t.accent}" stroke-width="${unit * 0.003}"/>`;
    if ((variant === "poles" || variant === "wood") && row.price && priceStart > itemEnd) g += `<path d="M${itemEnd} ${base} H${priceStart}" stroke="${t.accent}" stroke-width="${unit * 0.003}" stroke-dasharray="${unit * 0.002} ${unit * 0.009}" stroke-linecap="round" opacity=".8"/>`;
    mandatory.push(row.original);
    body += `<g data-content="${esc(row.original)}" aria-label="${esc(row.original)}">${g}</g>`;
  });

  // ---------- footer ----------
  let foot = "";
  let fy = footerTop + unit * 0.02;
  copyLines.forEach((line, i) => {
    const kind: keyof typeof FAMILY = i === 0 && line.length <= 34 ? "script" : "body";
    const s = fit(line, W - m * 2.5, unit * (kind === "script" ? 0.055 : 0.032) * Math.max(k, 0.8), kind);
    fy += s * 1.05;
    foot += T(cx, fy, line, { size: s, kind, fill: kind === "script" ? `url(#${gold})` : t.ink, anchor: "middle", label: line, weight: 600 });
    fy += s * 0.35;
  });
  spec.contacts.forEach((value) => {
    const s = fit(value, W - m * 2 - contactSize * 2, contactSize, "body");
    fy += s * 1.7;
    const w = textW(value, s, "body") + s * 1.6;
    const x = cx - w / 2;
    foot += `<g transform="translate(${x.toFixed(1)} ${(fy - s * 0.95).toFixed(1)}) scale(${(s / 22).toFixed(3)})">${ART[contactIcon(value)](t.accent)}</g>`;
    foot += T(x + s * 1.5, fy, value, { size: s, kind: "body", fill: t.ink, label: value, weight: 600 });
  });
  if (variant === "brackets" && t.barber) foot += art("mustache", cx - unit * 0.06, H - m * 1.05, unit * 0.001, 0, 0.9, t.ink);
  if (spec.pages > 1) foot += T(W - m * 0.6, H - m * 0.35, `${page.page} / ${spec.pages}`, { size: unit * 0.018, kind: "body", fill: t.muted, anchor: "end" });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-layout="price-table" data-variant="${variant}" role="img" aria-label="${esc(`${brand} — ${L.flat}`)}">${defs}${back}${head}${body}${foot}</svg>`;
  const required = [spec.brand, ...opts.items, ...spec.copy.slice(0, 3), ...spec.contacts].filter((v): v is string => Boolean(v));
  const missing = required.filter((v) => !svg.includes(`data-content="${esc(v)}"`));
  if (missing.length) throw new Error(`Conteúdo obrigatório ausente na tabela: ${missing.join(" | ")}`);
  if (spec.copy.length > 3) throw new Error("A tabela comporta até 3 textos de apoio; envie os demais em outra peça.");
  return svg;
}
