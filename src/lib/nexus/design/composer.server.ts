// Nexus Design — compositor vetorial interno, gratuito e determinístico.
// Produz SVG original sem chamar geradores externos, preservando literalmente
// todo o conteúdo recebido no briefing.
import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";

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
  options: { size: number; fill: string; weight?: number; line?: number; family?: string; anchor?: string },
) {
  const lineHeight = options.line ?? Math.round(options.size * 1.25);
  return `<text x="${x}" y="${y}" fill="${options.fill}" font-family="${xml(options.family ?? "Arial, sans-serif")}" font-size="${options.size}" font-weight="${options.weight ?? 400}" text-anchor="${options.anchor ?? "start"}">${lines
    .map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : lineHeight}">${xml(line)}</tspan>`)
    .join("")}</text>`;
}

function motif(spec: DesignSpec, accent: string, ink: string, width: number, height: number) {
  const niche = spec.niche.toLowerCase();
  const cx = width * 0.78;
  const cy = height * 0.28;
  const stroke = `stroke="${accent}" stroke-width="${Math.max(6, width / 120)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  if (/barbear|sal[aã]o/.test(niche)) {
    return `<g opacity="0.95" ${stroke}><circle cx="${cx - 70}" cy="${cy}" r="45"/><circle cx="${cx + 70}" cy="${cy}" r="45"/><path d="M${cx - 38} ${cy - 28} L${cx + 180} ${cy - 150} M${cx + 38} ${cy - 28} L${cx - 180} ${cy - 150}"/><path d="M${cx - 180} ${cy - 150} l-45 -30 M${cx + 180} ${cy - 150} l45 -30"/></g>`;
  }
  if (/pizza|restaurante|caf[eé]|confeitaria|hamburg/.test(niche)) {
    return `<g opacity="0.96"><circle cx="${cx}" cy="${cy}" r="${width * 0.13}" fill="${accent}"/><circle cx="${cx}" cy="${cy}" r="${width * 0.105}" fill="${ink}" opacity="0.2"/><circle cx="${cx - 42}" cy="${cy - 30}" r="15" fill="${ink}"/><circle cx="${cx + 50}" cy="${cy + 35}" r="18" fill="${ink}"/><circle cx="${cx + 35}" cy="${cy - 60}" r="12" fill="${ink}"/></g>`;
  }
  if (/academia|fitness/.test(niche)) {
    return `<g opacity="0.95" ${stroke}><path d="M${cx - 150} ${cy} H${cx + 150}"/><rect x="${cx - 170}" y="${cy - 65}" width="45" height="130" rx="8" fill="${accent}"/><rect x="${cx + 125}" y="${cy - 65}" width="45" height="130" rx="8" fill="${accent}"/></g>`;
  }
  if (/cl[ií]nica|odonto|est[eé]tica/.test(niche)) {
    return `<g opacity="0.95"><circle cx="${cx}" cy="${cy}" r="${width * 0.13}" fill="${accent}"/><path d="M${cx} ${cy - 75} V${cy + 75} M${cx - 75} ${cy} H${cx + 75}" stroke="${ink}" stroke-width="24" stroke-linecap="round"/></g>`;
  }
  return `<g opacity="0.95"><rect x="${cx - width * 0.13}" y="${cy - width * 0.13}" width="${width * 0.26}" height="${width * 0.26}" rx="${width * 0.03}" fill="${accent}" transform="rotate(8 ${cx} ${cy})"/><circle cx="${cx}" cy="${cy}" r="${width * 0.07}" fill="${ink}" opacity="0.22"/></g>`;
}

function composeSvg(spec: DesignSpec, direction: ArtDirection, page: Page, width: number, height: number) {
  const background = color(direction.palette[0] ?? spec.palette[0], "#111111");
  const accent = color(direction.palette[1] ?? spec.palette[1], "#FFD700");
  const secondary = color(direction.palette[2] ?? spec.palette[2], "#F4F1EA");
  const foreground = contrast(background);
  const margin = Math.round(width * 0.07);
  const titleSize = Math.max(42, Math.round(width * 0.07));
  const bodySize = Math.max(22, Math.round(width * 0.027));
  const smallSize = Math.max(17, Math.round(width * 0.019));
  const brand = spec.brand ?? spec.niche;
  const brandLines = wrap(brand, Math.max(10, Math.round(width / titleSize * 13)));
  const itemLines = spec.items.flatMap((item, index) => wrap(`${String(index + 1).padStart(2, "0")}  ${item}`, 42));
  const copyLines = spec.copy.flatMap((item) => wrap(item, 48));
  const contactLines = spec.contacts.flatMap((item) => wrap(item, 60));
  const source = direction.referenceSummary || direction.recipe.slice(0, 2).join(" · ");
  const contentStart = Math.round(height * 0.43);
  const itemHeight = Math.round(bodySize * 1.55);
  const maxBodyLines = Math.max(3, Math.floor((height * 0.38) / itemHeight));
  const allBody = [...copyLines, ...itemLines];
  const shownBody = allBody.slice(0, maxBodyLines);
  const overflow = allBody.slice(maxBodyLines);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(`${page.label} — ${brand}`)}">
  <rect width="${width}" height="${height}" fill="${background}"/>
  <rect x="0" y="0" width="${Math.round(width * 0.025)}" height="${height}" fill="${accent}"/>
  <path d="M${width * 0.56} 0 H${width} V${height * 0.52} Z" fill="${secondary}" opacity="0.10"/>
  ${motif(spec, accent, foreground, width, height)}
  <text x="${margin}" y="${margin}" fill="${accent}" font-family="Arial, sans-serif" font-size="${smallSize}" font-weight="700">${xml(spec.kind.replaceAll("_", " ").toUpperCase())} · ${xml(spec.niche.toUpperCase())}</text>
  ${textBlock(brandLines, margin, Math.round(height * 0.17), { size: titleSize, fill: foreground, weight: 800, line: Math.round(titleSize * 0.95), family: direction.titleFamily })}
  <rect x="${margin}" y="${Math.round(height * 0.365)}" width="${Math.round(width * 0.22)}" height="${Math.max(7, width * 0.01)}" fill="${accent}"/>
  ${textBlock(shownBody, margin, contentStart, { size: bodySize, fill: foreground, weight: 500, line: itemHeight, family: direction.bodyFamily })}
  ${overflow.length ? textBlock(overflow, Math.round(width * 0.54), contentStart + itemHeight, { size: smallSize, fill: foreground, weight: 500, line: Math.round(smallSize * 1.55), family: direction.bodyFamily }) : ""}
  <rect x="${margin}" y="${Math.round(height * 0.865)}" width="${width - margin * 2}" height="1" fill="${foreground}" opacity="0.28"/>
  ${textBlock(contactLines.length ? contactLines : [page.label], margin, Math.round(height * 0.905), { size: smallSize, fill: accent, weight: 700, line: Math.round(smallSize * 1.35), family: direction.bodyFamily })}
  <text x="${width - margin}" y="${height - margin * 0.55}" fill="${foreground}" opacity="0.45" font-family="Arial, sans-serif" font-size="${Math.max(12, smallSize - 4)}" text-anchor="end">${xml(source.slice(0, 100))}</text>
  </svg>`;

  const mandatory = [spec.brand, ...spec.items, ...spec.copy, ...spec.contacts].filter((value): value is string => Boolean(value));
  const missing = mandatory.filter((value) => !svg.includes(xml(value)));
  if (missing.length) throw new Error(`Conteúdo obrigatório ausente na composição: ${missing.join(" | ")}`);
  if (/watermark|marca d['’]?água|canva|pinterest/i.test(svg.replace(source, ""))) {
    throw new Error("A composição contém indicação proibida de marca d'água");
  }
  return svg;
}

export async function composeDesignAsset(
  admin: any,
  opts: { spec: DesignSpec; direction: ArtDirection; page: Page; width: number; height: number },
) {
  const svg = composeSvg(opts.spec, opts.direction, opts.page, opts.width, opts.height);
  const bytes = new TextEncoder().encode(svg);
  const day = new Date().toISOString().slice(0, 10);
  const path = `design/${day}/${crypto.randomUUID()}.svg`;
  const upload = await admin.storage.from(BUCKET).upload(path, bytes, {
    contentType: "image/svg+xml",
    upsert: false,
  });
  if (upload.error) throw new Error(`Falha ao salvar a arte: ${upload.error.message}`);
  const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
  if (!signed.data?.signedUrl) throw new Error("A arte foi criada, mas a URL de entrega não pôde ser emitida");
  return {
    url: signed.data.signedUrl,
    mime: "image/svg+xml",
    model: "nexus-vector-composer-v1",
    provider: "nexus-local",
  };
}