// Nexus Executor — motor interno (server-only), sem VPS e sem navegador remoto.
// Executa o plano da tarefa via HTTP real: busca as páginas do site do assinante,
// segue links de agendamento, extrai horários, preenche e envia formulários.
// Nunca declara sucesso sem confirmação explícita da resposta do site.
import { log, saveScreenshotBytes } from "./api.server";
import type { PlanStep, TaskContext } from "./types";

/**
 * Captura um quadro visual real da página (renderização remota gratuita),
 * grava no bucket e deixa disponível para a tela de reprodução ao vivo.
 */
async function captureFrame(taskId: string, label: string, url: string): Promise<boolean> {
  const sources = [
    `https://image.thum.io/get/width/900/noanimate/${url}`,
    `https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&meta=false&embed=screenshot.url`,
  ];
  for (const src of sources) {
    try {
      const res = await fetch(src, { headers: { "User-Agent": UA }, redirect: "follow" });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) continue;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength < 2_000) continue;
      await saveScreenshotBytes(taskId, label, buf, type.includes("jpeg") ? "image/jpeg" : "image/png");
      await log(taskId, "info", `Tela capturada: ${label}`, "screenshot", { url });
      return true;
    } catch { /* tenta a próxima fonte */ }
  }
  await log(taskId, "warn", `Não foi possível capturar a tela (${label})`, "screenshot", { url });
  return false;
}


const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Mobile Safari/537.36";

const CONFIRM_RX =
  /(agendamento (confirmado|realizado)|hor[áa]rio confirmado|reserva confirmada|confirmado com sucesso|confirmed|booking confirmed|sucesso|obrigado pelo agendamento|thank you for booking)/i;
const CODE_RX = /(?:protocolo|c[óo]digo|code|reserva|booking)[^\w]{0,12}([A-Z0-9-]{4,20})/i;
const SLOT_RX = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;

export interface EngineOutcome {
  status: "completed" | "needs_confirmation" | "needs_intervention" | "needs_customer" | "failed";
  current_action: string;
  evidence: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string | null;
}

interface Fetched {
  url: string;
  status: number;
  html: string;
  text: string;
  title: string;
}

const stripTags = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

async function get(url: string): Promise<Fetched> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "pt-BR,pt;q=0.9" },
    redirect: "follow",
  });
  const html = (await res.text()).slice(0, 400_000);
  return {
    url: res.url || url,
    status: res.status,
    html,
    text: stripTags(html).slice(0, 20_000),
    title: html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim().slice(0, 200) ?? "",
  };
}

function detectBlocker(page: Fetched): "captcha" | "login" | "mfa" | "blocked" | null {
  const h = page.html.toLowerCase();
  if (/recaptcha|hcaptcha|cf-turnstile|g-recaptcha/.test(h)) return "captcha";
  if (/(two[- ]factor|c[óo]digo de verifica|verification code|\botp\b)/.test(h)) return "mfa";
  if (page.status === 403 || /(acesso negado|access denied|forbidden)/.test(h)) return "blocked";
  if (/<input[^>]+type=["']password["']/.test(h)) return "login";
  return null;
}

interface LinkRef {
  href: string;
  label: string;
}

function links(page: Fetched): LinkRef[] {
  const out: LinkRef[] = [];
  const rx = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(page.html)) && out.length < 400) {
    const href = m[1].match(/href=["']([^"']+)["']/i)?.[1];
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) continue;
    try {
      out.push({ href: new URL(href, page.url).toString(), label: stripTags(m[2]).slice(0, 120) });
    } catch { /* href inválido */ }
  }
  return out;
}

function findLink(page: Fetched, hints: string[]): LinkRef | null {
  const all = links(page);
  for (const hint of hints) {
    const rx = new RegExp(hint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const hit = all.find((l) => rx.test(l.label)) ?? all.find((l) => rx.test(l.href));
    if (hit) return hit;
  }
  return all.find((l) => /agend|reserv|book|schedul|marcar|horari/i.test(l.href + " " + l.label)) ?? null;
}

interface FormRef {
  action: string;
  method: string;
  fields: { name: string; type: string; value: string; label: string }[];
}

function forms(page: Fetched): FormRef[] {
  const out: FormRef[] = [];
  const rx = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(page.html)) && out.length < 12) {
    const attrs = m[1];
    const inner = m[2];
    const action = attrs.match(/action=["']([^"']*)["']/i)?.[1] ?? "";
    const method = (attrs.match(/method=["']([^"']+)["']/i)?.[1] ?? "GET").toUpperCase();
    const fields: FormRef["fields"] = [];
    const frx = /<(input|select|textarea)\b([^>]*)>/gi;
    let f: RegExpExecArray | null;
    while ((f = frx.exec(inner))) {
      const a = f[2];
      const name = a.match(/name=["']([^"']+)["']/i)?.[1];
      if (!name) continue;
      const type = (a.match(/type=["']([^"']+)["']/i)?.[1] ?? f[1]).toLowerCase();
      if (["submit", "button", "image", "file"].includes(type)) continue;
      const value = a.match(/value=["']([^"']*)["']/i)?.[1] ?? "";
      const label =
        (a.match(/placeholder=["']([^"']+)["']/i)?.[1] ?? "") +
        " " +
        (a.match(/aria-label=["']([^"']+)["']/i)?.[1] ?? "") +
        " " +
        (a.match(/id=["']([^"']+)["']/i)?.[1] ?? "") +
        " " +
        name;
      fields.push({ name, type, value, label });
    }
    let resolved = page.url;
    try { resolved = new URL(action || page.url, page.url).toString(); } catch { /* mantém */ }
    if (fields.length) out.push({ action: resolved, method, fields });
  }
  return out;
}

const FIELD_RX: Record<string, RegExp> = {
  name: /(nome|name|full[_-]?name|cliente)/i,
  phone: /(tel|phone|celular|whats|mobile)/i,
  email: /(e-?mail)/i,
  date: /(data|date|dia)/i,
  time: /(hora|time|horario|hor[áa]rio)/i,
  service: /(servi[çc]o|service|procedimento|assunto)/i,
  notes: /(obs|mensagem|message|coment|notes)/i,
};

function pickBookingForm(page: Fetched): FormRef | null {
  const list = forms(page);
  if (!list.length) return null;
  const scored = list.map((form) => {
    let score = 0;
    for (const key of ["name", "phone", "email", "date", "time"]) {
      if (form.fields.some((f) => FIELD_RX[key].test(f.label))) score += 1;
    }
    if (form.fields.some((f) => /(busca|search|newsletter)/i.test(f.label))) score -= 2;
    return { form, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].score > 0 ? scored[0].form : null;
}

function fillForm(form: FormRef, ctx: TaskContext) {
  const values: Record<string, string> = {};
  for (const f of form.fields) values[f.name] = f.value ?? "";
  const set = (key: keyof typeof FIELD_RX, value?: string | null) => {
    if (!value) return;
    const field = form.fields.find((f) => FIELD_RX[key].test(f.label));
    if (field) values[field.name] = String(value);
  };
  set("name", ctx.customer?.name);
  set("phone", ctx.customer?.phone);
  set("email", ctx.customer?.email);
  set("date", ctx.date);
  set("time", ctx.time);
  set("service", ctx.service ?? undefined);
  set("notes", (ctx.customer?.notes as string | undefined) ?? ctx.instructions ?? undefined);
  const missing: string[] = [];
  for (const f of form.fields) {
    if (!values[f.name] && /required/i.test(f.label)) missing.push(f.name);
  }
  return { values, missing };
}

async function submit(form: FormRef, values: Record<string, string>): Promise<Fetched> {
  const body = new URLSearchParams(values);
  if (form.method === "GET") {
    const u = new URL(form.action);
    body.forEach((v, k) => u.searchParams.set(k, v));
    return await get(u.toString());
  }
  const res = await fetch(form.action, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html,application/xhtml+xml",
    },
    body: body.toString(),
    redirect: "follow",
  });
  const html = (await res.text()).slice(0, 200_000);
  return { url: res.url || form.action, status: res.status, html, text: stripTags(html).slice(0, 20_000), title: "" };
}

/**
 * Executa a tarefa inteiramente dentro do Nexus (sem máquina externa).
 * Retorna o desfecho para o chamador aplicar via applyCallback.
 */
export async function runInternalTask(task: {
  id: string;
  action: TaskContext["action"];
  url: string;
  service?: string | null;
  date?: string | null;
  time?: string | null;
  customer?: Record<string, unknown> | null;
  instructions?: string | null;
  hints?: Record<string, unknown> | null;
  plan?: PlanStep[] | null;
}): Promise<EngineOutcome> {
  const ctx: TaskContext = {
    action: task.action,
    url: task.url,
    service: task.service ?? null,
    date: task.date ?? null,
    time: task.time ?? null,
    customer: (task.customer ?? {}) as TaskContext["customer"],
    instructions: task.instructions ?? null,
    hints: (task.hints ?? {}) as Record<string, unknown>,
  };
  const evidence: Record<string, unknown> = { engine: "nexus-internal" };

  await log(task.id, "info", `Abrindo ${ctx.url}`, "goto");
  let page: Fetched;
  try {
    page = await get(ctx.url);
  } catch (e) {
    return {
      status: "failed",
      current_action: "não foi possível abrir o site",
      evidence,
      error: String((e as Error).message).slice(0, 400),
    };
  }
  evidence.url = page.url;
  await captureFrame(task.id, "tela-inicial", page.url);

  evidence.title = page.title;
  evidence.httpStatus = page.status;

  const blocker = detectBlocker(page);
  if (blocker && ctx.action !== "link") {
    evidence.blocker = blocker;
    await log(task.id, "warn", `Parada segura: ${blocker}`, "blocker");
    return { status: "needs_intervention", current_action: `bloqueio: ${blocker}`, evidence, error: `blocked_by_${blocker}` };
  }

  // A navegação interativa (cliques, seleção do serviço, calendário e horários)
  // pertence ao runner de navegador real. Este motor HTTP não deve tentar
  // interpretar uma SPA apenas pelo HTML inicial.
  if (ctx.action === "availability" || ctx.action === "book" || ctx.action === "reschedule" || ctx.action === "cancel") {
    await log(
      task.id,
      "info",
      "Tarefa requer navegação interativa do navegador real",
      "browser_required",
      {
        action: ctx.action,
        service: ctx.service ?? null,
        date: ctx.date ?? null,
        time: ctx.time ?? null,
      }
    );

    return {
      status: "needs_intervention",
      current_action: "delegar para runner de navegador interativo",
      evidence: {
        ...evidence,
        browserRequired: true,
        action: ctx.action,
        service: ctx.service ?? null,
        date: ctx.date ?? null,
        time: ctx.time ?? null,
      },
      error: "interactive_browser_required",
    };
  }

  // 1) localizar a página de agendamento
  let bookingPage = page;
  if (ctx.action !== "link") {
    const link = findLink(page, ["Agendar", "Agendamento", "Marcar", "Reservar", "Cita", "Pedir cita", "Book", "Schedule"]);
    if (link) {
      await log(task.id, "info", `Seguindo link de agendamento: ${link.label || link.href}`, "click");
      bookingPage = await get(link.href).catch(() => page);
      evidence.bookingUrl = bookingPage.url;
      await captureFrame(task.id, "pagina-agendamento", bookingPage.url);

    }
  }

  if (ctx.action === "link") {
    const link = findLink(page, ["Agendar", "Agendamento", "Marcar", "Reservar", "Cita", "Pedir cita", "Book", "Schedule"]);
    if (!link) {
      return { status: "needs_intervention", current_action: "link de agendamento não encontrado", evidence, error: "booking_link_not_found" };
    }
    return {
      status: "completed",
      current_action: "link de agendamento encontrado",
      evidence: { ...evidence, text: page.text.slice(0, 1200) },
      result: { booking_url: link.href, label: link.label },
    };
  }

  // 2) disponibilidade — extrai horários da página
  if (ctx.action === "availability") {
    const slots = Array.from(new Set(Array.from(bookingPage.text.matchAll(SLOT_RX)).map((m) => m[0]))).slice(0, 60);
    evidence.slots = slots;
    evidence.url = bookingPage.url;
    evidence.text = bookingPage.text.slice(0, 1500);
    await log(task.id, "info", `${slots.length} horário(s) encontrado(s)`, "collect");
    await captureFrame(task.id, "horarios", bookingPage.url);

    if (!slots.length) {
      return {
        status: "needs_intervention",
        current_action: "nenhum horário legível na página",
        evidence,
        error: "no_slots_found",
      };
    }
    return { status: "completed", current_action: "horários coletados", evidence, result: { slots, source: bookingPage.url } };
  }

  // 3) book / cancel / reschedule — formulário real
  const form = pickBookingForm(bookingPage) ?? pickBookingForm(page);
  if (!form) {
    evidence.text = bookingPage.text.slice(0, 1500);
    await log(task.id, "warn", "Formulário de agendamento não encontrado nesta página", "form");
    return {
      status: "needs_intervention",
      current_action: "formulário não encontrado (site pode exigir navegador interativo)",
      evidence,
      error: "booking_form_not_found",
    };
  }

  const { values, missing } = fillForm(form, ctx);
  evidence.formAction = form.action;
  evidence.formFields = Object.keys(values);
  if (missing.length) {
    evidence.missingFields = missing;
    return { status: "needs_customer", current_action: "faltam dados do cliente", evidence, error: "missing_fields" };
  }

  await log(task.id, "info", `Enviando formulário (${form.method} ${form.action})`, "submit", { fields: Object.keys(values) });
  let after: Fetched;
  try {
    after = await submit(form, values);
  } catch (e) {
    return { status: "failed", current_action: "falha ao enviar formulário", evidence, error: String((e as Error).message).slice(0, 400) };
  }

  evidence.responseStatus = after.status;
  evidence.responseUrl = after.url;
  evidence.text = after.text.slice(0, 2000);
  await captureFrame(task.id, "resposta-do-site", after.url);


  const afterBlocker = detectBlocker(after);
  if (afterBlocker) {
    evidence.blocker = afterBlocker;
    return { status: "needs_intervention", current_action: `bloqueio após envio: ${afterBlocker}`, evidence, error: `blocked_by_${afterBlocker}` };
  }

  const confirmed = CONFIRM_RX.test(after.text);
  const code = after.text.match(CODE_RX)?.[1] ?? null;
  if (confirmed) {
    await log(task.id, "info", "Confirmação encontrada na resposta do site", "confirm");
    return {
      status: "completed",
      current_action: "confirmado pelo site",
      evidence: { ...evidence, confirmed: true, confirmationCode: code },
      result: { confirmationCode: code, url: after.url, confirmedText: after.text.match(CONFIRM_RX)?.[0] ?? null },
    };
  }

  await log(task.id, "warn", "Sem confirmação explícita — aguardando revisão humana", "confirm");
  return {
    status: "needs_confirmation",
    current_action: "sem confirmação explícita do site",
    evidence: { ...evidence, confirmed: false, confirmationCode: code },
    error: "no_explicit_confirmation",
  };
}
