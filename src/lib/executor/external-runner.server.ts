// Execução de agendamentos pelo Runner HTTP externo, preservando fila e callbacks.
import {
  base64Bytes,
  contentResult,
  runBrowserActions,
  screenshotResult,
  type BrowserAction,
  type BrowserActionResult,
} from "@/lib/browser/external-runner.server";
import { applyCallback, log, saveScreenshotBytes } from "./api.server";
import { calendarDateSelector, localTodayIso, monthStepsUntil } from "./date";

const TIME_RX = /(?:[01]?\d|2[0-3]):[0-5]\d/g;
const DATE_RX = /\b(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/g;
const CAPTCHA_RX = /recaptcha|hcaptcha|captcha|cf-turnstile/i;
const MFA_RX = /two[- ]factor|c[óo]digo de verifica|verification code|one[- ]time password|\botp\b/i;
const CONFIRM_RX = /(agendamento (confirmado|realizado)|reserva confirmada|booking confirmed|appointment confirmed|confirmado com sucesso)/i;
const CODE_RX = /(?:protocolo|c[óo]digo|code|reserva|booking)[^\w]{0,12}([A-Z0-9-]{4,20})/i;

function safeText(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function selectorFromHint(hint: string) {
  const value = hint.trim();
  if (!value) return null;
  if (/^(?:[.#\[]|\/\/|\()/.test(value) || /^(?:input|select|textarea|button|a)(?:\[|\.|#|:|\s|>)/i.test(value)) return value;
  return `text=${value}`;
}

function firstSelector(hints: unknown, fallback: string[]) {
  const values = Array.isArray(hints) ? hints.map(String) : [];
  return [...values, ...fallback].map(selectorFromHint).find(Boolean) ?? null;
}

/** Controles comuns de "mês seguinte" em calendários de agendamento. */
export const NEXT_MONTH_SELECTOR =
  '[aria-label*="próximo" i], [aria-label*="proximo" i], [aria-label*="next" i], [aria-label*="seguinte" i], .rbcNextButton, .calendar-nav-next, .next, button:has-text("›")';

const MAX_MONTH_STEPS = 18;

/** Cliques para avançar o calendário mês a mês (com ciência do ano) até a data alvo. */
export function nextMonthActions(steps: number): BrowserAction[] {
  const capped = Math.max(0, Math.min(steps, MAX_MONTH_STEPS));
  const actions: BrowserAction[] = [];
  for (let i = 0; i < capped; i++) {
    actions.push({ action: "click", selector: NEXT_MONTH_SELECTOR }, { action: "wait", ms: 400 });
  }
  return actions;
}

/** A data alvo já aparece no texto da página (calendário plano) — não precisa navegar. */
export function dateVisibleInText(text: string, date: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  return text.includes(date) || text.includes(`${m[3]}/${m[2]}/${m[1]}`) || text.includes(`${m[3]}/${m[2]}`);
}

function serviceSelector(service: string | null | undefined) {
  return service ? `text=${safeText(service)}` : "button:not(:has-text(\"VOLTAR\")):not(:has-text(\"VOLVER\")):not(:has-text(\"BACK\"))";
}

const ADDON_TERMS = ["barba", "sobrancelha", "coloracao", "platinado", "luzes", "infantil", "pigmentacao", "hidratacao", "progressiva", "escova", "manicure", "pedicure", "unha", "depilacao", "terapia"];
const STOP = new Set(["de", "do", "da", "dos", "das", "e", "com", "o", "a", "os", "as", "para", "pra", "um", "uma", "no", "na", "meu", "minha", "quero", "queria", "gostaria", "fazer", "agendar", "marcar", "so", "apenas", "servico", "the", "an", "my", "for", "want", "book", "el", "la", "los", "las", "un", "mi", "quiero", "quisiera", "necesito", "arreglar", "hacerme", "y", "con", "need", "get", "like", "would", "please", "por", "favor", "preciso", "tirar"]);

/**
 * Jeito de falar do cliente → termo canônico, para vários nichos e os 3 idiomas.
 * Ex.: "corte de cabelo", "cortar", "haircut", "corte de pelo" → corte.
 */
const SYNONYMS: [string, string[]][] = [
  ["corte", ["corte", "cortar", "cortes", "cut", "haircut", "corta", "recortar", "trim"]],
  ["barba", ["barba", "barbear", "barbeado", "beard", "shave", "bigode"]],
  ["sobrancelha", ["sobrancelha", "sobrancelhas", "eyebrow", "eyebrows", "ceja", "cejas", "design"]],
  ["unha", ["unha", "unhas", "manicure", "pedicure", "nail", "nails", "una", "unas", "esmaltacao", "gel"]],
  ["coloracao", ["coloracao", "tintura", "pintar", "pintura", "color", "tinte", "luzes", "mechas", "reflexo"]],
  ["escova", ["escova", "brushing", "blowout", "chapinha", "alisamento", "progressiva"]],
  ["hidratacao", ["hidratacao", "hidratar", "tratamento", "treatment", "reconstrucao", "botox"]],
  ["massagem", ["massagem", "massage", "masaje", "relaxante", "drenagem"]],
  ["limpeza", ["limpeza", "facial", "pele", "skin", "limpieza", "peeling"]],
  ["depilacao", ["depilacao", "depilar", "cera", "wax", "waxing", "depilacion", "laser"]],
  ["consulta", ["consulta", "avaliacao", "consultation", "appointment", "cita", "checkup", "retorno"]],
  ["limpeza dental", ["dentista", "dental", "odontologia", "profilaxia", "clareamento"]],
  ["banho", ["banho", "tosa", "bath", "grooming", "bano", "pet"]],
  ["aula", ["aula", "treino", "class", "clase", "personal", "avaliacao fisica"]],
];
const CANON = new Map<string, string>();
for (const [canon, words] of SYNONYMS) for (const word of words) CANON.set(word, canon);
/** Palavras que só descrevem a parte do corpo/objeto e não escolhem o serviço sozinhas. */
const DESCRIPTORS = new Set(["cabelo", "cabelos", "hair", "pelo", "cabello", "masculino", "feminino", "men", "women", "hombre", "mujer"]);
/** Variante "padrão" preferida quando o cliente fala de forma genérica ("corte"). */
const BASE_TERMS = new Set(["classico", "tradicional", "simples", "social", "basico", "padrao", "normal", "comum", "classic", "basic", "regular", "clasico", "sencillo"]);
const canon = (word: string) => CANON.get(word) ?? word;

function norm(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+ ]+/g, " ").replace(/\s+/g, " ").trim();
}

function tokens(value: string) {
  return norm(value).split(" ").filter((word) => word.length > 1 && !STOP.has(word));
}

/** Lista as opções curtas visíveis (nomes de serviços) do texto da página. */
function optionLines(text: string) {
  return [...new Set(text.split(/\n+/).map((line) => line.replace(/\s+/g, " ").trim()))]
    .filter((line) => line.length >= 3 && line.length <= 48 && /[a-zà-ú]/i.test(line) && !/R\$|\d{1,2}:\d{2}|^\d+\s*(min|h)/i.test(line));
}

/** Casa o serviço pedido pelo n8n com o nome real exibido no site, sem IA. */
export function matchService(requested: string, text: string) {
  const wantRaw = tokens(requested);
  const want = [...new Set(wantRaw.filter((w) => !DESCRIPTORS.has(w)).map(canon))];
  const generic = want.length <= 1;
  const lines = text.split(/\n+/).map((line) => line.trim());
  let best: { label: string; score: number } | null = null;
  for (const label of optionLines(text)) {
    const ownRaw = tokens(label);
    if (!ownRaw.length) continue;
    const own = ownRaw.map(canon);
    const index = lines.indexOf(label);
    const description = norm(lines.slice(index + 1, index + 3).join(" "));
    let score = 0;
    for (const word of want) {
      if (own.includes(word)) score += 2;
      else if (own.some((item) => item.startsWith(word.slice(0, 5)) || word.startsWith(item.slice(0, 5)))) score += 1.5;
      else if (description.includes(word)) score += 0.5;
    }
    // adicionais não pedidos só penalizam quando o pedido é o serviço principal (ex.: "corte" ≠ "corte + barba")
    if (!want.some((w) => ADDON_TERMS.includes(w))) for (const item of own) if (ADDON_TERMS.includes(item) && !want.includes(item)) score -= 1.5;
    if (score > 0 && generic) {
      // pedido genérico: prefere a versão base e penaliza combos ("Corte + Barba")
      if (ownRaw.some((item) => BASE_TERMS.has(item))) score += 0.75;
      score -= Math.max(0, own.filter((item) => !want.includes(item) && !BASE_TERMS.has(item)).length) * 0.25;
      if (/\+|&|\bcombo\b/i.test(label)) score -= 1;
    }
    if (norm(label) === norm(requested)) score += 5;
    if (score > 0 && (!best || score > best.score)) best = { label, score };
  }
  return { match: best && best.score >= 1.5 ? best.label : null, options: optionLines(text).slice(0, 40) };
}

export function bookingActions(task: any): BrowserAction[] {
  const plan = Array.isArray(task.plan) ? task.plan : [];
  const booking = firstSelector(plan.find((step: any) => step.label === "Abrir agendamento")?.hints, ["Agendar horário", "Agendar", "Reservar", "Reservar cita", "Pedir cita", "Book now"]);
  const actions: BrowserAction[] = [
    { action: "navigate", url: task.url },
    { action: "wait", ms: 1_500 },
  ];
  if (booking) actions.push({ action: "click", selector: booking }, { action: "wait", ms: 700 });
  if (task.service) actions.push({ action: "click", selector: serviceSelector(task.service) }, { action: "wait", ms: 500 });
  // Avança por profissional e data em jornadas por etapas. Hints específicos do site
  // continuam tendo prioridade quando foram cadastrados para a empresa.
  const professional = firstSelector((task.hints as Record<string, unknown> | undefined)?.professional, []);
  actions.push({ action: "click", selector: professional ?? "button:not(:has-text(\"VOLTAR\")):not(:has-text(\"VOLVER\")):not(:has-text(\"BACK\"))" }, { action: "wait", ms: 500 });
  actions.push(...(Array.isArray(task.calendarAdvance) ? task.calendarAdvance : []));
  if (task.requested_date) actions.push({ action: "click", selector: calendarDateSelector(String(task.requested_date)) });
  else actions.push({ action: "click", selector: "button:not(:has-text(\"VOLTAR\")):not(:has-text(\"VOLVER\")):not(:has-text(\"BACK\"))" });
  actions.push({ action: "wait", ms: 2_500 });
  if (task.requested_time) actions.push({ action: "click", selector: `text=${safeText(task.requested_time)}` }, { action: "wait", ms: 500 });
  if (task.customer_data?.name) actions.push({ action: "fill", selector: 'input[name*="name" i], input[placeholder*="nome" i], input[placeholder*="nombre" i], input[placeholder*="name" i]', value: String(task.customer_data.name) });
  if (task.customer_data?.phone) actions.push({ action: "fill", selector: 'input[type="tel"], input[name*="phone" i], input[placeholder*="telefone" i], input[placeholder*="teléfono" i], input[placeholder*="telefono" i], input[placeholder*="phone" i]', value: String(task.customer_data.phone) });
  if (task.customer_data?.email) actions.push({ action: "fill", selector: 'input[type="email"], input[name*="email" i]', value: String(task.customer_data.email) });
  const confirm = firstSelector(plan.find((step: any) => step.label === "Confirmar agendamento")?.hints, ["Confirmar agendamento", "Confirmar cita", "Confirmar reserva", "Finalizar", "Confirmar", "Confirm"]);
  if (confirm) actions.push({ action: "click", selector: confirm }, { action: "wait", ms: 3_000 });
  actions.push({ action: "content" }, { action: "screenshot" });
  return actions;
}

export function availabilityActions(task: any): BrowserAction[] {
  const booking = firstSelector(
    (task.plan ?? []).find((step: any) => step.label === "Abrir agendamento")?.hints,
    ["Agendar horário", "Agendar", "Reservar", "Reservar cita", "Pedir cita", "Book now"],
  );
  const actions: BrowserAction[] = [{ action: "navigate", url: task.url }, { action: "wait", ms: 1_200 }];
  if (booking) actions.push({ action: "click", selector: booking }, { action: "wait", ms: 600 });
  actions.push({ action: "click", selector: serviceSelector(task.service) }, { action: "wait", ms: 500 });
  // Sites em etapas normalmente pedem profissional e data antes de expor horários.
  actions.push(
    { action: "click", selector: "button:not(:has-text(\"VOLTAR\")):not(:has-text(\"VOLVER\")):not(:has-text(\"BACK\"))" },
    { action: "wait", ms: 500 },
  );
  if (task.requested_date) {
    actions.push(...(Array.isArray(task.calendarAdvance) ? task.calendarAdvance : []));
    actions.push({ action: "click", selector: calendarDateSelector(String(task.requested_date)) });
  } else {
    actions.push({ action: "click", selector: "button:not(:has-text(\"VOLTAR\")):not(:has-text(\"VOLVER\")):not(:has-text(\"BACK\"))" });
  }
  actions.push({ action: "wait", ms: 4_000 }, { action: "content" }, { action: "screenshot" });
  return actions;
}

function lastContent(results: BrowserActionResult[]) {
  const content = contentResult(results);
  return {
    text: safeText(content?.text),
    url: content?.url ?? null,
    title: content?.title ?? null,
  };
}

async function persistShot(taskId: string, results: BrowserActionResult[], label: string) {
  const shot = screenshotResult(results);
  if (!shot?.image) return null;
  return await saveScreenshotBytes(taskId, label, base64Bytes(shot.image));
}

function blocker(text: string) {
  if (CAPTCHA_RX.test(text)) return "captcha" as const;
  if (MFA_RX.test(text)) return "mfa" as const;
  return null;
}

/**
 * Decide se o calendário precisa avançar (meses/anos) antes de clicar na data alvo.
 * O Executor conhece a data de hoje no fuso do negócio; se a data já está visível
 * (calendário plano), navegar seria um clique errado — então não avança.
 */
async function resolveCalendarAdvance(task: any, knownText: string | null, evidence: Record<string, unknown>): Promise<BrowserAction[]> {
  const target = String(task.requested_date ?? "");
  if (!target) return [];
  evidence.dateContext = { today: localTodayIso(), requested_date: target };
  let steps = 0;
  try {
    steps = monthStepsUntil(target);
  } catch {
    return []; // data não canônica: o seletor do calendário vai recusar do mesmo jeito
  }
  if (steps <= 0) return [];
  let text = knownText;
  if (text == null) {
    try {
      const probe = await runBrowserActions([{ action: "navigate", url: task.url }, { action: "wait", ms: 1_200 }, { action: "content" }]);
      text = String(contentResult(probe.results)?.text ?? "");
    } catch {
      text = "";
    }
  }
  if (dateVisibleInText(text, target)) return [];
  evidence.calendarNavigation = { today: localTodayIso(), target, monthsAdvanced: steps };
  await log(task.id, "info", `Hoje é ${localTodayIso()}; avançando o calendário ${steps} mês(es) até ${target}`, "browser");
  return nextMonthActions(steps);
}

export async function executeExternalTask(task: any) {
  // task pode ser reatribuída com o nome real do serviço encontrado no site.
  const id = task.id;
  let discoveryText: string | null = null;
  const evidence: Record<string, unknown> = {
    engine: "nexus-external-chromium",
    stepsTotal: Array.isArray(task.plan) ? task.plan.length : 0,
    stepsCompleted: 0,
    failedStep: null,
  };
  try {
    await applyCallback(id, { status: "running", current_action: "navegando no site do cliente" });
    await log(id, "info", `Runner externo abriu ${task.url}`, "browser");
    if (task.service) {
      // Etapa de descoberta: entra no agendamento e lê os serviços reais do site.
      const booking = firstSelector(
        (Array.isArray(task.plan) ? task.plan : []).find((step: any) => step.label === "Abrir agendamento")?.hints,
        ["Agendar horário", "Agendar", "Reservar", "Reservar cita", "Pedir cita", "Book now"],
      );
      const discover = async (withBooking: boolean) => runBrowserActions([
        { action: "navigate", url: task.url },
        { action: "wait", ms: 1_500 },
        ...(withBooking && booking ? [{ action: "click", selector: booking } as BrowserAction, { action: "wait", ms: 1_200 } as BrowserAction] : []),
        { action: "content" },
      ]);
      const page = await discover(true).catch(() => discover(false));
      const text = String(contentResult(page.results)?.text ?? "");
      discoveryText = text;
      const { match, options } = matchService(String(task.service), text);
      if (!match) {
        evidence.available_services = options;
        await applyCallback(id, {
          status: "failed",
          current_action: "serviço não encontrado no site",
          evidence,
          result: { action: task.action, reason: "service_not_found", requested_service: task.service, available_services: options },
          error: "service_not_found",
        });
        return { status: "failed" as const, error: "service_not_found" };
      }
      if (norm(match) !== norm(String(task.service))) {
        await log(id, "info", `Serviço "${task.service}" corresponde a "${match}" no site`, "match");
      }
      evidence.matched_service = match;
      task = { ...task, service: match };
    }
    if (task.requested_date) {
      // Ciência do ano: avança o calendário pelos meses necessários antes de clicar.
      const advance = await resolveCalendarAdvance(task, discoveryText, evidence).catch(() => []);
      if (advance.length) task = { ...task, calendarAdvance: advance };
    }
    const result = await runBrowserActions(task.action === "availability" ? availabilityActions(task) : bookingActions(task));
    const current = lastContent(result.results);
    evidence.url = current.url ?? result.url ?? task.url;
    evidence.title = current.title ?? result.title ?? "";
    evidence.text = current.text.slice(0, 3_500);
    evidence.stepsCompleted = Array.isArray(task.plan) ? task.plan.length : 0;
    await persistShot(id, result.results, task.action === "availability" ? "horarios" : "navegacao");

    const detected = blocker(current.text);
    if (detected) {
      evidence.blocker = detected;
      await applyCallback(id, {
        status: "needs_intervention",
        current_action: `bloqueio: ${detected}`,
        evidence,
        error: `blocked_by_${detected}`,
      });
      return { status: "needs_intervention" as const };
    }

    if (task.action === "availability") {
      const slots = [...new Set(current.text.match(TIME_RX) ?? [])];
      const dates = [...new Set(current.text.match(DATE_RX) ?? [])];
      const areaFound = slots.length > 0 || /hor[áa]rio|disponibilidade|availability|time slot/i.test(current.text);
      Object.assign(evidence, { slots, dates, availabilityAreaFound: areaFound, available: slots.length > 0, count: slots.length });
      await applyCallback(id, {
        status: areaFound ? "completed" : "failed",
        current_action: slots.length ? "horários coletados" : areaFound ? "nenhum horário disponível" : "área de horários não encontrada",
        evidence,
        result: { action: "availability", available: slots.length > 0, count: slots.length, slots, dates, url: evidence.url, reason: slots.length ? null : areaFound ? "no_availability" : "availability_area_not_found" },
        error: areaFound ? null : "availability_area_not_found",
      });
      return { status: areaFound ? "completed" as const : "failed" as const, slots };
    }

    const confirmed = CONFIRM_RX.test(current.text);
    const confirmationCode = current.text.match(CODE_RX)?.[1] ?? null;
    await applyCallback(id, confirmed ? {
      status: "completed",
      current_action: "confirmado pelo site",
      evidence: { ...evidence, confirmed: true, confirmationCode },
      result: { confirmationCode, url: evidence.url, confirmedText: current.text.match(CONFIRM_RX)?.[0] ?? null },
    } : {
      status: "needs_confirmation",
      current_action: "sem confirmação explícita do site",
      evidence,
      error: "no_explicit_confirmation",
    });
    return { status: confirmed ? "completed" as const : "needs_confirmation" as const };
  } catch (error) {
    const message = String((error as Error).message || error).slice(0, 1000);
    evidence.error = message;
    await applyCallback(id, { status: "failed", current_action: "falha no Runner externo", evidence, error: message });
    return { status: "failed" as const, error: message };
  }
}