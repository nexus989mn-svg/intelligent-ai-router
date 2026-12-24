// Motor de sites da Nexus (V39). O modelo de IA NÃO escreve código: ele só devolve o plano do site em JSON
// (seções do catálogo, textos, cores, fotos). A Nexus confere tudo (validateSpec), corrige o que der,
// manda refazer o que estiver errado e monta o site com os componentes testados do kit (templates/landing/src/kit).
import { dedupeSpecMedia, fixMissingMedia, forceBrandName, stripForeignNames, stripInventedFacts } from "./media.mjs";
import fs from "node:fs";
import path from "node:path";

export const FONTS = {
  display: ["Playfair Display", "Cormorant Garamond", "DM Serif Display", "Fraunces", "Bodoni Moda", "Libre Caslon Display", "Italiana", "Syne", "Space Grotesk", "Archivo Black", "Bebas Neue", "Anton", "Oswald", "Unbounded", "Clash Display", "Sora", "Outfit", "Montserrat"],
  body: ["Inter", "Manrope", "DM Sans", "Plus Jakarta Sans", "Work Sans", "Outfit", "Sora", "Nunito Sans", "Source Sans 3", "Karla", "Lato", "Montserrat"],
};
FONTS.display = FONTS.display.filter((f) => f !== "Clash Display"); // não existe no Google Fonts

const SECTION_DOC = {
  "hero-layers": "Abertura de tela cheia com foto de fundo em camadas: entra animada e faz parallax ao rolar (fica fixa um pouco). Props: eyebrow?, title (curto e forte), subtitle?, cta? (texto do botão de WhatsApp), secondary? {label, href:'#id'}, background {src, alt}, foreground? {src, alt} (PNG recortado que anda mais rápido).",
  "hero-split": "Abertura com texto de um lado e foto do outro (revelação em máscara + parallax). Props: eyebrow?, title, subtitle?, cta?, secondary?, media {src, alt}.",
  "scroll-story": "Cena assinatura: a foto fica fixa e troca a cada etapa enquanto o texto rola, com barra de progresso. Ótima para processo, história, como é feito. Props: eyebrow?, title, steps [3-6 {title, text, media {src, alt}}].",
  "horizontal-gallery": "Vitrine que anda para o lado enquanto a pessoa rola (no computador fica presa na tela; no celular vira carrossel). Props: eyebrow?, title, intro?, items [4-10 {title, text?, tag?, media {src, alt}}].",
  "feature-grid": "Grade de diferenciais com entrada em sequência. Props: eyebrow?, title, intro?, items [3-6 {title, text}].",
  "split-media": "Texto + foto revelada em máscara com parallax (sobre, quem faz, ambiente). Props: eyebrow?, title, text, bullets? [até 5], media {src, alt}, reverse? (foto à esquerda).",
  "text-reveal": "Frase grande que acende palavra por palavra ao rolar (manifesto). Props: text (12 a 40 palavras).",
  "process": "Passo a passo com linha que se desenha ao rolar. Props: eyebrow?, title, steps [3-6 {title, text}].",
  "marquee": "Faixa de palavras correndo (categorias, produtos). Props: items [4-10 palavras curtas].",
  "faq": "Perguntas frequentes (abre e fecha). Props: title, items [3-8 {q, a}].",
  "cta-band": "Faixa de chamada com botão de WhatsApp. Props: title, text?, cta.",
  "contact": "Formulário que monta a mensagem e abre o WhatsApp (sem servidor). Props: eyebrow?, title, text?, options? [assuntos].",
  "location": "Endereço e horário com botão para o mapa. Props: title, address, hours?, mapsUrl?.",
  "immersion": "IMERSÃO (V59): o RESULTADO do negócio se constrói na rolagem, etapa por etapa, com os materiais e produtos DO CLIENTE. Invente o RITUAL do nicho (não copie a cena de site nenhum). Cada etapa escolhe como constrói: 'linhas' (o resultado se desenha, traçado da foto), 'cor' (o resultado se pinta), 'camada' (uma foto do cliente entra por cima da anterior: camadas de bolo, ingredientes, peças, roupa) ou 'revelar' (foto nova varre a anterior: antes e depois de corte, reforma, pele, carro). 'tool' é uma FOTO do cliente do objeto que trabalha naquela etapa (bico de confeitar, máquina, pincel, ferramenta, o próprio produto); sem foto adequada, deixe sem tool. Props: eyebrow?, title, subtitle?, result {src, alt} (foto do resultado pronto), stages [3-6 {title, text, label (anotação curta escrita à mão), kind ('linhas'|'cor'|'camada'|'revelar'), media? {src, alt} (obrigatório em camada/revelar), tool? {src, alt}}], items? [até 6 {label, media {src, alt}}] (produtos usados, aparecem no fim).",
  "model3d": "MODELO 3D do produto (V59.5): o produto do cliente em 3D, gira com a rolagem e o visitante arrasta para girar. Use quando o produto é um OBJETO (caneta, tênis, perfume, bolo, móvel, peça). A Nexus gera o .glb com IA grátis a partir de model.gerar; se o dono mandou um .glb, use em model.src. Props: eyebrow?, title, text?, model {gerar (descrição EM INGLÊS do objeto sozinho, ex. 'a red felt-tip marker pen, chisel tip, matte body'), alt, src? (assets/x.glb)}, points? [0-4 {title, text?}].",
  "shop": "LOJA na página (V59): cards dos produtos com botão Adicionar, carrinho e envio do pedido pelo WhatsApp do cliente. Preço só se o cliente informou (senão fica 'Sob consulta'). Props: eyebrow?, title, intro?, items [2-12 {name, text?, price? (como o cliente passou, ex. 'R$ 24,90'), media {src, alt}}].",
};
export const SECTION_TYPES = Object.keys(SECTION_DOC);
const NAV_OK = new Set(SECTION_TYPES.filter((t) => t !== "marquee" && t !== "cta-band" && t !== "text-reveal"));

/** O manual que o modelo recebe: catálogo, formato e regras. */
export function specGuide(components = []) {
  return [
    "Você NÃO escreve código. Você monta o PLANO do site em JSON, escolhendo seções de um catálogo de componentes prontos e testados (a Nexus transforma o JSON no site).",
    "Responda SÓ com o JSON, sem texto antes ou depois, neste formato:",
    `{"brand":{"name":"","tagline":"","city":""},"seo":{"title":"","description":""},"theme":{"mode":"dark|light","bg":"#hex","surface":"#hex","text":"#hex","muted":"#hex","accent":"#hex","accentText":"#hex","fontDisplay":"","fontBody":"","radius":12,"grain":false},"contact":{"whatsapp":"","whatsappMessage":"","instagram":"","email":"","address":"","hours":""},"sections":[{"type":"...","id":"slug","nav":"Rótulo do menu",...}]}`,
    "",
    "CATÁLOGO DE SEÇÕES (use só estes tipos):",
    ...Object.entries(SECTION_DOC).map(([t, d]) => `- ${t}: ${d}`),
    ...(components.length
      ? [
          "",
          "COMPONENTES APRENDIDOS (peças testadas que a Nexus aprendeu estudando sites; use com {\"type\":\"custom\",\"id\":\"slug\",\"nav\":\"Rótulo\",\"component\":\"Nome\",\"props\":{...}}; props no formato do exemplo, com o conteúdo deste cliente):",
          ...components.map((c) => `- ${c.name}${c.scene ? " (cena assinatura)" : ""}: ${String(c.doc).slice(0, 400)} Exemplo de props: ${JSON.stringify(c.example ?? {}).slice(0, 600)}`),
        ]
      : []),
    "",
    "REGRAS:",
    "- A primeira seção é hero-layers ou hero-split. Use de 7 a 11 seções, alternando o ritmo (tela cheia, grade, faixa, frase, galeria).",
    "- Cinematográfico: inclua scroll-story OU horizontal-gallery (de preferência os dois) e pelo menos um entre text-reveal, process e split-media.",
    "- IMERSÃO (V59): todo negócio que vende produto ou faz algo com as mãos ganha uma seção immersion logo depois da abertura: invente o RITUAL do cliente com os materiais e produtos DELE (não copie a cena de site nenhum) e use como result a foto do resultado pronto. Se o cliente vende produtos, inclua uma seção shop com os produtos que aparecem na cena.",
    "- Termine com contact (e/ou cta-band) quando houver WhatsApp; location se houver endereço.",
    "- 'nav' (rótulo curto do menu, 1-2 palavras) nas seções principais (4 a 7). Não ponha nav em marquee, cta-band e text-reveal.",
    `- Fontes: fontDisplay entre ${FONTS.display.join(", ")}; fontBody entre ${FONTS.body.join(", ")}.`,
    "- Cores com bom contraste (texto legível sobre o fundo). accentText é a cor do texto em cima do botão.",
    "- Fotos: use SÓ os arquivos da lista de mídias disponíveis, no formato \"assets/nome.ext\". Sem foto para um lugar, deixe src vazio (vira um degradê). Nunca invente arquivo.",
    "- Contatos: use SÓ o que o cliente informou (WhatsApp com DDI, ex. 5511999999999; Instagram como @perfil). Não invente número, e-mail, endereço, prêmio, depoimento, preço nem estatística.",
    "- Textos em português do Brasil, específicos do negócio, curtos e fortes. Nada de texto genérico tipo 'Item 1' ou 'Descrição curta'.",
  ].join("\n");
}

// ---------- conferência ----------
const HEX = /^#[0-9a-f]{6}$/i;
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const slug = (v) => str(v, 40).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const GENERIC = /^(item|etapa|diferencial|título|titulo|descrição|descricao|lorem|texto)\s*\d*\.?$|descrição curta|explicação curta|lorem ipsum/i;

/**
 * Confere e corrige o plano do site. Retorna o plano limpo e a lista de erros (para o modelo refazer).
 * ctx: { media: string[] (ex.: "assets/hero.png"), facts: texto com o que o cliente informou (para não inventar contato) }
 */
export function validateSpec(raw, ctx = {}) {
  const errors = [];
  const media = new Set((ctx.media ?? []).map((m) => m.replace(/^\/+/, "")));
  const facts = String(ctx.facts ?? "");
  const digits = facts.replace(/\D/g, "");
  if (!raw || typeof raw !== "object") return { spec: null, errors: ["A resposta não é um JSON de objeto."] };

  const pic = (m, where) => {
    const src0 = str(m?.src, 200).replace(/^\/+/, "").replace(/^public\//, "");
    let src = src0 && !src0.startsWith("assets/") && media.has(`assets/${src0}`) ? `assets/${src0}` : src0;
    if (src && !media.has(src)) {
      errors.push(`${where}: a foto "${src0}" não existe. Use uma da lista de mídias ou deixe vazio.`);
      src = "";
    }
    return { src, alt: str(m?.alt, 140) };
  };

  // marca, seo
  const brand = { name: str(raw.brand?.name, 60), tagline: str(raw.brand?.tagline, 160), city: str(raw.brand?.city, 60) };
  // V45: a logo do cliente vai no cabeçalho (a Nexus coloca; o modelo não precisa lembrar)
  const logo = ctx.logo ? `assets/${String(ctx.logo).replace(/^\/+|^assets\//g, "")}` : "";
  if (logo && media.has(logo)) brand.logo = logo;
  if (!brand.name) errors.push("brand.name vazio.");
  const seo = { title: str(raw.seo?.title, 70) || brand.name, description: str(raw.seo?.description, 170) || brand.tagline };

  // tema: cores válidas e legíveis (a Nexus corrige o contraste sozinha)
  const t = raw.theme ?? {};
  const mode = t.mode === "light" ? "light" : "dark";
  const pick = (v, d) => (HEX.test(String(v ?? "")) ? String(v) : d);
  const theme = {
    mode,
    bg: pick(t.bg, mode === "dark" ? "#0e0c0b" : "#f7f3ee"),
    surface: pick(t.surface, mode === "dark" ? "#1a1614" : "#ffffff"),
    text: pick(t.text, mode === "dark" ? "#f5efe8" : "#1a1410"),
    muted: pick(t.muted, mode === "dark" ? "#b8aea4" : "#5f554c"),
    accent: pick(t.accent, "#d4a24c"),
    accentText: "#111111",
    fontDisplay: FONTS.display.includes(t.fontDisplay) ? t.fontDisplay : "Playfair Display",
    fontBody: FONTS.body.includes(t.fontBody) ? t.fontBody : "Inter",
    radius: Math.min(28, Math.max(0, Number(t.radius) || 14)),
    grain: Boolean(t.grain),
  };
  if (contrast(theme.text, theme.bg) < 7) theme.text = mode === "dark" ? "#f5efe8" : "#1a1410";
  if (contrast(theme.muted, theme.bg) < 4.5) theme.muted = mode === "dark" ? "#c2b8ae" : "#4f463e";
  if (contrast(theme.text, theme.surface) < 4.5) theme.surface = mode === "dark" ? "#1a1614" : "#ffffff";
  theme.accentText = contrast("#111111", theme.accent) >= contrast("#ffffff", theme.accent) ? "#111111" : "#ffffff";

  // contato: só o que o cliente informou (a Nexus apaga o que o modelo inventou)
  const c = raw.contact ?? {};
  let wa = String(c.whatsapp ?? "").replace(/\D/g, "");
  if (wa && !(digits.includes(wa) || digits.includes(wa.replace(/^55/, "")))) {
    errors.push("contact.whatsapp não foi informado pelo cliente: deixe vazio em vez de inventar.");
    wa = "";
  }
  if (wa && wa.length <= 11) wa = `55${wa}`;
  let ig = str(c.instagram, 60).replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "").replace(/^@?/, "@");
  if (ig === "@" || (ig && !facts.toLowerCase().includes(ig.slice(1).toLowerCase()))) ig = "";
  const email = str(c.email, 80);
  const contact = {
    whatsapp: wa,
    whatsappMessage: str(c.whatsappMessage, 160),
    instagram: ig,
    email: email && facts.includes(email) ? email : "",
    address: str(c.address, 160),
    hours: str(c.hours, 120),
  };

  // seções
  const list = Array.isArray(raw.sections) ? raw.sections : [];
  const seen = new Set();
  const sections = [];
  list.slice(0, 14).forEach((s0, i) => {
    const type = String(s0?.type ?? "");
    const where = `sections[${i}] (${type || "sem tipo"})`;
    const comps = ctx.components ?? [];
    if (type === "custom") {
      const comp = comps.find((c) => c.name === String(s0?.component ?? ""));
      if (!comp) return errors.push(`${where}: componente "${s0?.component}" não existe. Use só: ${comps.map((c) => c.name).join(", ") || "nenhum aprendido ainda"}.`);
      let id = slug(s0.id || s0.nav || comp.name) || `secao-${i + 1}`;
      while (seen.has(id)) id = `${id}-${i + 1}`;
      seen.add(id);
      // props: só dados (texto, número, listas, objetos), fotos conferidas como nas outras seções
      const clean = (v, w, depth = 0) => {
        if (depth > 4) return undefined;
        if (typeof v === "string") return v.replace(/\s+/g, " ").trim().slice(0, 600);
        if (typeof v === "number" || typeof v === "boolean") return v;
        if (Array.isArray(v)) return v.slice(0, 16).map((x, j) => clean(x, `${w}[${j}]`, depth + 1)).filter((x) => x !== undefined);
        if (v && typeof v === "object") {
          if ("src" in v && typeof v.src === "string") return pic(v, w);
          const o = {};
          for (const [k, x] of Object.entries(v).slice(0, 30)) if (/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(k)) { const c = clean(x, `${w}.${k}`, depth + 1); if (c !== undefined) o[k] = c; }
          return o;
        }
        return undefined;
      };
      const props = clean(s0.props ?? {}, `${where}.props`) ?? {};
      if (JSON.stringify(props).length > 8000) errors.push(`${where}: props grandes demais.`);
      const sec = { type, id, component: comp.name, props };
      if (str(s0.nav, 18)) sec.nav = str(s0.nav, 18);
      sections.push(sec);
      return;
    }
    if (!SECTION_DOC[type]) return errors.push(`${where}: tipo desconhecido. Use só: ${SECTION_TYPES.join(", ")}${comps.length ? ", custom" : ""}.`);
    let id = slug(s0.id || s0.nav || s0.title || type) || `secao-${i + 1}`;
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const s = { type, id };
    if (NAV_OK.has(type) && str(s0.nav, 18)) s.nav = str(s0.nav, 18);
    const need = (k, max) => {
      // V49: título faltando não derruba a seção inteira: usa o rótulo do menu ou o sobretítulo
      const v = str(s0[k], max) || (k === "title" ? str(s0.nav, max) || str(s0.eyebrow, max) || TITLE_FALLBACK[type] || "" : "");
      if (!v) errors.push(`${where}: falta "${k}".`);
      else if (GENERIC.test(v)) errors.push(`${where}: "${k}" está genérico ("${v}"). Escreva o texto real do negócio.`);
      return v;
    };
    const opt = (k, max) => str(s0[k], max) || undefined;
    const arr = (k, min, max, map) => {
      const a = Array.isArray(s0[k]) ? s0[k].slice(0, max).map((x, j) => map(x ?? {}, `${where}.${k}[${j}]`)).filter(Boolean) : [];
      if (a.length < min) errors.push(`${where}: "${k}" precisa de pelo menos ${min} itens.`);
      return a;
    };
    const item = (x, w, fields) => {
      const o = {};
      for (const [k, max, required] of fields) {
        const v = str(x[k], max);
        if (required && !v) errors.push(`${w}: falta "${k}".`);
        else if (v && GENERIC.test(v)) errors.push(`${w}: "${k}" está genérico ("${v}").`);
        if (v) o[k] = v;
      }
      return o;
    };
    switch (type) {
      case "hero-layers":
      case "hero-split":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), subtitle: opt("subtitle", 220), cta: opt("cta", 32) });
        if (s0.secondary?.label && /^#/.test(String(s0.secondary.href ?? ""))) s.secondary = { label: str(s0.secondary.label, 28), href: `#${slug(String(s0.secondary.href).slice(1))}` };
        if (type === "hero-layers") {
          s.background = pic(s0.background, `${where}.background`);
          if (s0.foreground?.src) s.foreground = pic(s0.foreground, `${where}.foreground`);
        } else s.media = pic(s0.media, `${where}.media`);
        break;
      case "scroll-story":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90) });
        s.steps = arr("steps", 3, 6, (x, w) => ({ ...item(x, w, [["title", 70, true], ["text", 360, true]]), media: pic(x.media, `${w}.media`) }));
        break;
      case "horizontal-gallery":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), intro: opt("intro", 240) });
        s.items = arr("items", 3, 10, (x, w) => ({ ...item(x, w, [["title", 60, true], ["text", 200, false], ["tag", 24, false]]), media: pic(x.media, `${w}.media`) }));
        break;
      case "feature-grid":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), intro: opt("intro", 240) });
        s.items = arr("items", 3, 6, (x, w) => item(x, w, [["title", 60, true], ["text", 260, true]]));
        break;
      case "split-media":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), text: need("text", 600), reverse: Boolean(s0.reverse) });
        s.bullets = (Array.isArray(s0.bullets) ? s0.bullets : []).map((b) => str(b, 90)).filter(Boolean).slice(0, 5);
        s.media = pic(s0.media, `${where}.media`);
        break;
      case "text-reveal":
        s.text = need("text", 320);
        if (s.text && s.text.split(" ").length < 8) errors.push(`${where}: a frase precisa de pelo menos 8 palavras.`);
        break;
      case "process":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90) });
        s.steps = arr("steps", 3, 6, (x, w) => item(x, w, [["title", 60, true], ["text", 260, true]]));
        break;
      case "marquee":
        s.items = (Array.isArray(s0.items) ? s0.items : []).map((x) => str(x, 30)).filter(Boolean).slice(0, 10);
        if (s.items.length < 3) errors.push(`${where}: "items" precisa de pelo menos 3 palavras.`);
        break;
      case "faq":
        s.title = need("title", 90);
        s.items = arr("items", 2, 8, (x, w) => item(x, w, [["q", 140, true], ["a", 500, true]]));
        break;
      case "cta-band":
        Object.assign(s, { title: need("title", 90), text: opt("text", 220), cta: str(s0.cta, 32) || "Chamar no WhatsApp" });
        break;
      case "contact":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), text: opt("text", 220) });
        s.options = (Array.isArray(s0.options) ? s0.options : []).map((o) => str(o, 50)).filter(Boolean).slice(0, 8);
        break;
      case "immersion":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), subtitle: opt("subtitle", 220) });
        s.result = pic(s0.result, `${where}.result`);
        if (!s.result.src) errors.push(`${where}: a imersão precisa de "result" com a foto do resultado pronto (da lista de mídias).`);
        s.stages = arr("stages", 3, 6, (x, w) => {
          const o = { ...item(x, w, [["title", 60, true], ["text", 220, true], ["label", 40, false]]) };
          const k = String(x.kind ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          if (["linhas", "cor", "camada", "revelar"].includes(k)) o.kind = k;
          if (x.media?.src) o.media = pic(x.media, `${w}.media`);
          if ((o.kind === "camada" || o.kind === "revelar") && !o.media?.src) { errors.push(`${w}: etapa "${o.kind}" precisa de "media" com uma foto do cliente.`); o.kind = "cor"; delete o.media; }
          if (x.tool && typeof x.tool === "object" && x.tool.src) { const t = pic(x.tool, `${w}.tool`); if (t.src) o.tool = t; }
          return o;
        });
        s.items = (Array.isArray(s0.items) ? s0.items : []).slice(0, 6).map((x, j) => ({ label: str(x?.label, 40), media: pic(x?.media, `${where}.items[${j}].media`) })).filter((x) => x.label);
        break;
      case "model3d": {
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), text: opt("text", 260) });
        const m0 = s0.model ?? {};
        const m = { alt: str(m0.alt, 120) || s.title || "Produto em 3D" };
        if (/^(assets|models)\/[\w\-./]+\.glb$/i.test(String(m0.src ?? ""))) m.src = String(m0.src);
        if (str(m0.gerar, 400)) m.gerar = str(m0.gerar, 400);
        if (/^(assets|models)\/[\w\-./]+\.(png|jpe?g|webp)$/i.test(String(m0.poster ?? ""))) m.poster = String(m0.poster);
        if (!m.src && !m.gerar) errors.push(`${where}: model3d precisa de model.gerar (descrição do objeto) ou model.src (.glb).`);
        s.model = m;
        s.points = (Array.isArray(s0.points) ? s0.points : []).slice(0, 4).map((p) => ({ title: str(p?.title, 60), ...(str(p?.text, 140) ? { text: str(p.text, 140) } : {}) })).filter((p) => p.title);
        break;
      }
      case "shop":
        Object.assign(s, { eyebrow: opt("eyebrow", 50), title: need("title", 90), intro: opt("intro", 240) });
        s.items = arr("items", 2, 12, (x, w) => {
          const o = { ...item(x, w, [["name", 60, true], ["text", 160, false], ["price", 24, false]]), media: pic(x.media, `${w}.media`) };
          // preço só como o cliente passou (com R$ e número); nada inventado em formato estranho
          if (o.price && !/\d/.test(o.price)) delete o.price;
          return o;
        });
        break;
      case "location":
        Object.assign(s, { title: need("title", 90), address: need("address", 160), hours: opt("hours", 120) });
        if (/^https:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/.test(String(s0.mapsUrl ?? ""))) s.mapsUrl = String(s0.mapsUrl);
        break;
    }
    for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k];
    sections.push(s);
  });

  // estrutura (a Nexus exige; se o modelo não fizer, ela completa no fim)
  const sceneComps = new Set((ctx.components ?? []).filter((c) => c.scene).map((c) => c.name));
  const hasScene = sections.some((s) => s.type === "custom" && sceneComps.has(s.component));
  // V55: a cena do roteiro pode SER a abertura (aí não tem hero do kit em cima dela)
  const openingOk = ctx.opening && sections[0]?.type === "custom" && sections[0].component === ctx.opening;
  if (ctx.opening && !openingOk) errors.push(`A primeira seção tem que ser a cena de abertura {"type":"custom","component":"${ctx.opening}"} (ela substitui o hero).`);
  if (!ctx.opening && (!sections.length || !/^hero-/.test(sections[0].type))) errors.push("A primeira seção tem que ser hero-layers ou hero-split.");
  if (!hasScene && !sections.some((s) => s.type === "scroll-story" || s.type === "horizontal-gallery" || s.type === "immersion")) errors.push("Falta a cena assinatura: inclua scroll-story ou horizontal-gallery.");
  // com cena sob medida o ritmo é do roteiro; sem cena, o kit pede variedade
  if (!hasScene && !sections.some((s) => ["text-reveal", "process", "split-media"].includes(s.type))) errors.push("Inclua pelo menos um entre text-reveal, process e split-media.");
  if (sections.length < (hasScene ? 4 : 6)) errors.push(`Só ${sections.length} seções: use ${hasScene ? "de 5 a 10" : "de 7 a 11"}.`);
  if (contact.whatsapp && !sections.some((s) => s.type === "contact" || s.type === "cta-band")) errors.push("Tem WhatsApp: termine com contact e/ou cta-band.");
  const navCount = sections.filter((s) => s.nav).length;
  if (navCount < 3) errors.push(`Só ${navCount} seções no menu: ponha "nav" em 4 a 7 seções principais.`);

  return { spec: { brand, seo, theme, contact, sections }, errors: [...new Set(errors)].slice(0, 25) };
}

/** Completa o que faltou depois das tentativas (a Nexus nunca entrega sem abertura, cena, menu e contato). */
export function completeSpec(spec) {
  const s = structuredClone(spec);
  const openingScene = s.sections[0]?.type === "custom";
  if (!s.sections.length || (!/^hero-/.test(s.sections[0].type) && !openingScene))
    s.sections.unshift({ type: "hero-layers", id: "inicio", nav: "Início", title: s.brand.name || "Bem-vindo", subtitle: s.brand.tagline, cta: s.contact.whatsapp ? "Falar no WhatsApp" : undefined, background: { src: "", alt: "" } });
  if (!s.sections.some((x) => x.type === "scroll-story" || x.type === "horizontal-gallery" || x.type === "immersion" || x.type === "custom")) {
    const feats = s.sections.find((x) => x.type === "feature-grid");
    if (feats?.items?.length >= 3)
      s.sections.splice(Math.min(2, s.sections.length), 0, { type: "scroll-story", id: "como-fazemos", nav: "Como fazemos", title: feats.title, steps: feats.items.slice(0, 5).map((it) => ({ title: it.title, text: it.text, media: { src: "", alt: it.title } })) });
  }
  if (s.contact.whatsapp && !s.sections.some((x) => x.type === "contact" || x.type === "cta-band"))
    s.sections.push({ type: "contact", id: "contato", nav: "Contato", title: "Fale com a gente", options: [] });
  let navs = s.sections.filter((x) => x.nav).length;
  for (const x of s.sections) {
    if (navs >= 4) break;
    if (!x.nav && NAV_OK.has(x.type) && x.title) {
      x.nav = x.title.split(" ").slice(0, 2).join(" ").slice(0, 18);
      navs++;
    }
  }
  for (const x of s.sections) for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
  return s;
}

/** Primeiro objeto JSON de uma resposta (tira cercas de código e texto em volta). */
export function parseJson(text) {
  const t = String(text ?? "").replace(/```(json)?/gi, "");
  const a = t.indexOf("{");
  if (a < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = a; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      try {
        return JSON.parse(t.slice(a, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

// V47: regras que valem para todo site.json gravado (nome lido da logo, logo do cliente, fotos sem repetir)
const SITE_RULES = { brandName: "", logo: "", facts: "", foreign: [] };
export function setSiteRules(r) {
  Object.assign(SITE_RULES, r);
}

/** Grava o plano no projeto: site.json, título/descrição e as fontes no index.html. */
export function writeSpec(dir, spec) {
  if (SITE_RULES.brandName) forceBrandName(spec, SITE_RULES.brandName);
  if (SITE_RULES.facts) stripInventedFacts(spec, SITE_RULES.facts);
  // V59: preço na loja só se o cliente escreveu aquele valor no pedido (a IA não inventa preço)
  if (SITE_RULES.facts !== undefined) for (const sec of spec?.sections ?? []) if (sec.type === "shop") for (const it of sec.items ?? []) {
    const n = String(it.price ?? "").replace(/[^\d,]/g, "");
    if (it.price && (!n || !String(SITE_RULES.facts).replace(/[^\d,]/g, " ").split(/\s+/).includes(n))) delete it.price;
  }
  if (SITE_RULES.foreign?.length) stripForeignNames(spec, SITE_RULES.foreign, SITE_RULES.brandName || spec?.brand?.name);
  const assetsDir = path.join(dir, "public", "assets");
  const media = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
  fixMissingMedia(spec, media);
  dedupeSpecMedia(spec, media, SITE_RULES.logo || spec?.brand?.logo || "");
  fs.writeFileSync(path.join(dir, "src", "content", "site.json"), `${JSON.stringify(spec, null, 2)}\n`);
  const idx = path.join(dir, "index.html");
  let html = fs.readFileSync(idx, "utf8");
  const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(spec.seo.title)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(spec.seo.description)}" />`);
  const fam = (f, w) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@${w}`;
  const fonts = [...new Set([spec.theme.fontDisplay, spec.theme.fontBody])];
  const href = `https://fonts.googleapis.com/css2?${fonts.map((f) => fam(f, f === spec.theme.fontBody ? "400;500;600;700" : "400;600;700")).join("&")}&display=swap`;
  const block = `<!-- nexus:fonts -->\n    <link rel="preconnect" href="https://fonts.googleapis.com" />\n    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n    <link rel="stylesheet" href="${href}" />\n    <!-- /nexus:fonts -->`;
  html = /<!-- nexus:fonts -->[\s\S]*?<!-- \/nexus:fonts -->/.test(html) ? html.replace(/<!-- nexus:fonts -->[\s\S]*?<!-- \/nexus:fonts -->/, block) : html.replace("</head>", `    ${block}\n  </head>`);
  fs.writeFileSync(idx, html);
}

/** O projeto usa o motor? (kit + site.json presentes) */
export const usesEngine = (dir) => fs.existsSync(path.join(dir, "src", "kit", "Sections.tsx")) && fs.existsSync(path.join(dir, "src", "content", "site.json"));

/**
 * Pede o plano ao modelo e confere, até 3 tentativas. deps: { askText(system, user) → string, event(kind, text, extra), log }
 * Retorna o plano conferido (completado pela Nexus se o modelo não acertou tudo).
 */
const TITLE_FALLBACK = { contact: "Fale com a gente", faq: "Perguntas frequentes", process: "Como funciona", location: "Onde estamos", "cta-band": "Vamos conversar?" };

/** Melhor tentativa: um site completo com poucos erros vale mais que um site pela metade "sem erro". */
export const specRank = (v) => (v?.spec ? v.errors.length + (v.spec.sections.length < 6 ? 20 : 0) - Math.min(v.spec.sections.length, 11) * 0.1 : Infinity);

export async function makeSpec({ brief, plan, direction, studies, library, media, facts, current, changes, issues, components = [], mustUse, logo, opening, writer, avoid = [], lessons = [] }, deps) {
  const system = [
    specGuide(components),
    writer ? `\nVOCÊ É O REDATOR da equipe (texto que vende, sem inventar nada). Suas skills:\n${String(writer).slice(0, 4200)}` : "",
    lessons.length ? `\nLIÇÕES (obrigatórias):\n${lessons.map((l) => `- ${l}`).join("\n")}` : "",
    avoid.length ? `\nO ROTEIRO pediu para NÃO usar estes tipos de seção neste site: ${avoid.join(", ")}.` : "",
    direction ? `\nDIREÇÃO DE ARTE (siga):\n${String(direction).slice(0, 3500)}` : "",
    library ? `\nO QUE A BIBLIOTECA DA NEXUS SABE SOBRE ISSO (use como conhecimento):\n${String(library).slice(0, 4000)}` : "",
    studies ? `\nREFERÊNCIAS ESTUDADAS (o nível de qualidade e de cena que o dono quer; traduza para as seções do catálogo):\n${String(studies).slice(0, 4000)}` : "",
  ].join("\n");
  const base = [
    `Pedido do cliente:\n${brief}`,
    plan ? `Plano aprovado:\n${plan}` : "",
    `Mídias disponíveis (use só estas): ${media.length ? media.join(", ") : "nenhuma (deixe src vazio)"}`,
    logo ? `A logo do cliente é assets/${logo} (já vai no cabeçalho; não use a logo como foto de seção).` : "",
    SITE_RULES.brandName ? `O NOME DA MARCA é "${SITE_RULES.brandName}" (lido da logo do cliente). Use exatamente esse nome; nunca invente outro.` : "",
    current ? `Plano atual do site (JSON):\n${JSON.stringify(current)}` : "",
    changes ? `O cliente pediu estas mudanças (aplique TODAS, mantendo o que ele não pediu para mudar):\n${changes}` : "",
    issues?.length ? `A conferência no navegador achou estes problemas (corrija pelo plano: troque seção, encurte texto, ajuste cores):\n- ${issues.join("\n- ")}` : "",
    opening ? `A ABERTURA do site é a cena ${opening}: ela é a PRIMEIRA seção ({"type":"custom","component":"${opening}"}, com nome da marca, frase principal e botão do WhatsApp nas props) e NÃO tem hero-layers/hero-split.` : "",
    ...[mustUse].flat().filter(Boolean).map((m) => `OBRIGATÓRIO: inclua uma seção {"type":"custom","component":"${m}"} (cena criada para este cliente; ponha onde ela faz sentido na história do site), com props completas no formato do exemplo e o conteúdo deste cliente.`),
    "Devolva o JSON completo do site.",
  ].filter(Boolean).join("\n\n");
  let best = null;
  let user = base;
  for (let round = 1; round <= 3; round++) {
    const text = await deps.askText(system, user);
    const raw = parseJson(text);
    const v = raw ? validateSpec(raw, { media, facts, components, logo, opening }) : { spec: null, errors: ["Não veio um JSON válido."] };
    for (const m of [mustUse].flat().filter(Boolean)) if (v.spec && !v.spec.sections.some((x) => x.type === "custom" && x.component === m)) v.errors.push(`Faltou a seção custom com o componente ${m}.`);
    deps.log?.(`plano do site (tentativa ${round}): ${v.errors.length} problema(s)`);
    if (v.spec && (!best || specRank(v) < specRank(best))) best = v;
    if (v.spec && !v.errors.length) break;
    deps.event?.("fix", `A Nexus recusou o plano do modelo (${v.errors.length} problema(s)) e pediu para refazer`, { code: v.errors.join("\n").slice(0, 1500), path: "plano" });
    user = `${base}\n\nSua resposta anterior foi recusada pela conferência da Nexus. Corrija TODOS estes pontos e devolva o JSON completo:\n- ${v.errors.join("\n- ")}`;
  }
  if (!best?.spec) throw new Error("O modelo não conseguiu montar um plano de site válido.");
  return { spec: completeSpec(best.spec), errors: best.errors };
}

/** Componentes aprendidos entram no kit do projeto: um arquivo por componente + o registro. */
export function writeComponents(dir, components = []) {
  const base = path.join(dir, "src", "kit", "custom");
  if (!fs.existsSync(path.join(dir, "src", "kit"))) return 0;
  fs.mkdirSync(base, { recursive: true });
  const ok = components.filter((c) => /^[A-Z][A-Za-z0-9]{2,40}$/.test(c.name) && typeof c.code === "string" && c.code.length < 60000);
  for (const c of ok) fs.writeFileSync(path.join(base, `${c.name}.tsx`), c.code);
  const lines = [
    "// Componentes que a Nexus aprendeu estudando sites (gerado pela Nexus; não edite à mão).",
    "// Cada um foi compilado e conferido no navegador antes de entrar no kit.",
    'import type { ComponentType } from "react";',
    ...ok.map((c) => `import ${c.name} from "./${c.name}";`),
    "",
    `export const custom: Record<string, ComponentType<any>> = { ${ok.map((c) => c.name).join(", ")} };`,
    "",
  ];
  fs.writeFileSync(path.join(base, "index.ts"), lines.join("\n"));
  return ok.length;
}

/** O que a IA forte recebe para escrever um componente novo do kit (uma vez; depois qualquer modelo só usa). */
export function learnGuide({ name, study, techniques, sourceUrl }) {
  return [
    `Você é um engenheiro front-end sênior de um estúdio premiado. Escreva UM componente React + TypeScript reutilizável para o kit de sites da Nexus, chamado ${name}.`,
    `Ele deve recriar a TÉCNICA e a SENSAÇÃO da referência estudada${sourceUrl ? ` (${sourceUrl})` : ""}, com código PRÓPRIO (não copie o código da referência; reescreva do seu jeito).`,
    "",
    "O que a Nexus aprendeu da referência:",
    String(study ?? "").slice(0, 4000),
    techniques ? `\nTrechos e técnicas (só para entender a técnica):\n${String(techniques).slice(0, 6000)}` : "",
    "",
    "Regras do kit (obrigatórias):",
    `- Arquivo src/kit/custom/${name}.tsx com \`export default function ${name}(props: Props)\`; TODO texto, foto e item vem das props (nada fixo do negócio da referência).`,
    '- Animação com o kit: import { useScene, gsap, ScrollTrigger } from "../motion"; dentro de useScene(ref, (root, mm) => { mm.add("(min-width: 768px)", () => {...}); mm.add("(max-width: 767px)", () => {...}); }). Sem useScene, sem animação.',
    '- Fotos com import { Media } from "../Media" e props do tipo { src: string; alt: string } (src pode vir vazio: o Media mostra um degradê).',
    "- Sem animação (prefers-reduced-motion) e no celular (390px) o conteúdo aparece inteiro, legível, sem estourar para o lado.",
    "- Use as variáveis do tema: var(--bg), var(--surface), var(--text), var(--muted), var(--accent), var(--accent-text), var(--radius), var(--font-display), var(--font-body). Estilos num <style> dentro do componente com classes prefixadas pelo nome do componente, ou style={{}}.",
    "- Leve: só transform e opacity animam; nada de loop de requestAnimationFrame sem parar; nada de biblioteca nova.",
    "",
    "Devolva DOIS blocos:",
    `1) === FILE: src/kit/custom/${name}.tsx === … === END ===`,
    `2) === FILE: src/kit/custom/${name}.json === {"doc":"para que serve e quando usar, em 1-2 frases","scene":true|false,"example":{...props de exemplo completas...}} === END ===`,
  ].join("\n");
}

// =====================================================================================================
// V45 — CENAS SOB MEDIDA. A Nexus não usa animação pronta: para cada projeto ela entende o que o cliente
// quer ver, a IA mais forte ESCREVE o código de cada cena (qualquer animação: objeto que abre, carrossel 3D,
// transformação, partículas, texto que se monta…) e a cena só entra no site depois de passar no navegador.
// =====================================================================================================

// =====================================================================================================
// V55 — EQUIPE POR TRÁS DA NEXUS. Roteirista (com grill-me) escreve a história da página, o revisor confere
// contra o conceito aprovado e as lições, o programador monta cada cena com as TÉCNICAS TESTADAS (fx) ou
// escreve uma nova, e o conferente testa no navegador. Cena que passa em tudo entra na biblioteca.
// =====================================================================================================

/** Técnicas testadas no navegador (src/kit/fx). O layout e a história são da cena; a peça só garante que funciona. */
export const FX_CATALOG = [
  ["Particles", "partículas em canvas: smoke | steam | flour | dust | embers | sparkle | snow | petals. Props: kind, color?, density?, intensity? (0–1, dá para ligar na rolagem). Fica absoluta, ocupando o pai."],
  ["CameraMove", "câmera andando na foto (zoom/pan contínuo ligado à rolagem; nunca 'foto dançando'). Props: media, from {scale,x,y,rotate}, to {...}, height?, pin?, eager?, children (texto por cima)."],
  ["DepthLayers", "profundidade: camadas em velocidades diferentes. Props: layers [{media? | node?, depth -1..1, style?}], height?, children."],
  ["MaskReveal", "revelação por recorte que abre ao rolar. Props: media? ou children, shape circle | inset | wipe-up | wipe-left | diagonal, pin?, height?."],
  ["Crossfade", "fotos que se substituem com a tela presa, legenda acompanha (antes/depois, etapas, linha do tempo). Props: items [{media, title?, text?}]."],
  ["StackAssemble", "montagem em camadas: cada parte entra de um lado e encaixa em ordem (ingredientes, camadas de bolo, peças). Props: base?, layers [{media? | node?, label?, from top|bottom|left|right}], title?."],
  ["FrameSequence", "vídeo controlado pela rolagem desenhado em canvas (precisa de 12+ quadros do mesmo enquadramento). Props: frames string[], alt, length?."],
  ["SplitText", "texto em coreografia (palavra ou letra entra uma a uma; ou acende com a rolagem). Props: text, as h1|h2|h3|p|span, by word|char, mode enter|scroll."],
  ["Counter", "número que conta até o valor ao aparecer. Props: to, from?, prefix?, suffix?."],
  ["Ring3D", "carrossel 3D em anel com arrastar (inércia), setas, teclado e pontos; não prende a tela. Props: items [{media, title?, text?}], label?."],
];
export function fxCatalogText() {
  return [
    'Técnicas TESTADAS (import { Nome } from "../fx"): já funcionam no celular, sem travar e sem esconder texto. Combine à vontade dentro da SUA cena (ex.: CameraMove com Particles por cima e SplitText no título). Se nenhuma serve, escreva a técnica do zero.',
    ...FX_CATALOG.map(([n, d]) => `- ${n}: ${d}`),
  ].join("\n");
}

/** Lições que o Wesley ensinou (valem sempre; as novas chegam pelas reclamações dos ajustes). */
export const CLIENT_LESSONS = [
  "O conceito aprovado no plano (ex.: 'A Fumaça': tela escura, fumaça subindo, a pizza aparece ao rolar) TEM que virar a cena principal. Trocar por foto parada é reprovação.",
  "Animação só onde conta a história. Não pôr efeito em toda foto nem em toda seção.",
  "Foto nunca 'dança': um movimento contínuo e lento por foto, ou nenhum.",
  "A foto de cada seção tem que mostrar o que o texto diz (etapa 'mistura' não mostra fogo).",
  "Usar as fotos, a logo e o nome que o cliente mandou. Nunca inventar nome, logo, horário, endereço ou preço.",
  "Texto nunca passa por cima de outro texto nem sai da seção ao rolar.",
  "Das referências estudadas, aprenda a montagem e o código (pode reaproveitar) e crie ideias novas a partir delas; nunca leve nome, textos, fotos ou contatos de outro site. Não repetir a cara de sites que a própria Nexus já entregou.",
  "Nada de seção dividida (foto de um lado, texto do outro) em sequência só para preencher. A página tem ritmo de filme.",
];

/** Roteirista (skill grill-me): interroga o pedido e escreve a história da página, cena por cena. */
export function sceneDirectorGuide({ skills = "", lessons = [], techniques = "", learned = [] } = {}) {
  return [
    "Você é o ROTEIRISTA de um estúdio de sites cinematográficos. Antes de escrever, interrogue o pedido como na skill grill-me (o que o visitante precisa sentir e entender, o que o cliente aprovou, o que as fotos realmente mostram) e responda você mesmo cada pergunta com o que está no pedido e no plano.",
    "Depois escreva as CENAS ANIMADAS sob medida que contam a história deste negócio (não existe catálogo de layout: a cena é inventada para este cliente).",
    "Regras:",
    "- TODA animação que o cliente pediu com palavras ou aprovou no conceito do plano (ex.: 'A Fumaça', 'caixa que abre', 'carrossel 3D', 'camada por camada') vira cena, com fidelidade. Nunca troque por algo mais simples. Nunca troque por foto parada.",
    "- Se o cliente não pediu nenhuma, proponha a cena assinatura ligada ao produto (estado inicial → o que muda → estado final).",
    "- Animação onde conta a história; o resto da página fica calmo e legível. Site cinematográfico costuma ter a abertura como cena + 1 a 3 momentos fortes; menos é melhor que exagero.",
    "- Cada cena diz quais TÉCNICAS TESTADAS vai combinar (campo fx) ou 'nova' se precisar programar outra coisa, e quais fotos usa (só fotos cujo conteúdo combina com o momento).",
    "- Diga a interação (rolagem com/sem prender, ao aparecer, arrastar) e como fica no celular e sem animação.",
    learned.length ? `- Cenas que a Nexus já aprendeu e passaram em todos os testes (pode REUSAR pelo nome no campo reuse se a técnica servir para ESTA história; o conteúdo vem do cliente novo): ${learned.map((c) => `${c.name} (${String(c.doc).slice(0, 140)})`).join("; ")}` : "",
    "",
    fxCatalogText(),
    techniques ? `\nTécnicas que a Nexus estudou em referências e sites aprovados (aprenda a montagem e parta dela para ideias novas e melhores; nunca leve as informações da referência: nome, textos, fotos, contatos):\n${techniques}` : "",
    lessons.length ? `\nLições (obrigatórias):\n${lessons.map((l) => `- ${l}`).join("\n")}` : "",
    skills ? `\nSuas skills:\n${skills}` : "",
    "",
    'Responda SÓ com JSON: {"questions":["pergunta curta → resposta"],"scenes":[{"name":"NomeEmPascalCase","request":"o que o cliente pediu/aprovou, nas palavras dele (ou vazio)","description":"roteiro: estado inicial → o que acontece em ordem → estado final","fx":["Particles","CameraMove"] ou ["nova"],"technique":"como montar (camadas, o que anima, quanta rolagem)","interaction":"scroll-scrub|scroll-pin|on-enter|drag|auto","media":["assets/arquivo.ext"],"after":"abertura (a cena É a abertura do site, com nome, frase e botão do WhatsApp) ou id/tipo da seção depois da qual entra","mobile":"como fica no celular","reuse":"NomeDeCenaAprendida ou vazio"}],"avoid":["tipos de seção do kit que NÃO combinam com esta história"]}',
  ].filter((l) => l !== "").join("\n");
}

/** Revisor do roteiro (modelo barato, texto curto): confere antes de gastar com código. */
export function reviewerGuide({ skills = "", lessons = [] } = {}) {
  return [
    "Você é o REVISOR do roteiro de um site cinematográfico. Confira o roteiro contra o pedido, o conceito aprovado no plano, o que as fotos mostram e as lições. Seja exigente e curto.",
    "Reprove se: o conceito aprovado não virou cena; alguma cena usa foto que não combina com o momento; tem animação demais (efeito em tudo) ou de menos (site 'cinematográfico' sem nenhuma cena); a cena inventa dado do negócio; não diz como fica no celular; repete composição de outro site.",
    lessons.length ? `Lições:\n${lessons.map((l) => `- ${l}`).join("\n")}` : "",
    skills ? `Skills:\n${skills}` : "",
    'Responda SÓ com JSON: {"ok":true|false,"problems":["problema concreto → o que mudar"]}',
  ].filter(Boolean).join("\n");
}
export function parseReview(raw) {
  const problems = (Array.isArray(raw?.problems) ? raw.problems : []).map((x) => String(x ?? "").trim().slice(0, 300)).filter((x) => x.length > 6).slice(0, 8);
  return { ok: raw?.ok !== false && !problems.length, problems };
}

const PASCAL = /^[A-Z][A-Za-z0-9]{2,40}$/;
/** Limpa o roteiro das cenas (nomes válidos e únicos, fotos que existem). */
export function parseScenes(raw, media = [], taken = []) {
  const have = new Set(media);
  const used = new Set(taken);
  const out = [];
  const list = Array.isArray(raw?.scenes) ? raw.scenes : [];
  // V55: quem decide quantas é o roteiro (revisado); limite só de segurança
  for (const sc of list.slice(0, 5)) {
    let name = String(sc?.name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
    if (!/^[A-Z]/.test(name)) name = `Cena${name}`;
    name = name.slice(0, 36);
    if (!PASCAL.test(name)) continue;
    let n = name;
    for (let i = 2; used.has(n); i++) n = `${name}${i}`;
    used.add(n);
    const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    const description = text(sc.description, 1400);
    if (description.length < 30) continue;
    out.push({
      name: n,
      request: text(sc.request, 500),
      description,
      technique: text(sc.technique, 1200),
      interaction: text(sc.interaction, 40) || "scroll-scrub",
      media: (Array.isArray(sc.media) ? sc.media : []).map((m) => String(m).replace(/^\/+/, "")).filter((m) => have.has(m)).slice(0, 12),
      after: text(sc.after, 40),
      mobile: text(sc.mobile, 400),
      fx: (Array.isArray(sc.fx) ? sc.fx : []).map((x) => text(x, 30)).filter(Boolean).slice(0, 6),
      reuse: /^[A-Z][A-Za-z0-9]{2,40}$/.test(String(sc.reuse ?? "")) ? String(sc.reuse) : "",
    });
  }
  return out;
}

/**
 * A "skill" de direção e programação de cenas que a IA forte segue para escrever QUALQUER animação.
 * Não é um modelo pronto: são as regras de ofício (como um estúdio faz) + o contrato do kit.
 */
const EXAMPLE_SCENE = (() => {
  try {
    return fs.readFileSync(new URL("./templates/landing/src/kit/fx/exemplo-cena.txt", import.meta.url), "utf8");
  } catch {
    return "";
  }
})();

export function sceneGuide({ scene, brief, theme, media = [], skills = "" }) {
  return [
    `Você é um engenheiro criativo sênior (nível Awwwards). Programe do zero a cena "${scene.name}" para o site deste cliente.`,
    "",
    "PEDIDO DO CLIENTE (fidelidade total ao que ele descreveu; não simplifique):",
    scene.request || "(cena proposta pela direção)",
    "",
    "ROTEIRO DA CENA:",
    scene.description,
    scene.technique ? `\nCOMO CONSTRUIR (sugestão da direção; melhore se souber um jeito melhor):\n${scene.technique}` : "",
    `Interação: ${scene.interaction}. Celular: ${scene.mobile || "versão adaptada, mesma ideia"}.`,
    `Fotos que esta cena pode usar (caminho relativo, passe via props): ${scene.media.length ? scene.media.join(", ") : media.length ? `nenhuma escolhida; disponíveis: ${media.join(", ")}` : "nenhuma (desenhe em código)"}.`,
    theme ? `Tema do site: ${JSON.stringify(theme)}` : "",
    "",
    scene.fx?.length ? `Técnicas escolhidas pelo roteiro: ${scene.fx.join(", ")}.` : "",
    fxCatalogText(),
    EXAMPLE_SCENE ? `\nEXEMPLO de cena que compila e passou no navegador (só para ver COMO se combinam as técnicas, os imports e o link do WhatsApp; a SUA cena conta a história deste cliente, com outra composição):\n\`\`\`tsx\n${EXAMPLE_SCENE}\n\`\`\`` : "",
    "",
    "CONTRATO DO KIT (obrigatório):",
    `- Arquivo src/kit/custom/${scene.name}.tsx com \`export default function ${scene.name}(props: Props)\`. Todo texto e foto vem das props (para a Nexus preencher com o conteúdo do cliente).`,
    '- Animação: import { useScene, gsap, ScrollTrigger } from "../motion"; crie tudo dentro de useScene(ref, (root, mm) => { mm.add("(min-width: 768px)", () => {...}); mm.add("(max-width: 767px)", () => {...}); }, [deps]). O useScene limpa tudo sozinho, recalcula quando fotos/fontes carregam e não roda com prefers-reduced-motion.',
    '- Fotos: import { Media, mediaUrl } from "../Media". <Media media={{src, alt}} /> para <img>; mediaUrl(src) quando precisar da URL (background-image, canvas). src pode vir vazio: a cena continua bonita (forma/cor no lugar).',
    "- Estilo: um <style>{`...`}</style> dentro do componente, com classes prefixadas pelo nome do componente (ex.: .gift-box__lid), usando as variáveis do tema var(--bg) var(--surface) var(--text) var(--muted) var(--accent) var(--accent-text) var(--radius) var(--font-display) var(--font-body). Nada de biblioteca nova (gsap já existe; nada de three.js).",
    '- WhatsApp: import { whatsappLink } from "../../lib/site"; <a href={whatsappLink("mensagem curta")}>…</a> (nunca monte o link na mão).',
    scene.after === "abertura" ? "- ESTA CENA É A ABERTURA DO SITE (não tem hero do kit): mostra o nome da marca como <h1>, a frase principal e o botão do WhatsApp logo na primeira tela, legíveis desde o primeiro quadro (a animação acontece em volta/por trás, nunca escondendo o título). Props: brand, title, subtitle, cta e as fotos." : "",
    "- Acessível: textos reais no HTML, alt nas fotos, elementos decorativos com aria-hidden, controles (setas/arrastar) com botões focáveis e aria-label.",
    "",
    "OFÍCIO (é isto que separa cena de estúdio de animação amadora):",
    "- Conte uma história em atos: estado inicial claro → ação principal em etapas → revelação/estado final que fica na tela. Use uma timeline do gsap com rótulos e easing de verdade (power3/expo/back para molas, sine para respiração).",
    "- Objeto que abre/monta (caixa, embalagem, porta, envelope, garrafa…): construa as PARTES separadas (CSS 3D com transform-style: preserve-3d + perspective, ou SVG com paths para laço/fita/tampa) e anime cada parte com física crível (laço afrouxa antes de soltar, tampa levanta, gira e sai, conteúdo sobe com leve atraso, sombra acompanha). Se só houver uma foto do objeto inteiro, desenhe o objeto em código com as cores da marca e use a foto do produto como o conteúdo revelado.",
    "- Carrossel 3D: posicione os cards num anel/leque/coverflow com rotateY/translateZ; gire com arrastar (pointer events, com inércia e encaixe no card mais próximo), setas e teclado; autoplay só quando visível e pausado no hover/toque. Uma única transformação por quadro no container, nunca recalcular layout. Não prenda a tela (pin) em carrossel de arrastar.",
    "- Rolagem: scrub entre 0.3 e 1; quando prender a tela (pin), duração proporcional ao que acontece (60%–150% da altura da tela), anticipatePin: 1, invalidateOnRefresh: true, fastScrollEnd: true; nunca pin dentro de pin; NUNCA use scroll-behavior: smooth nem scrollTo em loop. A cena tem que avançar aos poucos conforme a rolagem — nada de pular para o fim.",
    "- Desempenho: anime só transform, opacity, clip-path e filter leve; will-change só durante a animação; nada de animar width/height/top/left/box-shadow grande; nada de requestAnimationFrame rodando quando nada se mexe; partículas em <canvas> com limite (≤ 120) e pausadas fora da tela (IntersectionObserver).",
    "- Celular (390px): mesma ideia, menos camadas, sem prender a tela por muito tempo, nada estoura para o lado (overflow só intencional e dentro da cena).",
    "- Sem animação (prefers-reduced-motion) ou antes do JS: o estado FINAL aparece inteiro e legível (a cena nunca esconde conteúdo esperando animar).",
    "- Visual: profundidade (luz, sombra suave, camadas em velocidades diferentes), tipografia display grande, a cor de destaque do tema nos detalhes. Nada genérico.",
    "",
    skills ? `SUAS SKILLS (programador de cena):\n${skills}\n` : "",
    `Pedido geral do site (contexto): ${String(brief ?? "").slice(0, 1500)}`,
    "",
    "Devolva DOIS blocos:",
    `1) === FILE: src/kit/custom/${scene.name}.tsx === … === END ===`,
    `2) === FILE: src/kit/custom/${scene.name}.json === {"doc":"o que a cena faz, em 1-2 frases","scene":true,"example":{...props completas com o conteúdo REAL deste cliente e as fotos (\"assets/...\") que ela usa...}} === END ===`,
  ].filter((l) => l !== "").join("\n");
}

/** Cenas de projetos anteriores (ajuste): as que já estão no projeto continuam valendo. */
export function readSceneFiles(dir) {
  const base = path.join(dir, "src", "kit", "custom");
  if (!fs.existsSync(base)) return [];
  const out = [];
  for (const f of fs.readdirSync(base)) {
    const m = /^([A-Z][A-Za-z0-9]{2,40})\.json$/.exec(f);
    if (!m || !fs.existsSync(path.join(base, `${m[1]}.tsx`))) continue;
    try {
      const info = JSON.parse(fs.readFileSync(path.join(base, f), "utf8"));
      if (!info?.scene) continue;
      const code = fs.readFileSync(path.join(base, `${m[1]}.tsx`), "utf8");
      // V57.5: cena antiga sem assinatura de quem escreveu (e que não é montada com peças testadas) = não confiável
      const trusted = Boolean(info.by) || /ComposedScene/.test(code);
      out.push({ target: "landing", name: m[1], code, doc: String(info.doc ?? "").slice(0, 600), scene: true, example: info.example ?? {}, project: true, ...(trusted ? {} : { untrusted: true }) });
    } catch {
      /* json quebrado: ignora */
    }
  }
  return out;
}

/** Garante que toda cena criada está no plano do site (se o modelo esqueceu, entra depois da seção indicada). */
export function ensureScenes(spec, scenes = []) {
  const s = structuredClone(spec);
  for (const sc of scenes) {
    if (s.sections.some((x) => x.type === "custom" && x.component === sc.name)) continue;
    const id = sc.name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
    const sec = { type: "custom", id, component: sc.name, props: sc.example ?? {} };
    if (sc.after === "abertura") {
      // V55: a cena É a abertura (sem hero do kit por cima)
      s.sections = [{ ...sec, nav: "Início" }, ...s.sections.filter((x) => !/^hero-/.test(x.type))];
      continue;
    }
    const at = s.sections.findIndex((x) => x.id === sc.after || x.type === sc.after || (sc.after === "hero" && /^hero-/.test(x.type)));
    s.sections.splice(at >= 0 ? at + 1 : Math.min(1, s.sections.length), 0, sec);
  }
  return s;
}
