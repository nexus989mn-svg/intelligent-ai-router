// Nexus Design — Skills de direção de arte (gratuitas, sem modelo pago).
//
// Por que existe: os geradores de imagem gratuitos (Flux/SDXL/gpt-image via Pollinations)
// se perdem com prompts longos, em português e cheios de regras. Eles funcionam bem com
// prompts CURTOS, em INGLÊS, descrevendo cena, luz, lente e composição. E erram textos.
// Então: a IA gera só a imagem (sem nenhuma letra) e o compositor da Nexus coloca todo o
// texto literal do cliente por cima, com tipografia controlada.
//
// Este módulo é puro (sem rede) e testável.
import type { DesignSpec } from "./brief";

export interface NichePlaybook {
  id: string;
  label: string;
  match: RegExp;
  /** cenas fotográficas que funcionam para o nicho (inglês, curtas) */
  scenes: string[];
  lighting: string;
  lens: string;
  grading: string;
  materials: string;
  /** paleta de apoio quando o cliente não definiu cores */
  palette: string[];
  titleFamily: string;
  bodyFamily: string;
  avoid: string;
}

export const NICHE_PLAYBOOKS: NichePlaybook[] = [
  {
    id: "barbearia",
    label: "Barbearia",
    match: /barbear|barber|barbeiro/i,
    scenes: [
      "vintage barber chair in a moody barbershop, chrome details",
      "close-up of a straight razor and shaving brush on dark wood",
      "barber trimming a beard with precision, shallow depth of field",
      "barber tools neatly arranged on black leather",
    ],
    lighting: "low-key cinematic lighting with warm rim light",
    lens: "50mm, f/1.8, shallow depth of field",
    grading: "deep blacks, warm amber highlights, subtle film grain",
    materials: "leather, brushed steel, dark wood, brass",
    palette: ["#0E0E0E", "#C9A227", "#F2E8D5"],
    titleFamily: "Georgia, serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "cartoon, clipart, neon colors, cluttered background",
  },
  {
    id: "restaurante",
    label: "Restaurante / Pizzaria / Hamburgueria",
    match:
      /pizza|restaurante|hamburg|burger|lanchonete|comida|gastronom|bistr|churrasc|food|a[çc]a[íi]|sushi|japon/i,
    scenes: [
      "hero shot of the signature dish on a rustic table, steam rising",
      "overhead flat lay of fresh ingredients around the dish",
      "close-up macro of melted cheese and crispy texture",
      "chef hands finishing a plate, motion and craft",
    ],
    lighting: "soft directional window light with appetizing highlights",
    lens: "85mm macro, crisp focus on the food",
    grading: "rich warm tones, saturated but natural, appetizing contrast",
    materials: "rustic wood, ceramic plates, linen, fresh herbs",
    palette: ["#1A0F0A", "#D9472B", "#F4E3C1"],
    titleFamily: "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "plastic-looking food, distorted plates, extra fingers, messy background",
  },
  {
    id: "estetica",
    label: "Estética / Salão / Clínica de beleza",
    match:
      /est[eé]tica|sal[aã]o|beleza|beauty|cabelo|unha|manicure|sobrancelha|cil[ií]os|maquiagem|spa/i,
    scenes: [
      "elegant spa treatment room with soft towels and botanicals",
      "close-up of glowing healthy skin with soft focus",
      "luxury skincare products on marble with water droplets",
      "minimal beauty studio interior, calm and clean",
    ],
    lighting: "soft diffused high-key light",
    lens: "85mm portrait lens, creamy bokeh",
    grading: "clean pastel tones, luminous skin, gentle contrast",
    materials: "marble, satin, glass, eucalyptus leaves",
    palette: ["#F6EFEA", "#C8A27A", "#2B2B2B"],
    titleFamily: "Georgia, serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "over-retouched plastic skin, distorted faces, harsh shadows",
  },
  {
    id: "clinica",
    label: "Clínica / Odonto / Saúde",
    match: /cl[ií]nica|odonto|dent|m[eé]dic|sa[uú]de|fisio|psic|nutri/i,
    scenes: [
      "bright modern clinic reception with clean lines",
      "dentist tools arranged precisely on a white tray",
      "friendly professional consultation space, natural light",
      "abstract clean medical background with soft gradients",
    ],
    lighting: "bright even daylight, clean and trustworthy",
    lens: "35mm, sharp focus",
    grading: "clean whites, soft blues and teals, low saturation",
    materials: "white surfaces, glass, stainless steel, plants",
    palette: ["#FFFFFF", "#1F7A8C", "#0B2E3C"],
    titleFamily: "Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "blood, needles close-up, scary equipment, distorted teeth",
  },
  {
    id: "academia",
    label: "Academia / Fitness / Personal",
    match: /academia|fitness|gym|personal|treino|crossfit|muscula|pilates|yoga/i,
    scenes: [
      "athlete lifting a barbell in a dramatic gym, chalk dust in the air",
      "dumbbells and kettlebells on a rubber floor, strong shadows",
      "runner in motion with dynamic blur",
      "focused athlete tying shoes before training",
    ],
    lighting: "hard dramatic side light with strong contrast",
    lens: "35mm, dynamic angle",
    grading: "high contrast, desaturated with one bold accent color",
    materials: "iron, rubber, concrete, sweat",
    palette: ["#0B0B0B", "#E63946", "#F1F1F1"],
    titleFamily: "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "deformed muscles, extra limbs, unrealistic bodies",
  },
  {
    id: "moda",
    label: "Moda / Loja / Joalheria",
    match: /moda|roupa|loja|boutique|joia|joalheria|acess[oó]rio|cal[çc]ado|fashion/i,
    scenes: [
      "editorial fashion still life of folded garments and accessories",
      "model in minimal studio, elegant pose, fashion editorial",
      "close-up of jewelry on velvet with sparkling highlights",
      "boutique interior with curated clothing rack",
    ],
    lighting: "soft studio key light with gentle fill",
    lens: "85mm, editorial framing",
    grading: "refined muted tones, magazine quality",
    materials: "linen, silk, velvet, gold, paper",
    palette: ["#111111", "#E8DCCB", "#B08D57"],
    titleFamily: "Georgia, serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "distorted hands, extra fingers, cheap catalog look",
  },
  {
    id: "imobiliaria",
    label: "Imobiliária / Construção",
    match: /im[oó]v|imobili|apartamento|casa|constru|arquitet|reforma|engenharia/i,
    scenes: [
      "modern house exterior at golden hour with warm interior lights",
      "bright minimalist living room with large windows",
      "architectural detail of concrete and wood, clean geometry",
      "aerial view of a residential neighborhood",
    ],
    lighting: "golden hour natural light",
    lens: "24mm wide angle, straight verticals",
    grading: "warm natural tones, clear sky, realistic",
    materials: "concrete, glass, wood, stone",
    palette: ["#0F1B2D", "#C9A227", "#F5F5F0"],
    titleFamily: "Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "warped lines, impossible architecture, fisheye distortion",
  },
  {
    id: "automotivo",
    label: "Automotivo / Oficina / Estética automotiva",
    match: /auto|carro|oficina|mec[aâ]nic|lava|polimento|pneu|moto|ve[íi]culo/i,
    scenes: [
      "glossy car detail under studio lights with reflections",
      "mechanic hands working on an engine, focused light",
      "car in a dark studio with dramatic rim lighting",
      "close-up of a polished wheel and brake caliper",
    ],
    lighting: "dramatic studio strip lights with crisp reflections",
    lens: "50mm, low angle",
    grading: "cool steel tones with one warm accent",
    materials: "chrome, glossy paint, carbon fiber, rubber",
    palette: ["#0A0A0A", "#F2B705", "#D9D9D9"],
    titleFamily: "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "deformed cars, extra wheels, unreadable badges",
  },
  {
    id: "pet",
    label: "Pet shop / Veterinária",
    match: /pet|veterin|cachorro|gato|banho e tosa|tosa/i,
    scenes: [
      "happy dog after grooming in a bright studio",
      "cute cat resting on a soft blanket",
      "pet grooming tools arranged neatly",
      "veterinarian gently holding a puppy",
    ],
    lighting: "bright soft natural light",
    lens: "50mm, eye-level with the animal",
    grading: "cheerful warm tones, clean background",
    materials: "soft fabrics, wood, plants",
    palette: ["#FFF8EC", "#F28C28", "#2E4057"],
    titleFamily: "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "deformed animals, extra legs, scary expressions",
  },
  {
    id: "educacao",
    label: "Educação / Cursos",
    match: /curso|escola|educa|aula|professor|ingl[eê]s|idioma|treinamento|mentoria/i,
    scenes: [
      "students collaborating at a bright modern table with laptops",
      "open notebook, pen and coffee on a clean desk",
      "teacher explaining at a whiteboard, natural light",
      "graduation cap and books, optimistic mood",
    ],
    lighting: "bright natural daylight",
    lens: "35mm, documentary feel",
    grading: "fresh clean tones, optimistic",
    materials: "paper, wood, laptops, plants",
    palette: ["#0D1B2A", "#F4B400", "#FFFFFF"],
    titleFamily: "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "fake readable text on boards, distorted faces",
  },
  {
    id: "tecnologia",
    label: "Tecnologia / Agência / Digital",
    match: /tecnolog|software|app|agência|agencia|marketing|digital|ti\b|startup|design/i,
    scenes: [
      "abstract flowing light trails and data particles on dark background",
      "sleek workspace with monitors glowing in a dark room",
      "macro of a circuit board with golden traces",
      "minimal 3D geometric shapes with glossy materials",
    ],
    lighting: "neon accent lighting on dark environment",
    lens: "35mm, cinematic",
    grading: "deep navy and black with electric accent",
    materials: "glass, metal, light, particles",
    palette: ["#05070D", "#3DD6F5", "#FFD23F"],
    titleFamily: "Arial Black, Arial, sans-serif",
    bodyFamily: "Arial, sans-serif",
    avoid: "fake UI text, garbled screens, clutter",
  },
];

const GENERIC: NichePlaybook = {
  id: "generico",
  label: "Genérico",
  match: /.*/,
  scenes: [
    "premium product still life on a clean surface",
    "abstract textured background with soft light",
    "professional at work in a modern space",
    "detail shot of materials and craft",
  ],
  lighting: "soft directional studio light",
  lens: "50mm, shallow depth of field",
  grading: "balanced natural tones, premium contrast",
  materials: "natural textures",
  palette: ["#111111", "#FFD23F", "#FFFFFF"],
  titleFamily: "Arial Black, Arial, sans-serif",
  bodyFamily: "Arial, sans-serif",
  avoid: "clutter, distortion",
};

export function playbookFor(niche: string, extra = ""): NichePlaybook {
  const text = `${niche} ${extra}`;
  return NICHE_PLAYBOOKS.find((p) => p.match.test(text)) ?? GENERIC;
}

// ---- cores: hex → palavras (geradores entendem nomes, não códigos) ----
function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function colorName(hex: string): string {
  const c = hexToRgb(hex);
  if (!c) return hex.replace(/[^a-z ]/gi, "").trim() || "neutral";
  const { r, g, b } = c;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2 / 255;
  const s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
  if (l < 0.12) return "deep black";
  if (l > 0.92) return "white";
  if (s < 0.15) return l < 0.4 ? "charcoal gray" : l < 0.7 ? "gray" : "light gray";
  let h = 0;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  const tone = l < 0.3 ? "dark " : l > 0.75 ? "pale " : "";
  const name =
    h < 15
      ? "red"
      : h < 40
        ? "orange"
        : h < 50
          ? "gold"
          : h < 65
            ? "yellow"
            : h < 160
              ? "green"
              : h < 200
                ? "teal"
                : h < 250
                  ? "blue"
                  : h < 290
                    ? "purple"
                    : h < 340
                      ? "pink"
                      : "red";
  if (name === "orange" && l < 0.45) return "warm brown";
  return `${tone}${name}`.trim();
}

/** Onde o compositor vai colocar o texto → a imagem precisa deixar essa área limpa. */
export function negativeSpaceFor(spec: DesignSpec, page: number) {
  if (spec.kind === "catalog" || spec.kind === "menu") return "subject centered, filling the frame";
  if (spec.format === "story")
    return "subject in the lower half, clean empty dark area in the upper half";
  if (spec.format === "wide")
    return page % 2
      ? "subject on the right third, clean empty area on the left"
      : "subject on the left third, clean empty area on the right";
  return page % 2
    ? "subject on the right side, clean empty negative space on the left"
    : "subject in the lower right, clean empty negative space at the top";
}

export const NO_TEXT_RULE =
  "no text, no letters, no words, no numbers, no logo, no watermark, no signature, no UI";

/**
 * Prompt curto em inglês para o gerador gratuito (≈ 350–500 caracteres).
 * `subject` pode vir da IA (tradução da cena) — senão usa a cena do playbook.
 */
export function buildImagePrompt(
  spec: DesignSpec,
  page: number,
  opts: { subject?: string; palette?: string[] } = {},
) {
  const pb = playbookFor(spec.niche, spec.notes ?? "");
  const palette = (
    opts.palette?.length ? opts.palette : spec.palette.length ? spec.palette : pb.palette
  ).slice(0, 3);
  const colors = [...new Set(palette.map(colorName))].join(", ");
  const subject = (opts.subject?.trim() || pb.scenes[(page - 1) % pb.scenes.length])
    .replace(/\s+/g, " ")
    .slice(0, 180);
  const style =
    spec.kind === "logo" || spec.kind === "brand_identity"
      ? "minimal abstract vector-like background texture"
      : "professional commercial photography";
  return [
    subject,
    style,
    pb.lighting,
    pb.lens,
    `${pb.grading}, color palette of ${colors}`,
    pb.materials,
    negativeSpaceFor(spec, page),
    "high detail, sharp, realistic, award-winning advertising image",
    NO_TEXT_RULE,
  ].join(", ");
}

/** Itens obrigatórios do pedido (leitura do pedido) — usados na checagem final. */
export function briefChecklist(spec: DesignSpec): string[] {
  return [
    spec.brand ? `marca: ${spec.brand}` : "",
    ...spec.copy.map((c) => `texto: ${c}`),
    ...spec.items.map((i) => `item: ${i}`),
    ...spec.contacts.map((c) => `contato: ${c}`),
  ].filter(Boolean);
}

/** Confere se todo texto obrigatório está presente no SVG final do compositor. */
export function missingFromSvg(spec: DesignSpec, svg: string): string[] {
  const norm = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .toLowerCase();
  const hay = norm(svg.replace(/<[^>]+>/g, " "));
  const required = [spec.brand ?? "", ...spec.copy, ...spec.items, ...spec.contacts].filter(
    Boolean,
  );
  return required.filter((r) => {
    const tokens = norm(r)
      .split(/[^a-z0-9$,.]+/)
      .filter((t) => t.length > 2);
    return tokens.length > 0 && tokens.some((t) => !hay.includes(t));
  });
}
