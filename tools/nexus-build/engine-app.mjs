// Motor de sistemas da Nexus (V39 parte 2). O modelo só DESCREVE os dados (entidades, campos, quem pode ver o quê);
// a Nexus confere, gera o banco (SQL com RLS por dono/equipe/admin) e as telas vêm prontas do modelo base
// (templates/sistema/src/app + pages): painel, listas com busca/filtro/ordem/páginas, formulários com validação.
import fs from "node:fs";
import path from "node:path";
import { parseJson } from "./engine.mjs";

export const FIELD_TYPES = ["text", "longtext", "number", "money", "date", "datetime", "boolean", "select", "email", "phone", "ref"];
export const ACCESS = ["own", "team", "admin_write"];
const RESERVED = new Set(["user", "users", "order", "group", "select", "table", "where", "from", "to", "limit", "offset", "default", "check", "column", "primary", "references", "profiles", "id", "owner_id", "created_at", "updated_at", "auth", "public", "storage", "end", "desc", "asc", "all", "and", "or", "not", "null", "true", "false", "role", "grant", "case", "when", "then", "else", "union", "join", "on", "in", "is", "like", "between", "distinct", "having", "returning", "values", "into", "insert", "update", "delete", "create", "drop", "alter", "index", "view", "trigger", "function", "login", "novo"]);
const IDENT = /^[a-z][a-z0-9_]{1,39}$/;
export const ICONS = ["home", "users", "user", "box", "cart", "calendar", "clipboard", "wrench", "truck", "cash", "chart", "tag", "star", "file", "building", "scissors", "heart", "cake", "car", "phone", "mail", "settings", "book", "briefcase", "store", "utensils", "dumbbell", "stethoscope", "paw", "graduation", "shield", "map", "layers", "clock", "receipt", "ticket"];
export const APP_FONTS = ["Inter", "Manrope", "Plus Jakarta Sans", "DM Sans", "Space Grotesk", "Outfit", "Sora", "IBM Plex Sans", "Nunito", "Poppins"];
const VIEWS = ["table", "cards", "board", "calendar"];
const WIDGETS = ["kpi", "line", "bars", "donut", "ranking", "agenda", "recent"];
const STYLES = ["solid", "glass", "minimal", "vivid"];
const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const ident = (v) =>
  str(v, 40).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "c_$1");
const GENERIC = /^(campo|entidade|tabela|item|registro)\s*\d+$/i;

export function appGuide() {
  return [
    "Você NÃO escreve código nem SQL. Você DESCREVE o sistema em JSON (dados, visual, painel e telas); a Nexus gera o banco com segurança e monta tudo com componentes testados.",
    "Faça EXATAMENTE do jeito que o cliente pediu: estilo, cores, o que aparece no painel, como cada tela é vista. O que ele não disse, decida como um designer de produto premium decidiria para esse negócio.",
    "CONSTRUA O QUE FOI PEDIDO, não um molde fixo. Se o núcleo do app é uma AÇÃO ou um fluxo (bater ponto, check-in, PDV/caixa, agendamento, quiz, kiosk, catraca), a tela PRINCIPAL é essa ação — descreva-a em pages[] (ex.: tela de bater ponto = botão grande que registra o horário do funcionário logado e mostra os registros do dia) e aponte \"home\":\"<chave dessa tela>\". O painel de KPIs/gráficos é OPCIONAL: só para sistema de GESTÃO que realmente quer ver números. NÃO coloque dashboard, gráfico nem lista de cadastro num app que não precisa disso — isso faz tudo virar a mesma cara.",
    "Responda SÓ com o JSON, neste formato:",
    `{"app":{"name":"","tagline":""},"home":"<chave da tela inicial; vazio = abre no painel>","theme":{"mode":"dark|light","accent":"#hex","font":"","radius":14,"density":"comfortable|compact","style":"solid|glass|minimal|vivid","layout":"sidebar|topbar","form":"drawer|modal|page"},"entities":[{"key":"clientes","label":"Clientes","singular":"Cliente","icon":"users","access":"own|team|admin_write","views":["table","cards","board","calendar"],"board":"status","calendar":"data_entrega","fields":[{"key":"nome","label":"Nome","type":"text","required":true,"list":true,"search":true}],"samples":[{"nome":"..."}]}],"dashboard":{"widgets":[{"type":"kpi","entity":"pedidos","kind":"count|sum","field":"valor","label":""},{"type":"line","entity":"pedidos","field":"valor","label":""},{"type":"donut","entity":"pedidos","by":"status","label":""},{"type":"bars","entity":"pedidos","by":"cliente","field":"valor","label":""},{"type":"ranking","entity":"pedidos","by":"cliente","field":"valor","label":""},{"type":"agenda","entity":"pedidos","label":""},{"type":"recent","entity":"pedidos","label":""}]},"pages":[{"key":"mesas","label":"Mesas","icon":"utensils","brief":"o que a tela faz, só se o catálogo não resolver"}]}`,
    "",
    "VISUAL (theme): mode escuro/claro; accent é a cor da marca; font entre " + APP_FONTS.join(", ") + "; radius de 0 (reto) a 24 (bem arredondado); density compact (muita informação) ou comfortable; style solid (sólido), glass (vidro fosco com brilho da cor), minimal (limpo, sem sombra) ou vivid (cor forte no menu e nos números); layout sidebar (menu lateral) ou topbar (menu no topo); form drawer (painel lateral), modal (janela) ou page (página).",
    "ESCOLHA O VISUAL PARA ESTE NEGÓCIO — nunca um padrão fixo. A cor (accent) tem que ser a cara do nicho, e mode/style/layout/font/radius/density combinam com ele: um petshop, uma clínica, uma oficina, um restaurante e uma barbearia NÃO podem sair com a mesma cara. NÃO caia sempre no escuro + glass + sidebar automático — varie de verdade conforme o negócio (claro para saúde/educação, cores vivas para comida/beleza, topbar para sistemas enxutos etc.). Se o cliente mandou cores ou estilo, siga à risca.",
    `ÍCONES (icon de cada entidade): ${ICONS.join(", ")}.`,
    "",
    `CAMPOS: tipos ${FIELD_TYPES.join(", ")}. select precisa de "options" (2 a 20). ref aponta para outra entidade com "ref":"chave" (no máximo 3 por entidade).`,
    "access: own = cada usuário vê e mexe só no que criou (admin vê tudo); team = toda a equipe logada vê e edita, só o dono ou admin exclui; admin_write = todos veem, só admin cria/edita/exclui (catálogos, tabelas de preço).",
    "Chaves (key) em minúsculas sem acento, com _ (ex.: data_entrega). Não use: id, owner_id, created_at, updated_at, user, order.",
    "Cada entidade: 2 a 20 campos, o primeiro de texto é o nome do registro; list:true nos 3 a 6 campos da tabela; search:true nos que servem para buscar.",
    "VISÕES (views): table (lista), cards (cartões), board (quadro kanban: precisa de \"board\" = chave de um campo select, ex. status), calendar (agenda: precisa de \"calendar\" = chave de um campo date/datetime). A primeira é a que abre.",
    "PAINEL (dashboard.widgets, na ordem que aparece): kpi (número com variação), line (evolução nos últimos 30 dias, soma de field ou contagem), bars/ranking/donut (agrupado por \"by\" = campo select ou ref), agenda (próximos da entidade com calendar), recent (últimos cadastros). Use de 4 a 9 widgets, 2 a 4 kpi.",
    "EXEMPLOS (samples): 4 a 8 registros REALISTAS por entidade, do negócio do cliente, só para a demonstração (nunca vão para o banco). select com uma das options; ref como número da posição na lista de exemplos da outra entidade (0, 1, 2…); date como AAAA-MM-DD; datetime como AAAA-MM-DDTHH:MM; money/number como número. Nada de 'Teste', 'Exemplo 1' ou 'Lorem'.",
    "TELAS SOB MEDIDA (pages): só quando o pedido precisa de algo que entidades + visões + painel não fazem (ex.: mapa de mesas, ficha de treino interativa). Descreva em brief; a Nexus escreve e testa. Se o catálogo resolve, deixe pages vazio.",
    "Use os nomes do negócio do cliente (ex.: Pedidos, Clientes, Produtos, Agendamentos). Nada de entidade genérica.",
  ].join("\n");
}

/** Confere e corrige a descrição do sistema. Retorna a descrição limpa e os erros (para o modelo refazer). */
export function validateApp(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { spec: null, errors: ["A resposta não é um JSON de objeto."] };
  const app = { name: str(raw.app?.name, 60) || "Sistema", tagline: str(raw.app?.tagline, 140) };
  const t0 = raw.theme ?? {};
  const theme = {
    mode: t0.mode === "light" ? "light" : "dark",
    accent: /^#[0-9a-f]{6}$/i.test(String(t0.accent ?? "")) ? t0.accent : "#6d5efc",
    font: APP_FONTS.includes(t0.font) ? t0.font : "Inter",
    radius: Number.isFinite(Number(t0.radius)) ? Math.max(0, Math.min(24, Math.round(Number(t0.radius)))) : 14,
    density: t0.density === "compact" ? "compact" : "comfortable",
    style: STYLES.includes(t0.style) ? t0.style : "glass",
    layout: t0.layout === "topbar" ? "topbar" : "sidebar",
    form: ["drawer", "modal", "page"].includes(t0.form) ? t0.form : "drawer",
  };
  // V59.4: cópia de um sistema pelo link — a fonte e as cores medidas no original (qualquer fonte do Google)
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v ?? "")) ? String(v).toLowerCase() : null);
  if (t0.copied === true) {
    theme.copied = true;
    if (/^[A-Za-z0-9][\w\s-]{1,39}$/.test(String(t0.font ?? ""))) theme.font = String(t0.font).trim();
    const pal = {};
    for (const k of ["bg", "surface", "text", "muted", "line", "side", "sideText"]) if (hex(t0.palette?.[k])) pal[k] = hex(t0.palette[k]);
    if (Object.keys(pal).length) theme.palette = pal;
  }
  if (t0.font && !APP_FONTS.includes(t0.font) && !theme.copied) errors.push(`theme.font "${t0.font}" não existe. Use: ${APP_FONTS.join(", ")}.`);
  const entities = [];
  const keys = new Set();
  for (const [i, e0] of (Array.isArray(raw.entities) ? raw.entities : []).slice(0, 12).entries()) {
    const where = `entities[${i}]`;
    let key = ident(e0?.key || e0?.label);
    if (!IDENT.test(key) || RESERVED.has(key)) {
      errors.push(`${where}: chave "${e0?.key}" inválida ou reservada.`);
      key = `${key || "tabela"}_${i + 1}`.replace(/^_/, "t_");
    }
    while (keys.has(key)) key = `${key}_${i + 1}`;
    keys.add(key);
    const label = str(e0?.label, 40) || key;
    if (GENERIC.test(label)) errors.push(`${where}: nome genérico ("${label}"). Use o nome do negócio.`);
    const access = ACCESS.includes(e0?.access) ? e0.access : "own";
    if (!ACCESS.includes(e0?.access)) errors.push(`${where}: access inválido (use ${ACCESS.join(", ")}).`);
    const fields = [];
    const fkeys = new Set();
    for (const [j, f0] of (Array.isArray(e0?.fields) ? e0.fields : []).slice(0, 20).entries()) {
      const w = `${where}.fields[${j}]`;
      let fk = ident(f0?.key || f0?.label);
      if (!IDENT.test(fk) || RESERVED.has(fk)) {
        errors.push(`${w}: chave "${f0?.key}" inválida ou reservada.`);
        fk = `${fk || "campo"}_${j + 1}`.replace(/^_/, "c_");
      }
      if (fkeys.has(fk)) continue;
      fkeys.add(fk);
      const type = FIELD_TYPES.includes(f0?.type) ? f0.type : "text";
      if (!FIELD_TYPES.includes(f0?.type)) errors.push(`${w}: tipo "${f0?.type}" inválido.`);
      const f = { key: fk, label: str(f0?.label, 40) || fk, type };
      if (f0?.required) f.required = true;
      if (f0?.list) f.list = true;
      if (f0?.search) f.search = true;
      if (type === "select") {
        f.options = [...new Set((Array.isArray(f0.options) ? f0.options : []).map((o) => str(o, 40)).filter(Boolean))].slice(0, 20);
        if (f.options.length < 2) errors.push(`${w}: select precisa de pelo menos 2 opções.`);
      }
      if (type === "ref") f.ref = ident(f0.ref);
      fields.push(f);
    }
    if (fields.length < 2) errors.push(`${where}: precisa de pelo menos 2 campos.`);
    if (!fields.some((f) => f.type === "text")) errors.push(`${where}: precisa de um campo de texto que dê nome ao registro.`);
    if (fields.filter((f) => f.type === "ref").length > 3) errors.push(`${where}: no máximo 3 campos ref.`);
    const ent = { key, label, singular: str(e0?.singular, 40) || label, access, fields };
    if (e0?.icon !== undefined) {
      if (ICONS.includes(e0.icon)) ent.icon = e0.icon;
      else errors.push(`${where}: ícone "${e0.icon}" não existe.`);
    }
    const bf = fields.find((f) => f.key === ident(e0?.board) && f.type === "select");
    if (e0?.board && !bf) errors.push(`${where}: board "${e0.board}" tem que ser a chave de um campo select.`);
    if (bf) ent.board = bf.key;
    const cf = fields.find((f) => f.key === ident(e0?.calendar) && (f.type === "date" || f.type === "datetime"));
    if (e0?.calendar && !cf) errors.push(`${where}: calendar "${e0.calendar}" tem que ser a chave de um campo date/datetime.`);
    if (cf) ent.calendar = cf.key;
    const views = [...new Set((Array.isArray(e0?.views) ? e0.views : []).filter((v) => VIEWS.includes(v)))];
    if (views.includes("board") && !bf) errors.push(`${where}: a visão board precisa de "board".`);
    if (views.includes("calendar") && !cf) errors.push(`${where}: a visão calendar precisa de "calendar".`);
    const okViews = views.filter((v) => (v === "board" ? bf : v === "calendar" ? cf : true));
    if (okViews.length) ent.views = okViews;
    ent._samples = Array.isArray(e0?.samples) ? e0.samples.slice(0, 8) : [];
    entities.push(ent);
  }
  if (!entities.length) errors.push("Nenhuma entidade.");
  for (const e of entities)
    for (const f of e.fields.filter((x) => x.type === "ref"))
      if (!keys.has(f.ref)) {
        errors.push(`${e.key}.${f.key}: ref "${f.ref}" não existe.`);
        f.type = "text";
        delete f.ref;
      }
  // exemplos (só demonstração): cada valor confere com o tipo do campo
  for (const e of entities) {
    const raw = e._samples;
    delete e._samples;
    const rows = [];
    for (const [i, s0] of raw.entries()) {
      if (!s0 || typeof s0 !== "object") continue;
      const r = {};
      for (const f of e.fields) {
        const v = s0[f.key];
        if (v === undefined || v === null || v === "") continue;
        const w = `${e.key}.samples[${i}].${f.key}`;
        if (f.type === "ref") {
          if (Number.isInteger(v) && v >= 0 && v < 8) r[f.key] = v;
        } else if (f.type === "number" || f.type === "money") {
          if (Number.isFinite(Number(v))) r[f.key] = Number(v);
          else errors.push(`${w}: tem que ser número.`);
        } else if (f.type === "boolean") r[f.key] = Boolean(v);
        else if (f.type === "date") {
          if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) r[f.key] = String(v);
          else errors.push(`${w}: data no formato AAAA-MM-DD.`);
        } else if (f.type === "datetime") {
          if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(v))) r[f.key] = String(v).slice(0, 16);
          else errors.push(`${w}: data e hora no formato AAAA-MM-DDTHH:MM.`);
        } else if (f.type === "select") {
          if (f.options?.includes(String(v))) r[f.key] = String(v);
          else errors.push(`${w}: "${v}" não é uma das opções.`);
        } else {
          const t = str(String(v), f.type === "longtext" ? 600 : 160);
          if (/^(teste|exemplo|lorem|item|registro)\b/i.test(t)) errors.push(`${w}: exemplo genérico ("${t}"). Use um dado realista do negócio.`);
          else r[f.key] = t;
        }
      }
      if (Object.keys(r).length) rows.push(r);
    }
    if (rows.length) e.samples = rows;
  }

  // painel: blocos com entidade e campos que existem (cards antigos viram kpi)
  const wraw = Array.isArray(raw.dashboard?.widgets) ? raw.dashboard.widgets : (Array.isArray(raw.dashboard?.cards) ? raw.dashboard.cards.map((c) => ({ type: "kpi", ...c })) : []);
  const widgets = [];
  for (const [i, w0] of wraw.slice(0, 12).entries()) {
    const where = `dashboard.widgets[${i}]`;
    const type = WIDGETS.includes(w0?.type) ? w0.type : null;
    if (!type) { errors.push(`${where}: tipo "${w0?.type}" não existe (use ${WIDGETS.join(", ")}).`); continue; }
    const e = entities.find((x) => x.key === ident(w0?.entity));
    if (!e) { errors.push(`${where}: entidade "${w0?.entity}" não existe.`); continue; }
    const num = (k) => e.fields.find((f) => f.key === ident(k) && (f.type === "money" || f.type === "number"))?.key;
    const w = { type, entity: e.key, label: str(w0?.label, 40) || e.label };
    if (type === "kpi") {
      w.kind = w0?.kind === "sum" ? "sum" : "count";
      if (w.kind === "sum") { const f = num(w0.field); if (!f) { errors.push(`${where}: soma precisa de um campo number/money de ${e.key}.`); continue; } w.field = f; }
    } else if (type === "line" || type === "bars" || type === "ranking") {
      if (w0?.field) { const f = num(w0.field); if (f) w.field = f; else errors.push(`${where}: field "${w0.field}" tem que ser number/money.`); }
    }
    if (type === "bars" || type === "ranking" || type === "donut") {
      const by = e.fields.find((f) => f.key === ident(w0?.by) && (f.type === "select" || f.type === "ref"));
      if (!by) { errors.push(`${where}: "by" tem que ser um campo select ou ref de ${e.key}.`); continue; }
      w.by = by.key;
    }
    if (type === "agenda" && !e.calendar) { errors.push(`${where}: agenda precisa que ${e.key} tenha "calendar".`); continue; }
    widgets.push(w);
  }

  // telas sob medida (a Nexus escreve depois, com a IA mais forte, e testa)
  const pages = [];
  for (const [i, p0] of (Array.isArray(raw.pages) ? raw.pages : []).slice(0, 4).entries()) {
    const key = ident(p0?.key || p0?.label);
    const brief = str(p0?.brief, 1200);
    if (!IDENT.test(key) || keys.has(key) || pages.some((p) => p.key === key)) { errors.push(`pages[${i}]: chave inválida ou repetida.`); continue; }
    if (brief.length < 20) { errors.push(`pages[${i}]: descreva o que a tela faz em "brief".`); continue; }
    const component = key.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("") + "Page";
    pages.push({ key, label: str(p0?.label, 30) || key, ...(ICONS.includes(p0?.icon) ? { icon: p0.icon } : {}), component, brief });
  }

  // V63.5: tela inicial — uma tela sob medida ou cadastro no lugar do painel (app operacional não abre em dashboard)
  const homeKey = ident(raw.home);
  const home = homeKey && (pages.some((p) => p.key === homeKey) || entities.some((e) => e.key === homeKey)) ? homeKey : undefined;
  return { spec: { app, theme, entities, dashboard: { widgets }, ...(pages.length ? { pages } : {}), ...(home ? { home } : {}) }, errors: [...new Set(errors)].slice(0, 25) };

}

/** A Nexus completa o que faltou: nome do registro, colunas da lista, cartões do painel. */
const GUESS = [
  [/client|pacient|aluno|membro|contato|pessoa|tutor/, "users"], [/funcion|equipe|colabor|profission|barbeir|vended|usuari/, "user"],
  [/pedido|encomend|venda|compra/, "cart"], [/produt|estoq|item|insumo|material/, "box"], [/agend|consult|reserva|evento|aula|sess/, "calendar"],
  [/servic|ordem|os_|manuten|reparo/, "wrench"], [/entreg|frete|rota|motor/, "truck"], [/pagam|financ|caixa|receita|despes|lancament|conta/, "cash"],
  [/fornec|empresa|unidade|filial|loja/, "building"], [/tarefa|chamad|ticket|suporte/, "ticket"], [/nota|recibo|fatura|orcament/, "receipt"],
  [/treino|exercic/, "dumbbell"], [/pet|animal/, "paw"], [/curso|turma|matric/, "graduation"], [/veicul|carro|frota/, "car"], [/mesa|cardap|prato/, "utensils"],
];
/** A Nexus completa o que faltou: nome do registro, colunas, ícones, visões e painel. */
export function completeApp(spec) {
  const s = structuredClone(spec);
  for (const e of s.entities) {
    if (!e.fields.some((f) => f.type === "text")) e.fields.unshift({ key: "nome", label: "Nome", type: "text", required: true, list: true, search: true });
    if (!e.fields.some((f) => f.list)) e.fields.slice(0, 4).forEach((f) => (f.list = true));
    const t = e.fields.find((f) => f.type === "text");
    t.list = true;
    t.search = true;
    e.fields = [t, ...e.fields.filter((f) => f !== t)];
    if (!e.icon) e.icon = GUESS.find(([re]) => re.test(e.key))?.[1] ?? "layers";
    if (!e.board) {
      const sel = e.fields.find((f) => f.type === "select" && /status|situac|etapa|fase/.test(f.key));
      if (sel) e.board = sel.key;
    }
    if (!e.calendar) {
      const d = e.fields.find((f) => f.type === "date" || f.type === "datetime");
      if (d) e.calendar = d.key;
    }
    if (!e.views) e.views = ["table", ...(e.board ? ["board"] : []), ...(e.calendar ? ["calendar"] : [])];
  }
  // V63.5: só monta um painel automático quando NÃO há telas sob medida (sistema de gestão).
  // App operacional (ponto, check-in, PDV) tem telas próprias e não deve ganhar um dashboard de KPIs à força.
  if (!s.dashboard.widgets.length && !(s.pages && s.pages.length)) {
    const main = s.entities.find((e) => e.fields.some((f) => f.type === "money")) ?? s.entities[0];
    const money = main?.fields.find((f) => f.type === "money");
    const w = [];
    for (const e of s.entities.slice(0, 3)) w.push({ type: "kpi", entity: e.key, kind: "count", label: e.label });
    if (money) w.splice(1, 0, { type: "kpi", entity: main.key, kind: "sum", field: money.key, label: `Total em ${money.label.toLowerCase()}` });
    if (main) w.push({ type: "line", entity: main.key, ...(money ? { field: money.key } : {}), label: money ? `${money.label} por dia` : `${main.label} por dia` });
    if (main?.board) w.push({ type: "donut", entity: main.key, by: main.board, label: `${main.label} por ${main.fields.find((f) => f.key === main.board).label.toLowerCase()}` });
    const withCal = s.entities.find((e) => e.calendar);
    if (withCal) w.push({ type: "agenda", entity: withCal.key, label: "Próximos" });
    if (main) w.push({ type: "recent", entity: main.key, label: `Últimos em ${main.label.toLowerCase()}` });
    s.dashboard.widgets = w.slice(0, 8);
  }
  // sem painel, a tela inicial é a primeira tela sob medida (ou o primeiro cadastro)
  if (!s.home && !s.dashboard.widgets.length) s.home = s.pages?.[0]?.key ?? s.entities?.[0]?.key;
  return s;
}

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const SQLT = { text: "text", longtext: "text", number: "numeric", money: "numeric(14,2)", date: "date", datetime: "timestamptz", boolean: "boolean", select: "text", email: "text", phone: "text", ref: "uuid" };

/** SQL do banco: tabelas, RLS por tipo de acesso, índices e updated_at. Nomes já conferidos (só [a-z0-9_]). */
export function sqlFor(spec) {
  const out = [
    "-- Gerado pela Nexus a partir de src/app/app.json. Rode no SQL Editor do Supabase depois do 001_init.sql.",
    "create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$",
    "  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')",
    "$$;",
    "create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$",
    "begin new.updated_at = now(); return new; end $$;",
    "",
  ];
  const later = [];
  for (const e of spec.entities) {
    const cols = [
      "  id uuid primary key default gen_random_uuid()",
      "  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade",
      "  created_at timestamptz not null default now()",
      "  updated_at timestamptz not null default now()",
    ];
    for (const f of e.fields) {
      let c = `  ${f.key} ${SQLT[f.type]}`;
      if (f.type === "boolean") c += " not null default false";
      else if (f.required) c += " not null";
      if (f.type === "select" && f.options?.length) c += ` check (${f.key} in (${f.options.map(q).join(", ")}))`;
      if (f.type === "email") c += ` check (${f.key} ~* '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$')`;
      if (f.type === "text" || f.type === "longtext" || f.type === "phone") c += ` check (char_length(${f.key}) <= ${f.type === "longtext" ? 10000 : 500})`;
      cols.push(c);
      if (f.type === "ref") later.push(`alter table public.${e.key} add constraint ${e.key}_${f.key}_fk foreign key (${f.key}) references public.${f.ref} (id) on delete set null;`);
    }
    out.push(`create table if not exists public.${e.key} (\n${cols.join(",\n")}\n);`);
    out.push(`alter table public.${e.key} enable row level security;`);
    out.push(`revoke all on public.${e.key} from anon;`);
    out.push(`create index if not exists ${e.key}_owner_idx on public.${e.key} (owner_id);`);
    out.push(`create index if not exists ${e.key}_created_idx on public.${e.key} (created_at desc);`);
    out.push(`create trigger ${e.key}_updated before update on public.${e.key} for each row execute function public.touch_updated_at();`);
    const p = (name, cmd, using, check) =>
      out.push(`create policy ${q(`${e.key} ${name}`).replace(/'/g, '"')} on public.${e.key} for ${cmd} to authenticated${using ? ` using (${using})` : ""}${check ? ` with check (${check})` : ""};`);
    if (e.access === "own") {
      p("ler", "select", "owner_id = auth.uid() or public.is_admin()");
      p("criar", "insert", null, "owner_id = auth.uid()");
      p("editar", "update", "owner_id = auth.uid() or public.is_admin()", "owner_id = auth.uid() or public.is_admin()");
      p("excluir", "delete", "owner_id = auth.uid() or public.is_admin()");
    } else if (e.access === "team") {
      p("ler", "select", "true");
      p("criar", "insert", null, "owner_id = auth.uid()");
      p("editar", "update", "true", "true");
      p("excluir", "delete", "owner_id = auth.uid() or public.is_admin()");
    } else {
      p("ler", "select", "true");
      p("criar", "insert", null, "public.is_admin() and owner_id = auth.uid()");
      p("editar", "update", "public.is_admin()", "public.is_admin()");
      p("excluir", "delete", "public.is_admin()");
    }
    out.push("");
  }
  return `${[...out, ...later].join("\n")}\n`;
}

export const usesAppEngine = (dir) => fs.existsSync(path.join(dir, "src", "app", "app.json")) && fs.existsSync(path.join(dir, "src", "pages", "Lista.tsx"));

export function writeApp(dir, spec) {
  fs.writeFileSync(path.join(dir, "src", "app", "app.json"), `${JSON.stringify(spec, null, 2)}\n`);
  fs.mkdirSync(path.join(dir, "supabase", "migrations"), { recursive: true });
  fs.writeFileSync(path.join(dir, "supabase", "migrations", "002_app.sql"), sqlFor(spec));
  const idx = path.join(dir, "index.html");
  if (fs.existsSync(idx)) {
    const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    let html = fs.readFileSync(idx, "utf8").replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(spec.app.name)}</title>`);
    const font = spec.theme?.font ?? "Inter";
    const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@400;500;600;700;800&display=swap`;
    const block = `<!-- nexus:fonts -->\n    <link rel="preconnect" href="https://fonts.googleapis.com" />\n    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n    <link rel="stylesheet" href="${href}" />\n    <!-- /nexus:fonts -->`;
    html = /<!-- nexus:fonts -->[\s\S]*?<!-- \/nexus:fonts -->/.test(html) ? html.replace(/<!-- nexus:fonts -->[\s\S]*?<!-- \/nexus:fonts -->/, block) : html.replace("</head>", `    ${block}\n  </head>`);
    fs.writeFileSync(idx, html);
  }
}

/** Pede a descrição ao modelo e confere (até 3 tentativas). deps: { askText(system, user), event, log } */
export async function makeApp({ brief, plan, library, current, changes, issues }, deps) {
  const system = [appGuide(), library ? `\nO QUE A BIBLIOTECA DA NEXUS SABE SOBRE ISSO:\n${String(library).slice(0, 4000)}` : ""].join("\n");
  // V81: quando o pedido é OPERACIONAL (ponto, caixa, catraca, check-in...), o coração é uma AÇÃO, não relatório.
  // Força a tela de ação como inicial e PROÍBE dashboard de KPIs — senão a IA inventa um painel de gráficos genérico.
  const operacional = /\b(ponto|bater\s*ponto|bate\s*o\s*ponto|rel[oó]gio\s*de\s*ponto|ponto\s*eletr[oô]nico|check[\s-]?in|checkin|cat[rr]aca|totem|quiosque|kiosk|pdv|frente\s*de\s*caixa|comanda|reconhecimento\s*facial|le[ei]tor\s*facial)\b/i.test(`${brief}\n${plan ?? ""}\n${changes ?? ""}`);
  const base = [
    `Pedido do cliente:\n${brief}`,
    plan ? `Plano aprovado:\n${plan}` : "",
    current ? `Sistema atual (JSON):\n${JSON.stringify(current)}` : "",
    changes ? `O cliente pediu estas mudanças (aplique TODAS e mantenha o resto):\n${changes}` : "",
    issues?.length ? `A conferência achou estes problemas:\n- ${issues.join("\n- ")}` : "",
    operacional
      ? 'ESTE APP É OPERACIONAL — o coração dele é uma AÇÃO, não relatório. OBRIGATÓRIO: a tela inicial ("home") é uma tela sob medida em pages[] que EXECUTA a ação pedida (ex.: bater ponto = a câmera tira a foto do funcionário e registra a hora/posto; mostra os registros do dia). Aponte "home" para a chave dessa tela. NÃO faça dashboard de KPIs, gráficos nem painel de gestão: deixe "dashboard":{"widgets":[]}. Crie só as entidades necessárias para essa ação (ex.: funcionários, postos, registros de ponto) e descreva a tela de ação em pages[].brief com o passo a passo (o que aparece, o que o botão faz, o que é salvo).'
      : "",
    "Devolva o JSON completo do sistema.",
  ].filter(Boolean).join("\n\n");
  let best = null;
  let user = base;
  for (let round = 1; round <= 3; round++) {
    const raw = parseJson(await deps.askText(system, user));
    const v = raw ? validateApp(raw) : { spec: null, errors: ["Não veio um JSON válido."] };
    deps.log?.(`descrição do sistema (tentativa ${round}): ${v.errors.length} problema(s)`);
    if (v.spec && v.spec.entities.length && (!best || v.errors.length < best.errors.length)) best = v;
    if (v.spec && !v.errors.length) break;
    deps.event?.("fix", `A Nexus recusou a descrição do sistema (${v.errors.length} problema(s)) e pediu para refazer`, { code: v.errors.join("\n").slice(0, 1500), path: "sistema" });
    user = `${base}\n\nSua resposta anterior foi recusada pela conferência da Nexus. Corrija TODOS estes pontos e devolva o JSON completo:\n- ${v.errors.join("\n- ")}`;
  }
  if (!best?.spec) throw new Error("O modelo não conseguiu descrever o sistema.");
  return { spec: completeApp(best.spec), errors: best.errors };
}

/** Valor de teste por tipo (usado pela conferência que preenche os formulários como um usuário). */
export function sampleValue(f, i = 0) {
  switch (f.type) {
    case "number": return String(3 + i);
    case "money": return String(120 + i * 10) + ".50";
    case "date": return "2027-03-1" + (i % 9);
    case "datetime": return "2027-03-1" + (i % 9) + "T14:30";
    case "email": return `teste${i}@exemplo.com`;
    case "phone": return "11936200449";
    case "longtext": return "Observação de teste da conferência da Nexus.";
    default: return `Teste ${f.label} ${i + 1}`;
  }
}

/** Ordem para cadastrar: quem é referenciado vem antes. */
export function fillOrder(spec) {
  const done = [];
  const left = [...spec.entities];
  while (left.length) {
    const i = left.findIndex((e) => e.fields.every((f) => f.type !== "ref" || f.ref === e.key || done.some((d) => d.key === f.ref)));
    done.push(...left.splice(i < 0 ? 0 : i, 1));
  }
  return done;
}

/** Registro das telas sob medida: só entram as que têm arquivo (e passaram na compilação). */
export function writeCustomRegistry(dir, spec) {
  const pages = (spec.pages ?? []).filter((p) => fs.existsSync(path.join(dir, "src", "custom", `${p.component}.tsx`)));
  const lines = [
    "// Telas sob medida que a Nexus escreveu para este sistema (gerado pela Nexus; não edite à mão).",
    "// Cada uma foi compilada e usada no navegador antes de entrar. Se uma falhar, ela some e o resto continua.",
    'import type { ComponentType } from "react";',
    ...pages.map((p) => `import ${p.component} from "./${p.component}";`),
    "",
    `export const pages: Record<string, ComponentType> = { ${pages.map((p) => p.component).join(", ")} };`,
    "",
  ];
  fs.writeFileSync(path.join(dir, "src", "custom", "index.ts"), lines.join("\n"));
  return pages.length;
}

/** Tira uma tela sob medida que não passou (arquivo, registro e menu). */
export function dropCustomPage(dir, spec, key) {
  const p = (spec.pages ?? []).find((x) => x.key === key);
  if (p) fs.rmSync(path.join(dir, "src", "custom", `${p.component}.tsx`), { force: true });
  spec.pages = (spec.pages ?? []).filter((x) => x.key !== key);
  writeApp(dir, spec);
  writeCustomRegistry(dir, spec);
  return spec;
}

/** O que a IA pode usar ao escrever uma tela sob medida (as peças testadas do kit). */
export function customPageGuide(spec, page) {
  return [
    `Escreva UMA tela React + TypeScript para o sistema "${spec.app.name}": ${page.label}.`,
    `O que a tela faz: ${page.brief}`,
    "",
    `Arquivo: src/custom/${page.component}.tsx com \`export default function ${page.component}()\`. Devolva SÓ esse arquivo.`,
    "Use APENAS estes imports (nada de biblioteca nova):",
    '- react (useState, useMemo, useEffect)',
    '- "../app/spec": spec, entityOf(key), rowTitle(entity,row), show(field,value), toneOf(field,value), cap(texto)',
    '- "../app/useRows": useRows(tabela) → { rows, loading, error, reload }',
    '- "../app/store": save(tabela, valores, id?), remove(tabela, id)',
    '- "../ui/bits": Avatar({text}), Pill({field,value}), Empty({title,text,action}), Skeleton({h,w}), useToast() → toast(texto)',
    '- "../ui/Icon": Icon({name,size})   - "../ui/Charts": LineChart({labels,data}), Bars({items}), Donut({items}), Spark({data})',
    "Classes CSS prontas: card, btn, btn-ghost, btn-small, icon-btn, muted, small, eyebrow, toolbar, search, pill, cards, rec-card, widgets, kpis, widget, widget-head, recent, empty-state. Para layout próprio use style={{...}} com as variáveis --accent, --surface, --surface-2, --line, --text, --muted, --radius, --gap.",
    `Tabelas e campos (use estes nomes): ${spec.entities.map((e) => `${e.key}(${e.fields.map((f) => `${f.key}:${f.type}${f.options ? `[${f.options.join("|")}]` : ""}${f.ref ? `→${f.ref}` : ""}`).join(", ")})`).join("; ")}.`,
    "Regras: funciona no celular (390px) sem estourar para o lado; estado de carregando e vazio; botões com texto ou aria-label; nada de alert/confirm; nada de dado inventado (use só o que vem das tabelas); sem setInterval rápido nem loop pesado (a tela não pode travar).",
  ].join("\n");
}
