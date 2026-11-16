// Nexus Design — compositor vetorial interno, gratuito e determinístico.
// Produz SVG original sem chamar geradores externos, preservando literalmente
// todo o conteúdo recebido no briefing.
import { validateDesignContent, type DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import { catalogLayout, catalogPageItems, catalogColumns } from "./catalog-layout";
import { usesPriceTable, priceTableRow } from "./price-table";
import { normalizeLanguage } from "../language";
import { serviceIcon } from "./service-icon";
import { composePriceTableArt, type PriceTableFonts } from "./price-table-art";
import { loadPriceTableFonts } from "./fonts.server";

const BUCKET = "nexus-media";
const SIGNED_TTL = 60 * 60 * 24 * 365;

type Page = { page: number; label: string; prompt: string };

function xml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function color(value: string | undefined, fallback: string) {
  const normalized = value?.trim();
  return normalized && /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(normalized) ? normalized : fallback;
}

function contrast(hex: string) {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return "#FFFFFF";
  const values = [0, 2, 4].map((offset) => Number.parseInt(clean.slice(offset, offset + 2), 16));
  const luminance = values[0] * 0.299 + values[1] * 0.587 + values[2] * 0.114;
  return luminance > 155 ? "#111111" : "#FFFFFF";
}

function luminance(hex: string) {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return 128;
  const [r, g, b] = [0, 2, 4].map((offset) => Number.parseInt(clean.slice(offset, offset + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114;
}

/** Garante destaque legível sobre fundo escuro (texto, preços e contatos). */
function bright(hex: string, fallback = "#D6A84B") {
  return luminance(hex) >= 130 ? hex : fallback;
}

/** Véu de leitura sobre a foto: escurece a coluna de texto sem cobrir o assunto. */
function scrim(id: string, width: number, height: number) {
  return `<defs><linearGradient id="${id}-l" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".86"/><stop offset=".55" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity=".05"/></linearGradient><linearGradient id="${id}-b" x1="0" x2="0" y1="0" y2="1"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#${id}-l)"/><rect width="${width}" height="${height}" fill="url(#${id}-b)"/>`;
}

function wrap(value: string, max: number) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (!line) line = word;
    else if (`${line} ${word}`.length <= max) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function textBlock(
  lines: string[],
  x: number,
  y: number,
  options: { size: number; fill: string; weight?: number; line?: number; family?: string; anchor?: string; label?: string },
) {
  const lineHeight = options.line ?? Math.round(options.size * 1.25);
  return `<text x="${x}" y="${y}" fill="${options.fill}" font-family="${xml(options.family ?? "Arial, sans-serif")}" font-size="${options.size}" font-weight="${options.weight ?? 400}" text-anchor="${options.anchor ?? "start"}"${options.label ? ` aria-label="${xml(options.label)}" data-content="${xml(options.label)}"` : ""}>${lines
    .map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : lineHeight}">${xml(line)}</tspan>`)
    .join("")}</text>`;
}

/** Never publish an SVG whose literal copy is present in markup but outside its printable area. */
function checkTextFit(value: string, x: number, y: number, size: number, availableWidth: number, bottom: number, lineHeight = size * 1.25) {
  if (y < size || y + Math.max(0, value.split("\n").length - 1) * lineHeight > bottom || x < 0 || availableWidth <= 0) {
    throw new Error(`A peça não comporta o texto obrigatório: ${value.slice(0, 80)}. Divida o conteúdo em mais páginas ou reduza o briefing.`);
  }
  for (const line of value.split("\n")) {
    // Conservative estimate for mixed-case display fonts, checked before delivery.
    if (line.length * size * 0.64 > availableWidth * 1.03) {
      throw new Error(`Texto obrigatório não cabe na peça: ${line.slice(0, 80)}. Divida o conteúdo em mais páginas.`);
    }
  }
}

function creativeSignals(spec: DesignSpec, direction: ArtDirection) {
  return [spec.niche, direction.concept, direction.layout, ...(direction.visualDetails ?? []), ...direction.recipe]
    .join(" ")
    .toLowerCase();
}

function motif(spec: DesignSpec, direction: ArtDirection, accent: string, ink: string, width: number, height: number) {
  const niche = creativeSignals(spec, direction);
  const cx = width * 0.78;
  const cy = height * 0.28;
  const stroke = `stroke="${accent}" stroke-width="${Math.max(6, width / 120)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  if (/barbear|sal[aã]o/.test(niche)) {
    return `<g opacity="0.95" ${stroke}>
      <circle cx="${cx - 62}" cy="${cy + 18}" r="40"/><circle cx="${cx + 62}" cy="${cy + 18}" r="40"/>
      <path d="M${cx - 30} ${cy - 6} L${cx + 155} ${cy - 120} M${cx + 30} ${cy - 6} L${cx - 155} ${cy - 120}"/>
      <path d="M${cx - 155} ${cy - 120} l-42 -26 M${cx + 155} ${cy - 120} l42 -26"/>
      <path d="M${cx - 132} ${cy + 102} h264 M${cx - 102} ${cy + 128} h204" stroke-width="2"/>
      <g transform="translate(${cx + 118} ${cy - 142}) rotate(28)"><rect x="-15" y="-55" width="30" height="110" rx="15"/><path d="M-15 -28 H15 M-15 0 H15 M-15 28 H15" stroke-width="4"/></g>
    </g>`;
  }
  if (/pizza|restaurante|caf[eé]|confeitaria|hamburg/.test(niche)) {
    return `<g opacity="0.96"><circle cx="${cx}" cy="${cy}" r="${width * 0.135}" fill="${accent}"/><circle cx="${cx}" cy="${cy}" r="${width * 0.108}" fill="${ink}" opacity="0.18"/><circle cx="${cx - 42}" cy="${cy - 30}" r="15" fill="${ink}"/><circle cx="${cx + 50}" cy="${cy + 35}" r="18" fill="${ink}"/><circle cx="${cx + 35}" cy="${cy - 60}" r="12" fill="${ink}"/><path d="M${cx - 100} ${cy + 110} Q${cx} ${cy + 155} ${cx + 100} ${cy + 110}" fill="none" stroke="${accent}" stroke-width="5"/><path d="M${cx - 136} ${cy - 112} q28 -34 56 0 q28 34 56 0" fill="none" stroke="${accent}" stroke-width="4"/></g>`;
  }
  if (/academia|fitness/.test(niche)) {
    return `<g opacity="0.95" ${stroke}><path d="M${cx - 150} ${cy} H${cx + 150}"/><rect x="${cx - 170}" y="${cy - 65}" width="45" height="130" rx="8" fill="${accent}"/><rect x="${cx + 125}" y="${cy - 65}" width="45" height="130" rx="8" fill="${accent}"/></g>`;
  }
  if (/cl[ií]nica|odonto|est[eé]tica/.test(niche)) {
    return `<g opacity="0.95"><circle cx="${cx}" cy="${cy}" r="${width * 0.13}" fill="${accent}"/><path d="M${cx} ${cy - 75} V${cy + 75} M${cx - 75} ${cy} H${cx + 75}" stroke="${ink}" stroke-width="24" stroke-linecap="round"/></g>`;
  }
  return `<g opacity="0.95"><rect x="${cx - width * 0.13}" y="${cy - width * 0.13}" width="${width * 0.26}" height="${width * 0.26}" rx="${width * 0.03}" fill="${accent}" transform="rotate(8 ${cx} ${cy})"/><circle cx="${cx}" cy="${cy}" r="${width * 0.07}" fill="${ink}" opacity="0.22"/></g>`;
}

function texture(spec: DesignSpec, direction: ArtDirection, accent: string, width: number, height: number) {
  const niche = creativeSignals(spec, direction);
  if (/barbear|sal[aã]o/.test(niche)) {
    const stripes = Array.from({ length: 14 }, (_, index) => `<path d="M${width * 0.58 + index * 38} 0 l${-height * 0.28} ${height * 0.28}"/>`).join("");
    return `<g stroke="${accent}" stroke-width="10" opacity="0.08">${stripes}</g>`;
  }
  if (/pizza|restaurante|caf[eé]|confeitaria|hamburg/.test(niche)) {
    const dots = Array.from({ length: 24 }, (_, index) => `<circle cx="${(index % 6) * width * 0.18 + width * 0.04}" cy="${Math.floor(index / 6) * height * 0.26 + height * 0.08}" r="3"/>`).join("");
    return `<g fill="${accent}" opacity="0.12">${dots}</g>`;
  }
  return `<g stroke="${accent}" stroke-width="1" opacity="0.09"><path d="M0 ${height * 0.72} H${width}"/><path d="M${width * 0.66} 0 V${height}"/></g>`;
}

function badge(label: string, x: number, y: number, accent: string, background: string, size: number) {
  const width = Math.max(size * 5.8, label.length * size * 0.62);
  return `<g><rect x="${x}" y="${y - size * 1.2}" width="${width}" height="${size * 1.8}" rx="${size * 0.9}" fill="${accent}"/><text x="${x + width / 2}" y="${y}" fill="${background}" font-family="Arial, sans-serif" font-size="${size}" font-weight="800" text-anchor="middle">${xml(label)}</text></g>`;
}

function signature(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function barberEmblem(
  brand: string,
  accent: string,
  foreground: string,
  background: string,
  cx: number,
  cy: number,
  radius: number,
) {
  const initials = brand
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return `<g aria-label="Símbolo original da marca">
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="${background}" stroke="${accent}" stroke-width="${radius * 0.055}"/>
    <circle cx="${cx}" cy="${cy}" r="${radius * 0.84}" fill="none" stroke="${foreground}" stroke-width="${radius * 0.012}" opacity="0.42" stroke-dasharray="${radius * 0.045} ${radius * 0.035}"/>
    <path d="M${cx - radius * 0.72} ${cy + radius * 0.56} L${cx + radius * 0.66} ${cy - radius * 0.56}" stroke="${accent}" stroke-width="${radius * 0.075}" stroke-linecap="round"/>
    <path d="M${cx - radius * 0.66} ${cy - radius * 0.56} L${cx + radius * 0.72} ${cy + radius * 0.56}" stroke="${foreground}" stroke-width="${radius * 0.075}" stroke-linecap="round"/>
    <path d="M${cx - radius * 0.77} ${cy + radius * 0.61} l${-radius * 0.15} ${radius * 0.08} M${cx - radius * 0.71} ${cy - radius * 0.62} l${-radius * 0.15} ${-radius * 0.08}" stroke="${foreground}" stroke-width="${radius * 0.045}" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="${radius * 0.39}" fill="${background}" stroke="${accent}" stroke-width="${radius * 0.035}"/>
    <text x="${cx}" y="${cy + radius * 0.14}" fill="${foreground}" font-family="Georgia, serif" font-size="${radius * 0.46}" font-weight="900" text-anchor="middle">${xml(initials || "N")}</text>
    <path d="M${cx - radius * 0.22} ${cy + radius * 0.28} H${cx + radius * 0.22}" stroke="${accent}" stroke-width="${radius * 0.025}"/>
  </g>`;
}

function barberCraft(
  spec: DesignSpec,
  page: Page,
  accent: string,
  secondary: string,
  foreground: string,
  background: string,
  width: number,
  height: number,
  margin: number,
) {
  if (!/barbear/.test(spec.niche.toLowerCase())) return "";
  const brand = spec.brand ?? spec.niche;
  const variant = (signature(`${brand}:${page.page}`) + page.page) % 3;
  const line = Math.max(2, width * 0.003);
  const corner = `<g fill="none" stroke="${accent}" stroke-width="${line}" opacity="0.72">
    <path d="M${margin} ${margin * 1.85} V${margin} H${margin * 2.15}"/><path d="M${width - margin} ${margin * 1.85} V${margin} H${width - margin * 2.15}"/>
    <path d="M${margin} ${height - margin * 1.85} V${height - margin} H${margin * 2.15}"/><path d="M${width - margin} ${height - margin * 1.85} V${height - margin} H${width - margin * 2.15}"/>
  </g>`;
  const pole = `<g transform="translate(${width - margin * 1.08} ${height * 0.68})">
    <rect x="${-width * 0.025}" y="${-height * 0.115}" width="${width * 0.05}" height="${height * 0.23}" rx="${width * 0.025}" fill="${secondary}" stroke="${accent}" stroke-width="${line}"/>
    ${Array.from({ length: 5 }, (_, index) => `<path d="M${-width * 0.022} ${-height * 0.095 + index * height * 0.044} l${width * 0.044} ${height * 0.027}" stroke="${index % 2 ? foreground : accent}" stroke-width="${width * 0.012}"/>`).join("")}
    <circle cy="${-height * 0.13}" r="${width * 0.018}" fill="${accent}"/><circle cy="${height * 0.13}" r="${width * 0.018}" fill="${accent}"/>
  </g>`;
  const grain = `<filter id="grain-${page.page}"><feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" seed="${signature(brand) % 97}"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .09"/></feComponentTransfer></filter><rect width="${width}" height="${height}" filter="url(#grain-${page.page})" opacity=".34"/>`;
  const flourishes = `<g fill="none" stroke="${accent}" stroke-width="${line}" opacity="0.58">
    <path d="M${margin} ${height * 0.38} H${width * 0.29} m${width * 0.42} 0 H${width - margin}"/>
    <path d="M${width * 0.31} ${height * 0.38} q${width * 0.04} ${-height * 0.025} ${width * 0.08} 0 q${width * 0.04} ${height * 0.025} ${width * 0.08} 0 q${width * 0.04} ${-height * 0.025} ${width * 0.08} 0 q${width * 0.04} ${height * 0.025} ${width * 0.08} 0"/>
  </g>`;
  if (variant === 0) {
    return `${grain}${corner}${flourishes}${barberEmblem(brand, accent, foreground, background, width * 0.76, height * 0.245, width * 0.145)}${pole}`;
  }
  if (variant === 1) {
    return `${grain}${corner}<path d="M${width * 0.61} 0 H${width} V${height * 0.49} Z" fill="${accent}" opacity="0.11"/>${barberEmblem(brand, accent, foreground, background, width * 0.77, height * 0.245, width * 0.12)}${pole}`;
  }
  return `${grain}${corner}<g opacity=".13" stroke="${accent}" stroke-width="${width * 0.018}">${Array.from({ length: 9 }, (_, index) => `<path d="M${width * 0.58 + index * width * 0.07} 0 l${-height * 0.31} ${height * 0.31}"/>`).join("")}</g>${barberEmblem(brand, accent, foreground, background, width * 0.78, height * 0.24, width * 0.13)}${pole}`;
}

function craftDetails(spec: DesignSpec, direction: ArtDirection, accent: string, foreground: string, width: number, height: number) {
  const niche = creativeSignals(spec, direction);
  const y = height * 0.815;
  if (/barbear|sal[aã]o/.test(niche)) {
    const teeth = Array.from({ length: 15 }, (_, index) => `<path d="M${width * 0.56 + index * width * 0.014} ${y} v${index % 2 ? width * 0.045 : width * 0.062}"/>`).join("");
    return `<g fill="none" stroke="${accent}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M${width * 0.08} ${y + width * 0.02} h${width * 0.25} l${width * 0.07} ${-width * 0.035} l${-width * 0.07} ${-width * 0.035} h${-width * 0.25} z" stroke-width="${width * 0.006}"/>
      <circle cx="${width * 0.105}" cy="${y + width * 0.02}" r="${width * 0.014}" stroke-width="${width * 0.004}"/>
      <path d="M${width * 0.54} ${y} h${width * 0.25}" stroke-width="${width * 0.008}"/>${teeth}
      <path d="M${width * 0.84} ${y - width * 0.02} v${width * 0.095}" stroke="${foreground}" stroke-width="${width * 0.04}"/>
      <path d="M${width * 0.84} ${y - width * 0.02} v${width * 0.095}" stroke="${accent}" stroke-width="${width * 0.026}" stroke-dasharray="${width * 0.025} ${width * 0.018}"/>
    </g>`;
  }
  if (/pizza|restaurante|caf[eé]|confeitaria|hamburg/.test(niche)) {
    return `<g fill="none" stroke="${accent}" stroke-width="${width * 0.005}" stroke-linecap="round"><path d="M${width * 0.1} ${y} q${width * 0.08} ${-width * 0.06} ${width * 0.16} 0 q${width * 0.08} ${width * 0.06} ${width * 0.16} 0"/><path d="M${width * 0.58} ${y - width * 0.04} v${width * 0.11} M${width * 0.55} ${y - width * 0.04} v${width * 0.045} q0 ${width * 0.025} ${width * 0.03} ${width * 0.025} q${width * 0.03} 0 ${width * 0.03} ${-width * 0.025} v${-width * 0.045}"/><circle cx="${width * 0.78}" cy="${y + width * 0.015}" r="${width * 0.055}"/></g>`;
  }
  return `<g fill="none" stroke="${accent}" stroke-width="${width * 0.004}" opacity="0.82"><path d="M${width * 0.08} ${y} H${width * 0.42}"/><circle cx="${width * 0.5}" cy="${y}" r="${width * 0.018}"/><path d="M${width * 0.58} ${y} H${width * 0.92}"/></g>`;
}

function composeBarberPoster(
  spec: DesignSpec,
  direction: ArtDirection,
  page: Page,
  width: number,
  height: number,
  baseImageData?: string,
) {
  const rawBackground = color(direction.palette[0] ?? spec.palette[0], "#101010");
  const background = baseImageData && luminance(rawBackground) > 90 ? "#0E0E0E" : rawBackground;
  const accent = bright(color(direction.palette.find((value) => luminance(value) >= 130) ?? direction.palette[1] ?? spec.palette[1], "#D6A84B"));
  const paper = bright(color(direction.palette[2] ?? spec.palette[2], "#F2E9DA"), "#F2E9DA");
  const foreground = baseImageData ? "#FFFFFF" : contrast(background);
  const brand = spec.brand ?? spec.niche;
  const margin = width * 0.07;
  const brandLines = wrap(brand, 9);
  const longestBrandLine = Math.max(...brandLines.map((line) => line.length), 1);
  const preferredBrandSize = width * (brand.length > 20 ? 0.068 : brand.length > 11 ? 0.088 : 0.105);
  const brandSize = Math.min(
    preferredBrandSize,
    (width * 0.48) / (longestBrandLine * 0.64),
    (height * 0.155) / (1 + 0.88 * Math.max(0, brandLines.length - 1)),
  );
  brandLines.forEach((line) => checkTextFit(line, margin, height * 0.175, brandSize, width * 0.48, height * 0.335));
  if (height * 0.175 + (brandLines.length - 1) * brandSize * 0.88 + brandSize > height * 0.335) {
    throw new Error("O nome da marca não cabe na área de destaque da peça");
  }
  const pageItems = spec.pages > 1
    ? spec.items.filter((_, index) => index % spec.pages === Math.max(0, page.page - 1))
    : spec.items;
  const bodySize = Math.max(17, Math.min(width * 0.027, (height * 0.30) / Math.max(pageItems.length, 1)));
  const small = Math.max(15, width * 0.018);
  const serviceY = height * 0.54;
  const serviceGap = Math.min(height * 0.064, width * 0.095);
  if (pageItems.length && serviceY + (pageItems.length - 1) * serviceGap + bodySize > height * 0.865) {
    throw new Error("Os serviços não cabem na arte sem sobreposição; distribua-os em mais páginas");
  }
  for (const value of pageItems) {
    const title = value.replace(/\s+(?:R\$|\$|€)\s*[\d.,]+$/i, "");
    checkTextFit(title, margin, serviceY, bodySize, width * (value === title ? 0.86 : 0.64), height * 0.865);
  }
  let copyBottom = height * 0.43;
  spec.copy.forEach((value, index) => {
    const lines = wrap(value, 36);
    const size = index === 0 ? bodySize * 1.05 : bodySize * 0.82;
    const y = height * 0.43 + index * bodySize * 1.75;
    lines.forEach((line) => checkTextFit(line, margin, y, size, width - margin * 2, height * 0.52));
    copyBottom = Math.max(copyBottom, y + (lines.length - 1) * bodySize * 1.25 + size);
  });
  if (pageItems.length && copyBottom > serviceY - bodySize) throw new Error("O texto e os serviços se sobrepõem; distribua o conteúdo em mais páginas");
  spec.contacts.forEach((value, index) => checkTextFit(value, margin, height * 0.91 + index * small * 1.35, small, width - margin * 2, height - margin));
  const services = pageItems.map((value, index) => {
    const parts = value.match(/^(.*?)(\s+(?:R\$|\$|€)\s*[\d.,]+)$/i);
    const title = parts?.[1]?.trim() || value;
    const price = parts?.[2]?.trim();
    const y = serviceY + index * serviceGap;
    return `<g data-content="${xml(value)}" aria-label="${xml(value)}">
      <text x="${margin}" y="${y}" fill="${foreground}" font-family="Arial, sans-serif" font-size="${bodySize}" font-weight="700">${xml(title)}</text>
      <path d="M${margin} ${y + bodySize * 0.72} H${width - margin}" stroke="${paper}" stroke-width="1" opacity=".22"/>
      ${price ? `<rect x="${width - margin - width * 0.18}" y="${y - bodySize * 1.05}" width="${width * 0.18}" height="${bodySize * 1.6}" rx="${bodySize * 0.8}" fill="${accent}"/><text x="${width - margin - width * 0.09}" y="${y}" fill="${contrast(accent)}" font-family="Arial, sans-serif" font-size="${bodySize * 0.82}" font-weight="900" text-anchor="middle">${xml(price)}</text>` : ""}
    </g>`;
  }).join("");
  const copy = spec.copy.map((value, index) => {
    const y = height * 0.43 + index * bodySize * 1.75;
    return textBlock(wrap(value, 36), margin, y, {
      size: index === 0 ? bodySize * 1.05 : bodySize * 0.82,
      fill: index === 0 ? accent : paper,
      weight: index === 0 ? 900 : 600,
      line: bodySize * 1.25,
      family: index === 0 ? "Arial, sans-serif" : "Georgia, serif",
      label: value,
    });
  }).join("");
  const contacts = spec.contacts.map((value, index) => textBlock([value], margin, height * 0.91 + index * small * 1.35, {
    size: small,
    fill: index === 0 ? accent : foreground,
    weight: 700,
    family: "Arial, sans-serif",
    label: value,
  })).join("");
  const details = direction.visualDetails?.slice(0, 4).map((detail, index) =>
    `<circle cx="${width * 0.58 + index * width * 0.075}" cy="${height * 0.865}" r="${width * 0.006}" fill="${accent}" aria-label="${xml(detail)}"/>`,
  ).join("") ?? "";
  const grainId = `paper-${page.page}-${signature(brand) % 997}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(`${brand} — ${page.label}`)}">
    <defs>
      <filter id="${grainId}"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="4" seed="${signature(brand) % 91}"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .11"/></feComponentTransfer></filter>
      <pattern id="hatch-${page.page}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="16" stroke="${accent}" stroke-width="3" opacity=".12"/></pattern>
    </defs>
    <rect width="${width}" height="${height}" fill="${background}"/>
    ${baseImageData ? `<image href="${baseImageData}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>${scrim(`s${page.page}`, width, height)}` : ""}
    ${baseImageData ? "" : `<path d="M${width * 0.66} 0 H${width} V${height * 0.42} L${width * 0.84} ${height * 0.36} Z" fill="url(#hatch-${page.page})"/><rect width="${width}" height="${height}" filter="url(#${grainId})"/><rect x="${margin * 0.55}" y="${margin * 0.55}" width="${width - margin * 1.1}" height="${height - margin * 1.1}" fill="none" stroke="${accent}" stroke-width="2" opacity=".75"/><rect x="${margin * 0.75}" y="${margin * 0.75}" width="${width - margin * 1.5}" height="${height - margin * 1.5}" fill="none" stroke="${paper}" stroke-width="1" opacity=".18"/>${barberEmblem(brand, accent, foreground, background, width * 0.78, height * 0.205, width * 0.12)}`}
    <path d="M${margin} ${height * 0.115} H${width * 0.44}" stroke="${accent}" stroke-width="${width * 0.008}"/>
     ${textBlock(brandLines, margin, height * 0.175, { size: brandSize, fill: foreground, weight: 900, line: brandSize * 0.88, family: "Georgia, serif", label: spec.brand })}
    <path d="M${margin} ${height * 0.345} H${width - margin}" stroke="${accent}" stroke-width="2" opacity=".7"/>
    <circle cx="${width * 0.5}" cy="${height * 0.345}" r="${width * 0.01}" fill="${background}" stroke="${accent}" stroke-width="2"/>
    ${copy}
    ${services}
    ${baseImageData ? "" : `<g transform="translate(${width * 0.73} ${height * 0.79}) rotate(-16)" fill="none" stroke="${accent}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M${-width * 0.13} 0 H${width * 0.11} L${width * 0.17} ${-width * 0.035} L${width * 0.11} ${-width * 0.07} H${-width * 0.13} Z" stroke-width="${width * 0.006}"/>
      <circle cx="${-width * 0.105}" cy="${-width * 0.035}" r="${width * 0.014}" stroke-width="${width * 0.004}"/>
    </g>
    <g transform="translate(${width * 0.44} ${height * 0.815})" stroke="${paper}" stroke-linecap="round">
      <path d="M0 0 H${width * 0.2}" stroke-width="${width * 0.009}"/>
      ${Array.from({ length: 13 }, (_, index) => `<path d="M${index * width * 0.015} 0 v${width * (index % 2 ? 0.045 : 0.062)}" stroke-width="${width * 0.004}"/>`).join("")}
    </g>`}
    ${baseImageData ? "" : details}
    <path d="M${margin} ${height * 0.875} H${width - margin}" stroke="${accent}" stroke-width="2"/>
    ${contacts || textBlock([page.label], margin, height * 0.92, { size: small, fill: accent, weight: 700 })}
  </svg>`;
  const mandatory = [spec.brand, ...pageItems, ...spec.copy, ...spec.contacts].filter((value): value is string => Boolean(value));
  const missing = mandatory.filter((value) => !svg.includes(`data-content="${xml(value)}"`));
  if (missing.length) throw new Error(`Conteúdo obrigatório ausente na composição: ${missing.join(" | ")}`);
  return svg;
}

function composePriceTable(spec: DesignSpec, direction: ArtDirection, page: Page, width: number, height: number) {
  const items = catalogPageItems(spec, page.page);
  if (!items.length) throw new Error("design_page_items_required: Envie os itens da tabela de preços.");
  const labels = {
    "pt-BR": { title: "Tabela de preços", item: "Serviço / Produto", price: "Preço" },
    en: { title: "Price table", item: "Service / Product", price: "Price" },
    es: { title: "Tabla de precios", item: "Servicio / Producto", price: "Precio" },
  }[normalizeLanguage(spec.language) ?? "pt-BR"];
  const paper = color(spec.palette[0] ?? direction.palette[0], "#FFFFFF");
  const ink = contrast(paper);
  const accent = [...spec.palette, ...direction.palette].map((value) => color(value, ink)).find((value) => Math.abs(luminance(value) - luminance(paper)) > 85) ?? ink;
  const family = direction.bodyFamily ?? "Arial, sans-serif";
  const margin = width * 0.065;
  const contentWidth = width - margin * 2;
  const padding = width * 0.025;
  const fit = (value: string, x: number, top: number, boxWidth: number, preferred: number, weight = 400, fill = ink, right = false, typeface = family) => {
    const size = Math.min(preferred, boxWidth / Math.max(1, ...value.split(/\s+/).map((word) => word.length)) / 0.64);
    if (size < 16) throw new Error("A tabela precisa de um formato maior para manter o texto legível.");
    const lines = wrap(value, Math.floor(boxWidth / (size * 0.64)));
    return { height: lines.length * size * 1.35, markup: textBlock(lines, x, top + size, { size, fill, family: typeface, weight, line: size * 1.35, anchor: right ? "end" : "start", label: value }) };
  };
  const brand = spec.brand ?? spec.niche;
  const emblemSize = width * 0.14;
  const headerIcon = /barbear/i.test(spec.niche)
    ? barberEmblem(brand, accent, ink, paper, width - margin - emblemSize * 0.5, margin + emblemSize * 0.5, emblemSize * 0.5)
    : serviceIcon(spec.niche, spec.niche, width - margin - emblemSize, margin, emblemSize, accent);
  const headerWidth = headerIcon ? contentWidth - emblemSize - padding : contentWidth;
  let markup = `<rect width="${width}" height="${height}" fill="${paper}"/><rect x="${margin * 0.45}" y="${margin * 0.45}" width="${width - margin * 0.9}" height="${height - margin * 0.9}" fill="none" stroke="${accent}" stroke-opacity=".35"/><rect x="${margin}" y="${margin * 0.5}" width="${width * 0.13}" height="${height * 0.006}" fill="${accent}"/>${headerIcon}`;
  const brandBlock = fit(brand, margin, margin, headerWidth, width * 0.058, 800, ink, false, direction.titleFamily ?? "Georgia, serif");
  markup += brandBlock.markup;
  let cursor = margin + brandBlock.height + padding;
  const heading = fit(labels.title, margin, cursor, headerWidth, width * 0.038, 700, accent);
  markup += heading.markup;
  cursor += heading.height + padding;
  for (const value of spec.copy) {
    const block = fit(value, margin, cursor, contentWidth, width * 0.023);
    markup += block.markup;
    cursor += block.height + padding * 0.5;
  }
  cursor += padding;
  const rows = items.map(priceTableRow);
  const fontSize = width * 0.03;
  const priceWidth = Math.max(contentWidth * 0.27, Math.max(labels.price.length, ...rows.map((row) => row.price?.length ?? 0)) * fontSize * 0.64 + padding * 2);
  if (priceWidth > contentWidth * 0.48) throw new Error("A coluna de preços precisa de um formato maior.");
  const divider = width - margin - priceWidth;
  const iconSize = width * 0.038;
  const iconSpace = iconSize + padding * 0.65;
  const itemWidth = contentWidth - priceWidth - padding * 2 - iconSpace;
  const headerHeight = fontSize * 1.4 + padding * 2;
  const tableTop = cursor;
  markup += `<rect x="${margin}" y="${cursor}" width="${contentWidth}" height="${headerHeight}" fill="${accent}"/>`;
  markup += textBlock([labels.item], margin + padding, cursor + padding + fontSize, { size: fontSize, fill: contrast(accent), family, weight: 700 });
  markup += textBlock([labels.price], width - margin - padding, cursor + padding + fontSize, { size: fontSize, fill: contrast(accent), family, weight: 700, anchor: "end" });
  cursor += headerHeight;
  const footerBlocks = spec.contacts.map((value) => fit(value, margin, 0, contentWidth, width * 0.02));
  const footerHeight = footerBlocks.reduce((sum, block) => sum + block.height + padding * 0.4, 0) + padding * 2;
  const bottom = height - margin - footerHeight;
  const desiredRowHeight = Math.min(width * 0.19, (bottom - cursor) / rows.length);
  for (const [index, row] of rows.entries()) {
    const measure = fit(row.item, margin + padding + iconSpace, 0, itemWidth, fontSize, 600);
    const rowHeight = Math.max(desiredRowHeight, measure.height + padding * 2, iconSize + padding * 2);
    const itemTop = cursor + (rowHeight - measure.height) / 2;
    const item = fit(row.item, margin + padding + iconSpace, itemTop, itemWidth, fontSize, 600);
    const price = row.price ? fit(row.price, width - margin - padding, cursor + (rowHeight - fontSize * 1.35) / 2, priceWidth - padding * 2, fontSize, 700, ink, true) : null;
    if (cursor + rowHeight > bottom) throw new Error("A tabela precisa de mais páginas para manter todos os itens e preços legíveis.");
    const icon = serviceIcon(row.item, spec.niche, margin + padding, cursor + (rowHeight - iconSize) / 2, iconSize, accent);
    markup += `<g data-content="${xml(row.original)}"><rect x="${margin}" y="${cursor}" width="${contentWidth}" height="${rowHeight}" fill="${ink}" opacity="${index % 2 ? 0.075 : 0.025}"/>${icon}${item.markup}${price?.markup ?? ""}<path d="M${margin} ${cursor + rowHeight} H${width - margin}" stroke="${ink}" stroke-opacity=".22"/></g>`;
    cursor += rowHeight;
  }
  markup += `<rect x="${margin}" y="${tableTop}" width="${contentWidth}" height="${cursor - tableTop}" fill="none" stroke="${ink}" stroke-opacity=".35"/><path d="M${divider} ${tableTop + headerHeight} V${cursor}" stroke="${ink}" stroke-opacity=".22"/>`;
  cursor += padding * 1.5;
  for (const value of spec.contacts) {
    const block = fit(value, margin, cursor, contentWidth, width * 0.02);
    markup += block.markup;
    cursor += block.height + padding * 0.4;
  }
  if (spec.pages > 1) markup += textBlock([`${page.page} / ${spec.pages}`], width - margin, height - margin * 0.45, { size: width * 0.018, fill: ink, family, anchor: "end" });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" data-layout="price-table" role="img" aria-label="${xml(`${brand} — ${labels.title}`)}">${markup}</svg>`;
}

function composeCatalog(spec: DesignSpec, direction: ArtDirection, page: Page, width: number, height: number, image?: string) {
  const invalid = validateDesignContent(spec);
  if (invalid) throw new Error(`${invalid.code}: ${invalid.message}`);
  const layout = catalogLayout(spec, direction);
  const items = catalogPageItems(spec, page.page);
  if (!items.length) throw new Error("design_page_items_required: Esta página não contém itens. Reduza a quantidade de páginas ou envie mais itens.");
  const columns = catalogColumns(spec, layout, items.length);
  const margin = width * 0.065;
  const gap = width * 0.035;
  const paper = color(direction.palette[0], "#FAFAF7");
  const ink = contrast(paper);
  const accent = direction.palette.map((value) => color(value, ink)).find((value) => Math.abs(luminance(value) - luminance(paper)) > 85) ?? ink;
  const titleFamily = direction.titleFamily ?? "Georgia, serif";
  const bodyFamily = direction.bodyFamily ?? "Arial, sans-serif";
  const brand = spec.brand ?? spec.niche;
  const contentWidth = width - margin * 2;
  const fitted = (value: string, x: number, top: number, boxWidth: number, boxHeight: number, preferred: number, family: string, weight = 400, fill = ink) => {
    for (let size = preferred; size >= 14; size -= 1) {
      const capacity = Math.max(1, Math.floor(boxWidth / (size * 0.64)));
      const lines = wrap(value, capacity);
      if (lines.some((line) => line.length > capacity) || lines.length * size * 1.3 > boxHeight) continue;
      checkTextFit(lines.join("\n"), x, top + size, size, boxWidth, top + boxHeight, size * 1.3);
      return textBlock(lines, x, top + size, { size, fill, family, weight, line: size * 1.3, label: value });
    }
    throw new Error(`Conteúdo não cabe com leitura profissional: ${value.slice(0, 100)}. Aumente a quantidade de páginas.`);
  };
  let markup = `<rect width="${width}" height="${height}" fill="${paper}"/>`;
  markup += `<path d="M${margin} ${margin * 0.65} H${width - margin}" stroke="${accent}" stroke-width="3"/>`;
  markup += fitted(brand, margin, margin, contentWidth, height * 0.125, width * 0.062, titleFamily, 800);
  let cursor = margin + height * 0.125;
  for (const value of spec.copy) {
    const boxHeight = Math.max(height * 0.042, wrap(value, 50).length * width * 0.029);
    markup += fitted(value, margin, cursor, contentWidth, boxHeight, width * 0.025, bodyFamily, 400);
    cursor += boxHeight + gap * 0.25;
  }
  cursor += gap;
  // Image is confined to an independent editorial panel. Never a full-page background or a repeated product crop.
  const noImage = /sem (?:foto|imagem|fotografia)/i.test(spec.notes ?? "");
  const imageHeight = image && !noImage ? height * (layout === "editorial" ? 0.28 : layout === "product-grid" ? 0.19 : 0.13) : 0;
  if (imageHeight) {
    const imageWidth = layout === "editorial" ? contentWidth * 0.79 : contentWidth;
    const imageX = layout === "editorial" && page.page % 2 === 0 ? margin + contentWidth - imageWidth : margin;
    markup += `<svg x="${imageX}" y="${cursor}" width="${imageWidth}" height="${imageHeight}" viewBox="0 0 ${imageWidth} ${imageHeight}" overflow="hidden"><image href="${image}" width="${imageWidth}" height="${imageHeight}" preserveAspectRatio="xMidYMid slice"/></svg>`;
    cursor += imageHeight + gap;
  }
  const footerHeight = Math.max(height * 0.07, spec.contacts.length * width * 0.028 + gap);
  const bottom = height - margin - footerHeight;
  const rows = Math.max(1, Math.ceil(items.length / columns));
  const availableRowHeight = (bottom - cursor - gap * (rows - 1)) / rows;
  // A service price belongs beside its service, never at the bottom of a giant empty tile.
  const rowHeight = Math.min(availableRowHeight, width * (layout === "service-list" ? 0.14 : 0.22));
  if (items.length && rowHeight < 50) throw new Error("O catálogo precisa de mais páginas para manter itens e contatos legíveis");
  const cellWidth = (contentWidth - gap * (columns - 1)) / columns;
  items.forEach((value, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const x = margin + column * (cellWidth + gap);
    const y = cursor + row * (rowHeight + gap);
    const match = value.match(/^(.*?)\s+((?:R\$|\$|€)\s*[\d.,]+)\s*$/i);
    const title = match?.[1] ?? value;
    const price = match?.[2];
    const priceHeight = price && layout !== "service-list" ? Math.min(rowHeight * 0.28, width * 0.045) : 0;
    markup += `<g data-content="${xml(value)}" aria-label="${xml(value)}"><path d="M${x} ${y} H${x + cellWidth}" stroke="${accent}" stroke-width="${layout === "service-list" ? 1 : 2}"/>`;
    const titleWidth = layout === "service-list" && price ? cellWidth * 0.72 : cellWidth;
    markup += fitted(title, x, y + gap * 0.4, titleWidth, rowHeight - priceHeight - gap * 0.6, width * (layout === "editorial" ? 0.034 : 0.028), layout === "service-list" ? bodyFamily : titleFamily, 600);
    if (price) markup += layout === "service-list"
      ? fitted(price, x + cellWidth * 0.77, y + gap * 0.4, cellWidth * 0.23, rowHeight - gap * 0.6, width * 0.027, bodyFamily, 700, accent)
      : fitted(price, x, y + rowHeight - priceHeight, cellWidth, priceHeight, width * 0.027, bodyFamily, 700, accent);
    markup += "</g>";
  });
  const footerY = height - margin - footerHeight + gap;
  markup += `<path d="M${margin} ${footerY - gap * 0.5} H${width - margin}" stroke="${ink}" stroke-width="1"/>`;
  spec.contacts.forEach((value, index) => {
    const contactHeight = (footerHeight - gap) / Math.max(spec.contacts.length, 1);
    markup += fitted(value, margin, footerY + index * contactHeight, contentWidth * 0.9, contactHeight, width * 0.018, bodyFamily, 400);
  });
  markup += `<text x="${width - margin}" y="${height - margin}" text-anchor="end" font-family="${xml(bodyFamily)}" font-size="${width * 0.017}" fill="${ink}">${page.page} / ${spec.pages}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" data-layout="${layout}" role="img" aria-label="${xml(brand)}">${markup}</svg>`;
  const missing = [brand, ...items, ...spec.copy, ...spec.contacts].filter((value) => !svg.includes(`data-content="${xml(value)}"`));
  if (missing.length) throw new Error(`Conteúdo obrigatório ausente: ${missing.join(" | ")}`);
  return svg;
}

export function composeSvg(spec: DesignSpec, direction: ArtDirection, page: Page, width: number, height: number, baseImageData?: string, fonts?: PriceTableFonts) {
  if (usesPriceTable(spec)) {
    const items = catalogPageItems(spec, page.page);
    if (!items.length) throw new Error("design_page_items_required: Envie os itens da tabela de preços.");
    try {
      return composePriceTableArt({ spec, direction, page, items, width, height, fonts });
    } catch (error) {
      if (/mais páginas|até 3 textos/.test(String(error))) throw error;
      return composePriceTable(spec, direction, page, width, height);
    }
  }
  if (spec.kind === "catalog" || spec.kind === "menu") return composeCatalog(spec, direction, page, width, height, baseImageData);
  if (/barbear/.test(spec.niche.toLowerCase()) && spec.kind !== "logo" && spec.kind !== "brand_identity") {
    try {
      return composeBarberPoster(spec, direction, page, width, height, baseImageData);
    } catch {
      /* layout alternativo abaixo, com grade adaptável */
    }
  }
  const rawBackground = color(direction.palette[0] ?? spec.palette[0], "#111111");
  const background = baseImageData && luminance(rawBackground) > 90 ? "#0E0E0E" : rawBackground;
  const foreground = baseImageData ? "#FFFFFF" : contrast(background);
  const accentCandidate = color(direction.palette[1] ?? spec.palette[1], "#FFD700");
  const accent = luminance(background) < 100 ? bright(accentCandidate, "#FFD700") : accentCandidate;
  const secondary = color(direction.palette[2] ?? spec.palette[2], "#F4F1EA");
  const margin = Math.round(width * 0.07);
  const isBarber = /barbear/.test(spec.niche.toLowerCase());
  const titleSize = Math.max(42, Math.round(width * (isBarber ? 0.082 : 0.07)));
  const pageItems = spec.pages > 1
    ? spec.items.filter((_, index) => index % spec.pages === Math.max(0, page.page - 1))
    : spec.items;
  const contentWeight = pageItems.reduce((total, item) => total + item.length, 0) + spec.copy.join("").length;
  const bodySize = Math.max(17, Math.round(width * (contentWeight > 420 ? 0.019 : contentWeight > 240 ? 0.023 : 0.027)));
  const smallSize = Math.max(17, Math.round(width * 0.019));
  const brand = spec.brand ?? spec.niche;
  let brandLines = wrap(brand, Math.max(10, Math.round(width / titleSize * (isBarber ? 9 : 13))));
  const longestBrandLine = Math.max(...brandLines.map((line) => line.length), 1);
  let fittedTitleSize = Math.min(titleSize, (width * 0.55) / (longestBrandLine * 0.64));
  brandLines = wrap(brand, Math.max(10, Math.floor((width * 0.55) / (fittedTitleSize * 0.64))));
  fittedTitleSize = Math.min(fittedTitleSize, (height * 0.175) / (1 + 0.95 * Math.max(0, brandLines.length - 1)));
  brandLines.forEach((line) => checkTextFit(line, margin, height * (isBarber ? 0.18 : 0.17), fittedTitleSize, width * 0.55, height * 0.35));
  if (height * 0.17 + (brandLines.length - 1) * fittedTitleSize * 0.95 + fittedTitleSize > height * 0.35) throw new Error("O nome da marca não cabe na arte");
  const contentStart = Math.round(height * 0.44);
  const itemHeight = Math.round(bodySize * 1.4);
  const isListing = false;
  const isIdentity = spec.kind === "logo" || spec.kind === "brand_identity";
  const columns = isListing && pageItems.length > 4 ? 2 : 1;
  const columnWidth = (width - margin * 2 - (columns - 1) * margin * 0.55) / columns;
  const rows = Math.max(1, Math.ceil(pageItems.length / columns));
  const availableBody = height * 0.39;
  const rowHeight = Math.min(bodySize * 3.4, availableBody / Math.max(rows, 1));
  const copyLines = spec.copy.map((value) => wrap(value, 34));
  const copyEnd = copyLines.reduce((end, lines, index) => Math.max(end, contentStart + index * itemHeight * 1.8 + (lines.length - 1) * itemHeight + bodySize), contentStart);
  const itemsStart = spec.copy.length ? copyEnd + bodySize * 1.4 : contentStart;
  if (pageItems.length && itemsStart + (rows - 1) * rowHeight + bodySize > height * 0.85) {
    throw new Error("Os itens não cabem sem sobreposição; distribua o conteúdo em mais páginas");
  }
  spec.copy.forEach((value, index) => {
    copyLines[index].forEach((line) => checkTextFit(line, margin, contentStart + index * itemHeight * 1.8, index === 0 ? bodySize * 1.25 : bodySize, width - margin * 2, pageItems.length ? itemsStart - bodySize : height * 0.85));
  });
  spec.contacts.forEach((value, index) => wrap(value, 62).forEach((line, lineIndex) => checkTextFit(line, margin, height * 0.905 + index * smallSize * 1.35 + lineIndex * smallSize * 1.35, smallSize, width - margin * 2, height - margin)));
  const copyMarkup = spec.copy.map((value, index) => textBlock(copyLines[index], margin, contentStart + index * itemHeight * 1.8, {
    size: index === 0 ? Math.round(bodySize * 1.25) : bodySize,
    fill: index === 0 ? accent : foreground,
    weight: 800,
    line: itemHeight,
    family: direction.bodyFamily,
    label: value,
  })).join("");
  const itemMarkup = pageItems.map((value, index) => {
    const column = Math.floor(index / rows);
    const row = index % rows;
    const x = margin + column * (columnWidth + margin * 0.55);
    const y = itemsStart + row * rowHeight;
    const parts = value.match(/^(.*?)(\s+(?:R\$|\$|€)\s*[\d.,]+)$/i);
    const title = parts?.[1]?.trim() || value;
    const price = parts?.[2]?.trim();
    const marker = isListing ? `<circle cx="${x + bodySize * 0.35}" cy="${y - bodySize * 0.12}" r="${bodySize * 0.34}" fill="${accent}"/><text x="${x + bodySize * 0.35}" y="${y + bodySize * 0.08}" fill="${background}" font-family="Arial, sans-serif" font-size="${bodySize * 0.55}" font-weight="900" text-anchor="middle">${String(index + 1).padStart(2, "0")}</text>` : "";
    const textX = x + (isListing ? bodySize * 1.2 : 0);
    const lines = wrap(title, columns === 2 ? 24 : 42);
    lines.forEach((line) => checkTextFit(line, textX, y, bodySize, columnWidth - (textX - x) - (price ? bodySize * 4 : 0), height * 0.85));
    if (lines.length > 1 && rowHeight < itemHeight * lines.length) throw new Error(`Item não cabe sem sobreposição: ${value}`);
    return `<g>${marker}${textBlock(lines, textX, y, { size: bodySize, fill: foreground, weight: 700, line: itemHeight, family: direction.bodyFamily, label: value })}${price ? `<rect x="${x + columnWidth - Math.max(bodySize * 4.6, price.length * bodySize * 0.62 + bodySize)}" y="${y - bodySize * 1.05}" width="${Math.max(bodySize * 4.6, price.length * bodySize * 0.62 + bodySize)}" height="${bodySize * 1.5}" rx="${bodySize * 0.75}" fill="${accent}"/><text x="${x + columnWidth - Math.max(bodySize * 4.6, price.length * bodySize * 0.62 + bodySize) / 2}" y="${y}" fill="${contrast(accent)}" font-family="${xml(direction.bodyFamily ?? "Arial, sans-serif")}" font-size="${bodySize * 0.9}" font-weight="900" text-anchor="middle">${xml(price)}</text>` : ""}<path d="M${textX} ${y + bodySize * 0.65} H${x + columnWidth}" stroke="${foreground}" stroke-width="1" opacity="0.18"/></g>`;
  }).join("");
  const identityMarkup = isIdentity && !baseImageData ? `<g>
    <circle cx="${width * 0.72}" cy="${height * 0.61}" r="${width * 0.105}" fill="none" stroke="${accent}" stroke-width="${Math.max(3, width * 0.006)}"/>
    <text x="${width * 0.72}" y="${height * 0.635}" fill="${foreground}" font-family="${xml(direction.titleFamily ?? "Arial Black, sans-serif")}" font-size="${width * 0.1}" font-weight="900" text-anchor="middle">${xml(brand.slice(0, 1).toUpperCase())}</text>
    ${direction.palette.slice(0, 4).map((value, index) => `<rect x="${margin + index * width * 0.105}" y="${height * 0.73}" width="${width * 0.085}" height="${width * 0.085}" rx="${width * 0.01}" fill="${color(value, accent)}"/><text x="${margin + index * width * 0.105}" y="${height * 0.73 + width * 0.115}" fill="${foreground}" font-family="Arial, sans-serif" font-size="${smallSize * 0.72}">${xml(color(value, accent).toUpperCase())}</text>`).join("")}
  </g>` : "";
  const contactMarkup = spec.contacts.map((value, index) => textBlock(wrap(value, 62), margin, Math.round(height * 0.905) + index * Math.round(smallSize * 1.35), {
    size: smallSize,
    fill: accent,
    weight: 700,
    line: Math.round(smallSize * 1.35),
    family: direction.bodyFamily,
    label: value,
  })).join("");
  const mandatory = [spec.brand, ...pageItems, ...spec.copy, ...spec.contacts].filter((value): value is string => Boolean(value));
  const style = direction.styleWords.join(" ").toLowerCase();
  const ornamental = /vintage|retro|art deco|luxury/.test(style)
    ? `<rect x="${margin * 0.55}" y="${margin * 0.55}" width="${width - margin * 1.1}" height="${height - margin * 1.1}" rx="${/art deco/.test(style) ? 0 : 18}" fill="none" stroke="${accent}" stroke-width="2" opacity="0.55"/>`
    : /geometric|brutalist|bold/.test(style)
      ? `<circle cx="${width * 0.91}" cy="${height * 0.76}" r="${width * 0.12}" fill="none" stroke="${accent}" stroke-width="${Math.max(5, width * 0.012)}" opacity="0.35"/>`
      : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${xml(`${page.label} — ${brand}`)}">
  <rect width="${width}" height="${height}" fill="${background}"/>
   ${baseImageData ? `<image href="${baseImageData}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>${scrim(`g${page.page}`, width, height)}` : ""}
   ${baseImageData ? "" : isBarber ? "" : texture(spec, direction, accent, width, height)}
   ${baseImageData ? "" : `<rect x="0" y="0" width="${Math.round(width * (isListing ? 0.018 : 0.025))}" height="${height}" fill="${accent}"/>`}
   ${baseImageData ? "" : isBarber ? barberCraft(spec, page, accent, secondary, foreground, background, width, height, margin) : `<path d="M${width * 0.54} 0 H${width} V${height * 0.50} Z" fill="${secondary}" opacity="0.10"/>`}
   ${baseImageData ? "" : ornamental}
   ${baseImageData ? "" : isBarber ? "" : motif(spec, direction, accent, foreground, width, height)}
  ${isBarber ? badge(page.label.toUpperCase(), margin, margin, accent, background, smallSize * 0.72) : ""}
  ${textBlock(brandLines, margin, Math.round(height * (isBarber ? 0.18 : 0.17)), { size: fittedTitleSize, fill: foreground, weight: 800, line: Math.round(fittedTitleSize * 0.95), family: isBarber ? "Georgia, serif" : direction.titleFamily, label: spec.brand })}
  <rect x="${margin}" y="${Math.round(height * 0.365)}" width="${Math.round(width * 0.22)}" height="${Math.max(7, width * 0.01)}" fill="${accent}"/>
  ${copyMarkup}
  ${itemMarkup}
  ${identityMarkup}
   ${baseImageData ? "" : craftDetails(spec, direction, accent, foreground, width, height)}
  <rect x="${margin}" y="${Math.round(height * 0.865)}" width="${width - margin * 2}" height="1" fill="${foreground}" opacity="0.28"/>
  ${contactMarkup || textBlock([page.label], margin, Math.round(height * 0.905), { size: smallSize, fill: accent, weight: 700, family: direction.bodyFamily })}
  </svg>`;

  const missing = mandatory.filter((value) => !svg.includes(`data-content="${xml(value)}"`));
  if (missing.length) throw new Error(`Conteúdo obrigatório ausente na composição: ${missing.join(" | ")}`);
  return svg;
}

export async function composeDesignAsset(
  admin: any,
  opts: {
    spec: DesignSpec;
    direction: ArtDirection;
    page: Page;
    width: number;
    height: number;
    baseImageUrl?: string;
    sourceModel?: string;
    sourceProvider?: string;
  },
) {
  let baseImageData: string | undefined;
  if (opts.baseImageUrl) {
    const response = await fetch(opts.baseImageUrl);
    if (!response.ok) throw new Error(`A base visual Nexus não pôde ser incorporada: HTTP ${response.status}`);
    const mime = response.headers.get("content-type") || "image/png";
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!mime.startsWith("image/") || bytes.length < 40_000) {
      throw new Error("A base visual Nexus recebida não é uma imagem válida em qualidade de produção");
    }
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    baseImageData = `data:${mime};base64,${btoa(binary)}`;
  }
  const fonts = usesPriceTable(opts.spec) ? await loadPriceTableFonts() : undefined;
  const svg = composeSvg(opts.spec, opts.direction, opts.page, opts.width, opts.height, baseImageData, fonts);
  let bytes: Uint8Array = new TextEncoder().encode(svg);
  let mime = "image/svg+xml";
  try {
    const { svgToPng } = await import("./png.server");
    bytes = await svgToPng(svg, opts.width);
    mime = "image/png";
  } catch (error) {
    console.error("[designer] PNG rasterization failed, delivering SVG", error);
  }
  const day = new Date().toISOString().slice(0, 10);
  const path = `design/${day}/${crypto.randomUUID()}.${mime === "image/png" ? "png" : "svg"}`;
  const upload = await admin.storage.from(BUCKET).upload(path, bytes, {
    contentType: mime,
    upsert: false,
  });
  if (upload.error) throw new Error(`Falha ao salvar a arte: ${upload.error.message}`);
  const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
  if (!signed.data?.signedUrl) throw new Error("A arte foi criada, mas a URL de entrega não pôde ser emitida");
  return {
    url: signed.data.signedUrl,
    mime,
    model: opts.sourceModel ? `nexus-layout+${opts.sourceModel}` : usesPriceTable(opts.spec) ? `nexus-price-table-art:${svg.match(/data-variant="([a-z]+)"/)?.[1] ?? "classic"}` : "nexus-art-director-v2",
    provider: opts.sourceProvider ? `nexus-router:${opts.sourceProvider}` : "nexus-local",
  };
}