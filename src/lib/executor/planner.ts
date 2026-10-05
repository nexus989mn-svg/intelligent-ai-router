// Nexus Executor — planner determinístico.
// Gera a sequência de passos que o runner executa no navegador real.
// Usa as dicas (hints) cadastradas no site da empresa quando existirem.

import type { PlanStep, TaskContext } from "./types";

function hintList(hints: Record<string, unknown> | undefined, key: string, fallback: string[]): string[] {
  const raw = hints?.[key];
  if (Array.isArray(raw)) return [...raw.map(String), ...fallback];
  if (typeof raw === "string" && raw.trim()) return [raw, ...fallback];
  return fallback;
}

let counter = 0;
function step(s: Omit<PlanStep, "id">): PlanStep {
  counter += 1;
  return { id: `s${counter}_${s.kind}`, ...s };
}

/** Constrói o plano para a tarefa. Determinístico — sem chamadas de IA. */
export function buildPlan(ctx: TaskContext): PlanStep[] {
  counter = 0;
  const h = ctx.hints ?? {};
  const steps: PlanStep[] = [
    step({ label: "Abrir site da empresa", kind: "goto", value: ctx.url, timeout: 45_000 }),
    step({ label: "Aguardar carregamento", kind: "wait", value: "1500" }),
    step({
      label: "Fechar avisos de cookies",
      kind: "click",
      hints: hintList(h, "cookies", ["Aceitar", "Aceitar todos", "Accept", "OK", "Concordo"]),
      optional: true,
    }),
    step({ label: "Registrar tela inicial", kind: "screenshot", value: "home" }),
  ];

  if (ctx.action === "link") {
    steps.push(step({ label: "Coletar link de agendamento", kind: "collect", value: "booking_link" }));
    return steps;
  }

  const openBooking = step({
    label: "Abrir agendamento",
    kind: "click",
    hints: hintList(h, "booking", ["Agendar", "Agendamento", "Marcar horário", "Reservar", "Book", "Book now"]),
  });

  if (ctx.action === "availability") {
    // Alguns sites não expõem um botão inicial de agendamento. O runner deve
    // continuar e descobrir o caminho em links, menus, widgets e frames.
    steps.push({ ...openBooking, optional: true });
    if (ctx.service) {
      steps.push(step({ label: `Selecionar serviço: ${ctx.service}`, kind: "select", value: ctx.service, hints: hintList(h, "service", []), optional: true }));
    }
    if (ctx.date) {
      steps.push(step({ label: `Escolher data ${ctx.date}`, kind: "choose_date", value: ctx.date }));
    }
    steps.push(step({ label: "Coletar horários disponíveis", kind: "collect", value: "slots" }));
    steps.push(step({ label: "Registrar tela de horários", kind: "screenshot", value: "slots" }));
    return steps;
  }

  if (ctx.action === "cancel" || ctx.action === "reschedule") {
    steps.push(
      step({
        label: ctx.action === "cancel" ? "Abrir cancelamento" : "Abrir reagendamento",
        kind: "click",
        hints: hintList(h, ctx.action, ctx.action === "cancel"
          ? ["Cancelar agendamento", "Cancelar", "Cancel booking"]
          : ["Reagendar", "Alterar horário", "Reschedule"]),
      }),
    );
    if (ctx.customer?.email) steps.push(step({ label: "Informar e-mail", kind: "fill", value: ctx.customer.email, hints: hintList(h, "email", ["E-mail", "Email"]) }));
    if (ctx.customer?.phone) steps.push(step({ label: "Informar telefone", kind: "fill", value: ctx.customer.phone, hints: hintList(h, "phone", ["Telefone", "Celular", "Phone"]) }));
    if (ctx.action === "reschedule") {
      if (ctx.date) steps.push(step({ label: `Escolher nova data ${ctx.date}`, kind: "choose_date", value: ctx.date }));
      if (ctx.time) steps.push(step({ label: `Escolher novo horário ${ctx.time}`, kind: "choose_time", value: ctx.time }));
    }
    steps.push(step({ label: "Confirmar", kind: "click", hints: hintList(h, "confirm", ["Confirmar", "Confirmar cancelamento", "Confirm", "Salvar"]) }));
    steps.push(step({ label: "Registrar confirmação", kind: "screenshot", value: "confirmation" }));
    steps.push(step({ label: "Coletar evidência", kind: "collect", value: "confirmation" }));
    return steps;
  }

  // action === "book"
  steps.push(openBooking);
  if (ctx.service) {
    steps.push(step({ label: `Selecionar serviço: ${ctx.service}`, kind: "select", value: ctx.service, hints: hintList(h, "service", []) }));
  }
  if (ctx.date) steps.push(step({ label: `Escolher data ${ctx.date}`, kind: "choose_date", value: ctx.date }));
  if (ctx.time) steps.push(step({ label: `Escolher horário ${ctx.time}`, kind: "choose_time", value: ctx.time }));
  if (ctx.customer?.name) steps.push(step({ label: "Informar nome", kind: "fill", value: ctx.customer.name, hints: hintList(h, "name", ["Nome", "Nome completo", "Name"]) }));
  if (ctx.customer?.phone) steps.push(step({ label: "Informar telefone", kind: "fill", value: ctx.customer.phone, hints: hintList(h, "phone", ["Telefone", "Celular", "WhatsApp", "Phone"]) }));
  if (ctx.customer?.email) steps.push(step({ label: "Informar e-mail", kind: "fill", value: ctx.customer.email, hints: hintList(h, "email", ["E-mail", "Email"]) }));
  if (ctx.customer?.notes) steps.push(step({ label: "Observações", kind: "fill", value: String(ctx.customer.notes), hints: hintList(h, "notes", ["Observações", "Observação", "Notes"]), optional: true }));
  steps.push(step({ label: "Confirmar agendamento", kind: "click", hints: hintList(h, "confirm", ["Confirmar", "Confirmar agendamento", "Finalizar", "Agendar", "Confirm"]) }));
  steps.push(step({ label: "Aguardar confirmação", kind: "wait", value: "3000" }));
  steps.push(step({ label: "Registrar confirmação", kind: "screenshot", value: "confirmation" }));
  steps.push(step({ label: "Coletar comprovante", kind: "collect", value: "confirmation" }));
  return steps;
}

/** Campos obrigatórios do cliente por ação. */
export function requiredCustomerFields(action: TaskContext["action"]): string[] {
  if (action === "book") return ["name", "phone"];
  if (action === "cancel" || action === "reschedule") return ["phone"];
  return [];
}
