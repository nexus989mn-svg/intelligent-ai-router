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
  options: { size: number; fill: string; weight?: number; line?: number; family?: string; anchor?: string; label?: string },
) {
  const lineHeight = options.line ?? Math.round(options.size * 1.25);
  return `<text x="${x}" y="${y}" fill="${options.fill}" font-family="${xml(options.family ?? "Arial, sans-serif")}" font-size="${options.size}" font-weight="${options.weight ?? 400}" text-anchor="${options.anchor ?? "start"}"${options.label ? ` aria-label="${xml(options.label)}" data-content="${xml(options.label)}"` : ""}>${lines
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
  const pageItems = spec.pages > 1
    ? spec.items.filter((_, index) => index % spec.pages === Math.max(0, page.page - 1))
    : spec.items;
  const contentWeight = pageItems.reduce((total, item) => total + item.length, 0) + spec.copy.join("").length;
  const bodySize = Math.max(17, Math.round(width * (contentWeight > 420 ? 0.019 : contentWeight > 240 ? 0.023 : 0.027)));
  const smallSize = Math.max(17, Math.round(width * 0.019));
  const brand = spec.brand ?? spec.niche;
  const brandLines = wrap(brand, Math.max(10, Math.round(width / titleSize * 13)));
  const contentStart = Math.round(height * 0.43);
  const itemHeight = Math.round(bodySize * 1.55);
  const bodyEntries = [
    ...spec.copy.map((value) => ({ value, lines: wrap(value, 44), weight: 700 })),
    ...pageItems.map((value, index) => ({ value, lines: wrap(`${String(index + 1).padStart(2, "0")}  ${value}`, 42), weight: 500 })),
  ];
  let cursorY = contentStart;
  const bodyMarkup = bodyEntries.map((entry) => {
    const block = textBlock(entry.lines, margin, cursorY, {
      size: bodySize,
      fill: foreground,
      weight: entry.weight,
      line: itemHeight,
      family: direction.bodyFamily,
      label: entry.value,
    });
    cursorY += Math.max(1, entry.lines.length) * itemHeight + Math.round(bodySize * 0.4);
    return block;
  }).join("");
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

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${xml(`${page.label} — ${brand}`)}">
  <rect width="${width}" height="${height}" fill="${background}"/>
  <rect x="0" y="0" width="${Math.round(width * 0.025)}" height="${height}" fill="${accent}"/>
  <path d="M${width * 0.56} 0 H${width} V${height * 0.52} Z" fill="${secondary}" opacity="0.10"/>
  ${ornamental}
  ${motif(spec, accent, foreground, width, height)}
  <text x="${margin}" y="${margin}" fill="${accent}" font-family="Arial, sans-serif" font-size="${smallSize}" font-weight="700">${xml(spec.kind.replaceAll("_", " ").toUpperCase())} · ${xml(spec.niche.toUpperCase())}</text>
  ${textBlock(brandLines, margin, Math.round(height * 0.17), { size: titleSize, fill: foreground, weight: 800, line: Math.round(titleSize * 0.95), family: direction.titleFamily, label: spec.brand })}
  <rect x="${margin}" y="${Math.round(height * 0.365)}" width="${Math.round(width * 0.22)}" height="${Math.max(7, width * 0.01)}" fill="${accent}"/>
  ${bodyMarkup}
  <rect x="${margin}" y="${Math.round(height * 0.865)}" width="${width - margin * 2}" height="1" fill="${foreground}" opacity="0.28"/>
  ${contactMarkup || textBlock([page.label], margin, Math.round(height * 0.905), { size: smallSize, fill: accent, weight: 700, family: direction.bodyFamily })}
  </svg>`;

  const missing = mandatory.filter((value) => !svg.includes(`data-content="${xml(value)}"`));
  if (missing.length) throw new Error(`Conteúdo obrigatório ausente na composição: ${missing.join(" | ")}`);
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