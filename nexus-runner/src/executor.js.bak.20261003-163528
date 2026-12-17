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

async function firstVisible(page, locators) {
  for (const loc of locators) {
    try {
      const n = await loc.count();
      for (let i = 0; i < Math.min(n, 5); i++) {
        const el = loc.nth(i);
        if (await el.isVisible().catch(() => false)) return el;
      }
    } catch { /* seletor inválido — tenta o próximo */ }
  }
  return null;
}

function candidatesFor(page, hints = []) {
  const out = [];
  for (const h of hints) {
    if (!h) continue;
    if (/^[.#\[]/.test(h) || /^[a-z]+\[/i.test(h)) { out.push(page.locator(h)); continue; }
    const rx = new RegExp(escapeRx(h), "i");
    out.push(page.getByRole("button", { name: rx }));
    out.push(page.getByRole("link", { name: rx }));
    out.push(page.getByLabel(rx));
    out.push(page.getByPlaceholder(rx));
    out.push(page.getByText(rx, { exact: false }));
  }
  return out;
}

const escapeRx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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
    const btn = await firstVisible(page, [page.getByRole("button", { name: new RegExp(escapeRx(w), "i") })]);
    if (btn) { await btn.click({ timeout: 2500 }).catch(() => null); await page.waitForTimeout(300); }
  }
}

const CONFIRM_RX = /(agendamento (confirmado|realizado)|confirmado|confirmed|sucesso|success|obrigado|thank you|reserva confirmada)/i;
const CODE_RX = /(?:protocolo|c[óo]digo|code|reserva|booking)[^\w]{0,12}([A-Z0-9-]{4,20})/i;

// ─────────────────────────────── execução ────────────────────────────────────

async function runStep(page, step, task, evidence) {
  const timeout = step.timeout ?? 15000;
  const hints = step.hints ?? [];

  switch (step.kind) {
    case "goto": {
      await page.goto(step.value || task.url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await dismissOverlays(page);
      return true;
    }
    case "wait": {
      await page.waitForTimeout(Math.min(timeout, 8000));
      return true;
    }
    case "screenshot": {
      const buf = await page.screenshot({ type: "png" });
      await sendShot(task.id, step.label || step.id, buf);
      return true;
    }
    case "fill": {
      const el = await firstVisible(page, candidatesFor(page, hints));
      if (!el) return false;
      await el.fill(String(step.value ?? ""), { timeout });
      return true;
    }
    case "select": {
      const el = await firstVisible(page, [
        ...hints.map((h) => page.locator(`select:near(:text("${h}"))`)),
        page.locator("select"),
      ]);
      if (el) {
        const ok = await el.selectOption({ label: String(step.value ?? "") }).then(() => true).catch(() => false);
        if (ok) return true;
      }
      const clickable = await firstVisible(page, candidatesFor(page, [step.value, ...hints].filter(Boolean)));
      if (!clickable) return false;
      await clickable.click({ timeout });
      return true;
    }
    case "click":
    case "choose_date":
    case "choose_time": {
      const wanted = step.value ? [step.value, ...hints] : hints;
      const el = await firstVisible(page, candidatesFor(page, wanted));
      if (!el) return false;
      await el.click({ timeout });
      await page.waitForLoadState("domcontentloaded", { timeout: 10000 }).catch(() => null);
      await dismissOverlays(page);
      return true;
    }
    case "collect": {
      const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 6000);
      evidence.url = page.url();
      evidence.title = await page.title().catch(() => "");
      evidence.text = text.slice(0, 2500);
      const slots = Array.from(text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)).map((m) => m[0]);
      if (slots.length) evidence.slots = Array.from(new Set(slots)).slice(0, 60);
      const code = text.match(CODE_RX);
      if (code) evidence.confirmationCode = code[1];
      if (CONFIRM_RX.test(text)) evidence.confirmed = true;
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
