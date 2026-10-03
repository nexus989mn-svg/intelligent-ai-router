// Nexus Executor Runner — execução real de agendamentos com Playwright/Chromium.
// Rodando na VPS junto ao Xvfb/VNC existente: o navegador é visível no viewer noVNC.
// Sem lógica de IA: apenas executa o plano estruturado recebido do Nexus.
import { chromium } from "playwright";
import { fetch } from "undici";

const CALLBACK = (process.env.LOVABLE_CALLBACK_URL || "").replace(/\/+$/, "");
const TOKEN = process.env.NEXUS_RUNNER_TOKEN || "";
const MAX_CONCURRENCY = Number(process.env.EXECUTOR_MAX_BROWSERS || 3);
const HEADLESS = String(process.env.EXECUTOR_HEADLESS || "false") === "true";
const LIVE_URL = process.env.EXECUTOR_LIVE_URL || "";

/** tarefas ativas: id -> { cancel: boolean } */
const active = new Map();

async function api(pathname, body) {
  if (!CALLBACK) return null;
  try {
    const res = await fetch(`${CALLBACK}/api/public/executor/${pathname}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

const sendStatus = (id, patch) => api(`tasks/${id}/callback`, patch);
const sendLog = (id, level, message, action, metadata) =>
  api(`tasks/${id}/logs`, { level, message: String(message).slice(0, 4000), action, metadata });
const sendShot = (id, label, buf) =>
  api(`tasks/${id}/screenshot`, { label, data_base64: buf.toString("base64") });

function isCancelled(id) {
  return active.get(id)?.cancel === true;
}

// ─────────────────────────── resolução de elementos ───────────────────────────

const escapeRx = (s) =>
  String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function allFrames(page) {
  return [page, ...page.frames()];
}

async function firstVisible(scope, locators) {
  for (const loc of locators) {
    try {
      const n = await loc.count();

      for (let i = 0; i < Math.min(n, 10); i++) {
        const el = loc.nth(i);

        if (await el.isVisible().catch(() => false)) {
          return el;
        }
      }
    } catch {}
  }

  return null;
}

function candidatesForScope(scope, hints = []) {
  const out = [];
  const seen = new Set();

  const add = (locator) => {
    if (!locator) return;

    try {
      const key = String(locator);
      if (seen.has(key)) return;

      seen.add(key);
      out.push(locator);
    } catch {
      out.push(locator);
    }
  };

  for (const raw of hints) {
    const h = String(raw ?? "").trim();
    if (!h) continue;

    if (
      /^[.#\[]/.test(h) ||
      /^[a-z][a-z0-9_-]*(?:\[[^\]]+\])?/i.test(h) ||
      h.startsWith("//") ||
      h.startsWith("(")
    ) {
      try {
        add(scope.locator(h));
      } catch {}
    }

    const rx = new RegExp(escapeRx(h), "i");

    add(scope.locator(`[aria-label="${h}"]`));
    add(scope.locator(`[title="${h}"]`));
    add(scope.locator(`[placeholder="${h}"]`));
    add(scope.locator(`[name="${h}"]`));
    add(scope.locator(`[id="${h}"]`));

    add(scope.locator(`[aria-label*="${h}" i]`));
    add(scope.locator(`[title*="${h}" i]`));
    add(scope.locator(`[placeholder*="${h}" i]`));
    add(scope.locator(`[name*="${h}" i]`));

    add(scope.locator(`[data-testid="${h}"]`));
    add(scope.locator(`[data-test="${h}"]`));
    add(scope.locator(`[data-cy="${h}"]`));
    add(scope.locator(`[data-value="${h}"]`));
    add(scope.locator(`[data-date="${h}"]`));
    add(scope.locator(`[data-time="${h}"]`));

    try {
      add(scope.getByLabel(rx));
    } catch {}

    try {
      add(scope.getByPlaceholder(rx));
    } catch {}

    add(scope.getByRole("button", { name: rx }));
    add(scope.getByRole("link", { name: rx }));
    add(scope.getByRole("checkbox", { name: rx }));
    add(scope.getByRole("radio", { name: rx }));
    add(scope.getByRole("option", { name: rx }));
    add(scope.getByRole("combobox", { name: rx }));
    add(scope.getByRole("textbox", { name: rx }));
    add(scope.getByRole("gridcell", { name: rx }));
    add(scope.getByRole("menuitem", { name: rx }));
    add(scope.getByRole("tab", { name: rx }));

    add(scope.getByText(rx, { exact: false }));

    add(
      scope.locator(
        [
          "button",
          "a",
          "[role='button']",
          "[role='link']",
          "[role='option']",
          "[role='menuitem']",
          "[role='tab']",
          "[role='checkbox']",
          "[role='radio']",
          "[role='gridcell']",
          "[onclick]",
          "[tabindex='0']"
        ].join(", ")
      ).filter({ hasText: rx })
    );
  }

  return out;
}

async function resolveVisible(page, hints = []) {
  for (const scope of allFrames(page)) {
    try {
      const found = await firstVisible(
        scope,
        candidatesForScope(scope, hints)
      );

      if (found) {
        return {
          element: found,
          frame: scope,
        };
      }
    } catch {}
  }

  return null;
}

async function resolveText(page, values = []) {
  const hints = [
    ...new Set(
      values
        .map((v) => String(v ?? "").trim())
        .filter(Boolean)
    ),
  ];

  if (!hints.length) return null;

  return resolveVisible(page, hints);
}

async function detectBlocker(page) {
  const html = (await page.content().catch(() => "")).toLowerCase();
  if (/recaptcha|hcaptcha|cf-turnstile|g-recaptcha/.test(html)) return "captcha";
  if (/(two[- ]factor|c[óo]digo de verifica|verification code|otp)/.test(html)) return "mfa";
  if (/(acesso negado|access denied|forbidden|403)/.test(html)) return "blocked";
  const pwd = await page.locator('input[type="password"]').count().catch(() => 0);
  if (pwd > 0) return "login";
  return null;
}

async function dismissOverlays(page) {
  const words = ["aceitar", "aceito", "concordo", "accept", "ok, entendi", "fechar", "close", "continuar"];

  for (const w of words) {
    const resolved = await resolveVisible(page, [w]);
    const btn = resolved?.element;

    if (btn) {
      await btn.click({ timeout: 2500 }).catch(async () => {
        await btn.click({ timeout: 2500, force: true }).catch(() => null);
      });
      await page.waitForTimeout(300);
    }
  }
}

const CONFIRM_RX = /(agendamento (confirmado|realizado)|confirmado|confirmed|sucesso|success|obrigado|thank you|reserva confirmada)/i;
const CODE_RX = /(?:protocolo|c[óo]digo|code|reserva|booking)[^\w]{0,12}([A-Z0-9-]{4,20})/i;

// ─────────────────────────────── execução ────────────────────────────────────

async function runStep(page, step, task, evidence) {
  const timeout = step.timeout ?? 15000;
  const hints = step.hints ?? [];
  const value = String(step.value ?? "").trim();

  async function clickResolved(values = []) {
    const wanted = [...new Set(
      values
        .map((v) => String(v ?? "").trim())
        .filter(Boolean)
    )];

    if (!wanted.length) return false;

    const resolved = await resolveVisible(page, wanted);
    const el = resolved?.element;

    if (!el) return false;

    await el.scrollIntoViewIfNeeded().catch(() => null);
    await el.click({ timeout }).catch(async () => {
      await el.click({ timeout, force: true });
    });

    await page.waitForTimeout(300);
    return true;
  }

  async function fillResolved(values = []) {
    const wanted = [...new Set(
      values
        .map((v) => String(v ?? "").trim())
        .filter(Boolean)
    )];

    if (!wanted.length) return false;

    const resolved = await resolveVisible(page, wanted);
    let el = resolved?.element;

    /*
     * Fallback específico para campos de formulário.
     * Primeiro tenta encontrar o campo pelo texto/label próximo.
     */
    if (!el) {
      for (const wantedValue of wanted) {
        const rx = new RegExp(escapeRx(wantedValue), "i");

        const resolvedField = await resolveVisible(page, [
          `input[aria-label*="${wantedValue}" i]`,
          `input[placeholder*="${wantedValue}" i]`,
          `input[name*="${wantedValue}" i]`,
          `input[id*="${wantedValue}" i]`,
          wantedValue,
        ]);

        const field = resolvedField?.element;

        if (field) {
          el = field;
          break;
        }
      }
    }

    if (!el) return false;

    await el.scrollIntoViewIfNeeded().catch(() => null);
    await el.fill(value, { timeout });
    return true;
  }

  async function chooseCustomValue(target, extraHints = []) {
    const values = [
      target,
      ...extraHints,
    ]
      .map((v) => String(v ?? "").trim())
      .filter(Boolean);

    if (!values.length) return false;

    /*
     * 1. Tenta exatamente o elemento que representa o valor.
     */
    if (await clickResolved(values)) {
      return true;
    }

    /*
     * 2. Alguns componentes usam aria-label/title/data-value.
     */
    for (const v of values) {
      const resolved = await resolveVisible(page, [v]);
      const el = resolved?.element;

      if (el) {
        await el.scrollIntoViewIfNeeded().catch(() => null);
        await el.click({ timeout }).catch(async () => {
          await el.click({ timeout, force: true });
        });
        await page.waitForTimeout(300);
        return true;
      }
    }

    return false;
  }

  async function chooseDate(date) {
    const normalized = String(date).trim();

    /*
     * Tenta formatos equivalentes:
     * 03/10/2026
     * 2026-10-03
     * 03-10-2026
     */
    const variants = [normalized];

    const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      variants.push(`${m[3]}/${m[2]}/${m[1]}`);
      variants.push(`${m[3]}-${m[2]}-${m[1]}`);
    }

    const br = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (br) {
      variants.push(`${br[3]}-${br[2]}-${br[1]}`);
      variants.push(`${br[1]}-${br[2]}-${br[3]}`);
    }

    /*
     * Input nativo de data.
     */
    const dateResolved = await resolveVisible(page, [
      'input[type="date"]',
      'input[name*="date" i]',
      'input[id*="date" i]',
      'input[placeholder*="data" i]',
      "data",
      "date",
    ]);
    const dateInput = dateResolved?.element;

    if (dateInput) {
      for (const v of variants) {
        try {
          await dateInput.fill(v, { timeout });
          return true;
        } catch {}
      }
    }

    /*
     * Calendários customizados.
     */
    return await chooseCustomValue(variants[0], [
      ...variants,
      ...hints,
    ]);
  }

  async function chooseTime(time) {
    const normalized = String(time).trim();

    const variants = [normalized];

    /*
     * Aceita 14:30 e tenta também 14h30.
     */
    const m = normalized.match(/^(\d{1,2}):(\d{2})$/);
    if (m) {
      variants.push(`${m[1]}h${m[2]}`);
    }

    const timeResolved = await resolveVisible(page, [
      'input[type="time"]',
      'input[name*="time" i]',
      'input[id*="time" i]',
      'input[placeholder*="horário" i]',
      'input[placeholder*="hora" i]',
      "horário",
      "hora",
      "time",
    ]);
    const timeInput = timeResolved?.element;

    if (timeInput) {
      for (const v of variants) {
        try {
          await timeInput.fill(v, { timeout });
          return true;
        } catch {}
      }
    }

    return await chooseCustomValue(normalized, [
      ...variants,
      ...hints,
    ]);
  }

  async function chooseService(service) {
    /*
     * Primeiro tenta select nativo.
     */
    const selectResolved = await resolveVisible(page, [
      "select",
      ...hints,
    ]);
    const select = selectResolved?.element;

    if (select) {
      try {
        await select.selectOption({ label: service });
        return true;
      } catch {}

      try {
        await select.selectOption({ value: service });
        return true;
      } catch {}
    }

    /*
     * Depois procura combobox/listbox/custom dropdown.
     */
    const opened = await clickResolved([
      ...hints,
      "Serviço",
      "Selecionar serviço",
      "Escolha o serviço",
      "Service",
    ]);

    if (opened) {
      await page.waitForTimeout(400);

      if (await chooseCustomValue(service, hints)) {
        return true;
      }
    }

    /*
     * Último recurso: o próprio serviço pode estar visível.
     */
    return await chooseCustomValue(service, hints);
  }

  switch (step.kind) {
    case "goto": {
      await page.goto(step.value || task.url, {
        waitUntil: "domcontentloaded",
        timeout: 45000,
      });

      await page.waitForTimeout(500);
      await dismissOverlays(page);
      return true;
    }

    case "wait": {
      const ms = Number(step.value) || timeout;
      await page.waitForTimeout(Math.min(ms, 10000));
      return true;
    }

    case "screenshot": {
      const buf = await page.screenshot({ type: "png" });
      await sendShot(task.id, step.label || step.id, buf);
      return true;
    }

    case "fill": {
      return await fillResolved(hints);
    }

    case "select": {
      return await chooseService(value);
    }

    case "choose_date": {
      /*
       * Abre primeiro o campo/calendário caso exista.
       */
      const dateFieldResolved = await resolveVisible(page, [
        'input[type="date"]',
        'input[name*="date" i]',
        'input[id*="date" i]',
        "data",
        "date",
      ]);
      const dateField = dateFieldResolved?.element;

      if (dateField) {
        try {
          await dateField.click({ timeout: 3000 });
        } catch {}
      }

      await page.waitForTimeout(250);

      return await chooseDate(value);
    }

    case "choose_time": {
      const timeFieldResolved = await resolveVisible(page, [
        'input[type="time"]',
        'input[name*="time" i]',
        'input[id*="time" i]',
        "horário",
        "hora",
        "time",
      ]);
      const timeField = timeFieldResolved?.element;

      if (timeField) {
        try {
          await timeField.click({ timeout: 3000 });
        } catch {}
      }

      await page.waitForTimeout(250);

      return await chooseTime(value);
    }

    case "click": {
      const wanted = value
        ? [value, ...hints]
        : hints;

      return await clickResolved(wanted);
    }

    case "collect": {
      const text = (
        await page.locator("body").innerText().catch(() => "")
      ).slice(0, 8000);

      evidence.url = page.url();
      evidence.title = await page.title().catch(() => "");
      evidence.text = text.slice(0, 2500);

      const slots = Array.from(
        text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)
      ).map((m) => m[0]);

      if (slots.length) {
        evidence.slots = Array.from(new Set(slots)).slice(0, 60);
      }

      const code = text.match(CODE_RX);

      if (code) {
        evidence.confirmationCode = code[1];
      }

      if (CONFIRM_RX.test(text)) {
        evidence.confirmed = true;
      }

      return true;
    }

    default:
      return false;
  }
}

export async function executeTask(task) {
  const id = task.id;
  if (active.has(id)) return;
  active.set(id, { cancel: false });

  const evidence = { stepsTotal: (task.plan || []).length, stepsCompleted: 0 };
  let browser = null;
  try {
    await sendStatus(id, { status: "running", current_action: "abrindo navegador", live_url: LIVE_URL || undefined });
    await sendLog(id, "info", `Abrindo Chromium para ${task.url}`, "browser");

    browser = await chromium.launch({
      headless: HEADLESS,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--start-maximized"],
    });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    const page = await context.newPage();

    for (const step of task.plan || []) {
      if (isCancelled(id)) throw new Error("cancelled_by_operator");
      await sendStatus(id, { status: "running", current_action: step.label, current_url: page.url() });
      await sendLog(id, "info", `Passo: ${step.label}`, step.kind);

      const ok = await runStep(page, step, task, evidence).catch(async (e) => {
        await sendLog(id, "warn", `Erro no passo ${step.id}: ${e.message}`, step.kind);
        return false;
      });

      if (ok) {
        evidence.stepsCompleted += 1;
      } else if (!step.optional) {
        const blocker = await detectBlocker(page);
        const buf = await page.screenshot({ type: "png" }).catch(() => null);
        if (buf) await sendShot(id, `bloqueio-${step.id}`, buf);
        evidence.failedStep = step.id;
        evidence.url = page.url();
        evidence.blocker = blocker;
        if (blocker) {
          await sendLog(id, "warn", `Interrompido com segurança: ${blocker}`, "blocker");
          await sendStatus(id, {
            status: "needs_intervention",
            current_action: `bloqueio: ${blocker}`,
            evidence,
            error: `blocked_by_${blocker}`,
          });
          return;
        }
        await sendStatus(id, {
          status: "failed",
          current_action: `falha em: ${step.label}`,
          evidence,
          error: `step_failed:${step.id}`,
        });
        return;
      }
    }

    const finalShot = await page.screenshot({ type: "png" }).catch(() => null);
    if (finalShot) await sendShot(id, "final", finalShot);

    const bodyText = (await page.locator("body").innerText().catch(() => "")).slice(0, 8000);
    evidence.url = page.url();
    evidence.title = await page.title().catch(() => "");

    if (task.action === "availability") {
      await sendStatus(id, {
        status: evidence.slots?.length ? "completed" : "needs_intervention",
        current_action: "horários coletados",
        evidence,
        result: { slots: evidence.slots ?? [] },
      });
      return;
    }

    const confirmed = evidence.confirmed === true || CONFIRM_RX.test(bodyText);
    if (confirmed) {
      await sendStatus(id, {
        status: "completed",
        current_action: "confirmado pelo site",
        evidence: { ...evidence, confirmed: true },
        result: {
          confirmationCode: evidence.confirmationCode ?? null,
          url: evidence.url,
          confirmedText: bodyText.match(CONFIRM_RX)?.[0] ?? null,
        },
      });
    } else {
      // Nunca declarar sucesso sem confirmação real do site.
      await sendStatus(id, {
        status: "needs_confirmation",
        current_action: "sem confirmação explícita do site",
        evidence,
        error: "no_explicit_confirmation",
      });
    }
  } catch (e) {
    const cancelled = /cancelled_by_operator/.test(String(e?.message));
    await sendStatus(id, {
      status: cancelled ? "cancelled" : "failed",
      current_action: cancelled ? "cancelado" : "erro de execução",
      evidence,
      error: String(e?.message || e).slice(0, 500),
    });
  } finally {
    await browser?.close().catch(() => null);
    active.delete(id);
  }
}

export function cancelTask(id) {
  const entry = active.get(id);
  if (!entry) return false;
  entry.cancel = true;
  return true;
}

export function executorStatus() {
  return { active: Array.from(active.keys()), capacity: MAX_CONCURRENCY, headless: HEADLESS };
}

export function canAccept() {
  return active.size < MAX_CONCURRENCY;
}

/** Modo pull: pergunta ao Nexus se há tarefas na fila. */
export function startPolling(logger) {
  if (!CALLBACK) return;
  const tick = async () => {
    if (!canAccept()) return;
    const data = await api("claim", { limit: MAX_CONCURRENCY - active.size });
    for (const task of data?.tasks ?? []) {
      logger?.info?.(`executor: tarefa reivindicada ${task.id}`);
      executeTask(task).catch((e) => logger?.error?.(String(e)));
    }
  };
  setInterval(() => { tick().catch(() => null); }, 5000);
}
