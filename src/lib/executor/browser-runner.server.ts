import { chromium as playwrightChromium, type Browser, type BrowserContext, type Page } from "playwright";
import bundledChromium from "@sparticuz/chromium";

const chromiumBrowser = playwrightChromium;
import { log, saveScreenshotBytes } from "./api.server";
import type { PlanStep, TaskContext } from "./types";

export interface BrowserRunOutcome {
  status:
    | "completed"
    | "needs_confirmation"
    | "needs_intervention"
    | "needs_customer"
    | "failed";
  current_action: string;
  evidence: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string | null;
}

interface RunnerTask {
  id: string;
  plan: PlanStep[];
  context: TaskContext;
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hintRegex(hints: string[]) {
  return hints
    .filter(Boolean)
    .map((h) => escapeRegex(h))
    .join("|");
}

async function findTarget(page: Page, step: PlanStep) {
  const hints = step.hints?.filter(Boolean) ?? [];

  if (!hints.length) {
    return page.getByText(step.label, { exact: false }).first();
  }

  const rx = new RegExp(hintRegex(hints), "i");

  const candidates = [
    page.getByRole("button", { name: rx }).first(),
    page.getByRole("link", { name: rx }).first(),
    page.getByLabel(rx).first(),
    page.getByPlaceholder(rx).first(),
    page.getByText(rx).first(),
  ];

  for (const candidate of candidates) {
    try {
      if (await candidate.count()) return candidate;
    } catch {
      // tenta o próximo resolvedor
    }
  }

  return page.getByText(rx).first();
}

async function screenshot(
  taskId: string,
  page: Page,
  label: string,
): Promise<string | null> {
  try {
    const bytes = await page.screenshot({
      type: "png",
      fullPage: false,
    });

    await saveScreenshotBytes(
      taskId,
      label,
      new Uint8Array(bytes),
      "image/png",
    );

    return `executor:${label}`;
  } catch (error) {
    await log(
      taskId,
      "warn",
      `Falha ao capturar screenshot ${label}: ${
        error instanceof Error ? error.message : String(error)
      }`,
      "screenshot",
    );

    return null;
  }
}

async function waitForNavigationIfNeeded(page: Page, action: () => Promise<void>) {
  await Promise.race([
    action(),
    page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {}),
  ]);
}

async function executeClick(page: Page, step: PlanStep) {
  const target = await findTarget(page, step);

  if (!(await target.count())) {
    throw new Error(`Elemento não encontrado: ${step.label}`);
  }

  await target.scrollIntoViewIfNeeded().catch(() => {});
  await target.click({ timeout: step.timeout ?? 15_000 });
}

async function executeFill(page: Page, step: PlanStep) {
  const target = await findTarget(page, step);

  if (!(await target.count())) {
    throw new Error(`Campo não encontrado: ${step.label}`);
  }

  await target.fill(String(step.value ?? ""), {
    timeout: step.timeout ?? 15_000,
  });
}

async function executeSelect(page: Page, step: PlanStep) {
  const value = String(step.value ?? "");
  const target = await findTarget(page, step);

  if (!(await target.count())) {
    throw new Error(`Campo de seleção não encontrado: ${step.label}`);
  }

  try {
    await target.selectOption({ label: value });
    return;
  } catch {
    try {
      await target.selectOption(value);
      return;
    } catch {
      await target.click({ timeout: step.timeout ?? 15_000 });
    }
  }

  const option = page.getByRole("option", {
    name: new RegExp(`^${escapeRegex(value)}$`, "i"),
  }).first();

  if (await option.count()) {
    await option.click();
    return;
  }

  const text = page.getByText(
    new RegExp(`^${escapeRegex(value)}$`, "i"),
  ).first();

  if (!(await text.count())) {
    throw new Error(`Opção não encontrada: ${value}`);
  }

  await text.click();
}

async function executeDate(page: Page, step: PlanStep) {
  const value = String(step.value ?? "");

  const target = await findTarget(page, {
    ...step,
    hints: [
      ...(step.hints ?? []),
      "Data",
      "Date",
    ],
  });

  if (await target.count()) {
    try {
      await target.fill(value);
      return;
    } catch {
      await target.click().catch(() => {});
    }
  }

  const exact = page.getByText(
    new RegExp(`^${escapeRegex(value)}$`, "i"),
  ).first();

  if (await exact.count()) {
    await exact.click();
    return;
  }

  throw new Error(`Data não encontrada: ${value}`);
}

async function executeTime(page: Page, step: PlanStep) {
  const value = String(step.value ?? "");

  const target = await findTarget(page, {
    ...step,
    hints: [
      ...(step.hints ?? []),
      "Hora",
      "Horário",
      "Time",
    ],
  });

  if (await target.count()) {
    try {
      await target.fill(value);
      return;
    } catch {
      await target.click().catch(() => {});
    }
  }

  const exact = page.getByText(
    new RegExp(`^${escapeRegex(value)}$`, "i"),
  ).first();

  if (await exact.count()) {
    await exact.click();
    return;
  }

  throw new Error(`Horário não encontrado: ${value}`);
}

function collectPageEvidence(page: Page) {
  return page.evaluate(() => ({
    url: location.href,
    title: document.title,
    text: document.body?.innerText?.slice(0, 20_000) ?? "",
  }));
}

function confirmationDetected(text: string) {
  return /(agendamento\s+(confirmado|realizado)|hor[áa]rio\s+confirmado|reserva\s+confirmada|confirmado\s+com\s+sucesso|booking\s+confirmed|confirmed|sucesso|obrigado\s+pelo\s+agendamento|thank\s+you\s+for\s+booking)/i.test(
    text,
  );
}

function confirmationCode(text: string) {
  return (
    text.match(
      /(?:protocolo|c[óo]digo|code|reserva|booking)[^\w]{0,12}([A-Z0-9-]{4,20})/i,
    )?.[1] ?? null
  );
}


async function collectAvailabilityEvidence(page: Page) {
  return await page.evaluate(() => {
    const SLOT_RX = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g;

    const monthMap: Record<string, string> = {
      janeiro: "01",
      fevereiro: "02",
      marco: "03",
      março: "03",
      abril: "04",
      maio: "05",
      junho: "06",
      julho: "07",
      agosto: "08",
      setembro: "09",
      outubro: "10",
      novembro: "11",
      dezembro: "12",
    };

    const normalizeDate = (value: string): string | null => {
      const v = String(value || "").trim();

      let m = v.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
      if (m) return `${m[3]}-${m[2]}-${m[1]}`;

      m = v.match(/\b(\d{2})-(\d{2})-(\d{4})\b/);
      if (m) return `${m[3]}-${m[2]}-${m[1]}`;

      m = v.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
      if (m) return `${m[1]}-${m[2]}-${m[3]}`;

      return null;
    };

    const extractDates = (text: string): string[] => {
      const dates = new Set<string>();

      for (const m of String(text || "").matchAll(
        /\b\d{2}\/\d{2}\/\d{4}\b|\b\d{2}-\d{2}-\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/g
      )) {
        const d = normalizeDate(m[0]);
        if (d) dates.add(d);
      }

      const normalized = String(text || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

      for (const m of normalized.matchAll(
        /\b(\d{1,2})\s*(?:de\s*)?([a-z]+)\s*(?:de\s*)?(\d{4})\b/g
      )) {
        const month = monthMap[m[2]];
        if (month) {
          dates.add(
            `${m[3]}-${month}-${String(m[1]).padStart(2, "0")}`
          );
        }
      }

      return [...dates].slice(0, 31);
    };

    const bodyText = document.body?.innerText || "";

    const elements = Array.from(
      document.querySelectorAll(
        "body *,input[type='date'],[data-date],[aria-selected='true'],[aria-current='date']"
      )
    );

    const dateElements: Array<{
      element: Element;
      date: string;
    }> = [];

    const textParts: string[] = [bodyText];

    for (const el of elements) {
      const attrs = [
        el.getAttribute("aria-label"),
        el.getAttribute("title"),
        el.getAttribute("data-date"),
        el.getAttribute("data-time"),
        el.getAttribute("data-value"),
        el.getAttribute("value"),
        (el as HTMLInputElement).value,
      ]
        .filter(Boolean)
        .join(" ");

      const text = `${el.textContent || ""} ${attrs}`
        .replace(/\s+/g, " ")
        .trim();

      if (!text) continue;

      textParts.push(text);

      for (const date of extractDates(text)) {
        dateElements.push({
          element: el,
          date,
        });
      }
    }

    const fullText = textParts.join("\n");

    const times = [
      ...new Set(
        Array.from(fullText.matchAll(SLOT_RX)).map((m) => m[0])
      ),
    ].slice(0, 100);

    let selectedDate: string | null = null;

    for (const selector of [
      "input[type='date']",
      "[aria-selected='true']",
      "[aria-current='date']",
      "[data-date]",
    ]) {
      for (const el of Array.from(
        document.querySelectorAll(selector)
      )) {
        const values = [
          el.getAttribute("data-date"),
          el.getAttribute("aria-label"),
          el.getAttribute("title"),
          el.getAttribute("value"),
          (el as HTMLInputElement).value,
          el.textContent || "",
        ].filter(Boolean);

        for (const value of values) {
          const dates = extractDates(String(value));
          if (dates.length) {
            selectedDate = dates[0];
            break;
          }
        }

        if (selectedDate) break;
      }

      if (selectedDate) break;
    }

    const dates = [
      ...new Set([
        ...extractDates(bodyText),
        ...dateElements.map((x) => x.date),
      ]),
    ].slice(0, 31);

    const availability: Array<{
      date: string | null;
      times: string[];
    }> = [];

    const add = (
      date: string | null,
      foundTimes: string[]
    ) => {
      const clean = [...new Set(foundTimes)].slice(0, 60);
      if (!clean.length) return;

      const existing = availability.find(
        (item) => item.date === date
      );

      if (existing) {
        existing.times = [
          ...new Set([...existing.times, ...clean]),
        ].slice(0, 60);
      } else {
        availability.push({
          date,
          times: clean,
        });
      }
    };

    for (const item of dateElements) {
      const containers = [
        item.element,
        item.element.parentElement,
        item.element.parentElement?.parentElement,
        item.element.closest(
          "[role='gridcell'],article,li,section,div"
        ),
      ].filter(Boolean) as Element[];

      const localTimes: string[] = [];

      for (const container of containers) {
        localTimes.push(
          ...Array.from(
            (container.textContent || "").matchAll(SLOT_RX)
          ).map((m) => m[0])
        );
      }

      add(item.date, localTimes);
    }

    if (selectedDate && times.length) {
      add(selectedDate, times);
    }

    if (!selectedDate && dates.length === 1 && times.length) {
      selectedDate = dates[0];
      add(selectedDate, times);
    }

    return {
      url: location.href,
      title: document.title,
      text: bodyText.slice(0, 20_000),
      dates,
      selectedDate,
      times,
      availability,
    };
  });
}

export async function runBrowserTask(
  task: RunnerTask,
): Promise<BrowserRunOutcome> {
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;

  const evidence: Record<string, unknown> = {
    engine: "playwright",
    stepsCompleted: 0,
    stepsTotal: task.plan.length,
    failedStep: null,
  };

  try {
    await log(
      task.id,
      "info",
      `Runner de navegador iniciando (${task.plan.length} etapas)`,
      "browser_start",
    );

    browser = await chromiumBrowser.launch({
      executablePath: await bundledChromium.executablePath(),
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
      ],
      headless: true,
    });

    if (!browser) throw new Error("Chromium não iniciou");

    context = await browser.newContext({
      viewport: {
        width: 1280,
        height: 800,
      },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36",
    });

    const page = await context.newPage();

    for (let index = 0; index < task.plan.length; index++) {
      const step = task.plan[index];

      evidence.currentStep = index + 1;
      evidence.failedStep = null;

      await log(
        task.id,
        "info",
        `Etapa ${index + 1}/${task.plan.length}: ${step.label}`,
        step.kind,
      );

      try {
        switch (step.kind) {
          case "goto":
            await page.goto(String(step.value ?? task.context.url), {
              waitUntil: "domcontentloaded",
              timeout: step.timeout ?? 45_000,
            });
            break;

          case "wait":
            await page.waitForTimeout(Number(step.value ?? 1000));
            break;

          case "click":
            await waitForNavigationIfNeeded(page, () =>
              executeClick(page, step),
            );
            break;

          case "fill":
            await executeFill(page, step);
            break;

          case "select":
            await executeSelect(page, step);
            break;

          case "choose_date":
            await executeDate(page, step);
            break;

          case "choose_time":
            await executeTime(page, step);
            break;

          case "screenshot":
            await screenshot(
              task.id,
              page,
              String(step.value ?? `step-${index + 1}`),
            );
            break;

          case "collect": {
            if (step.value === "slots") {
              const collected = await collectAvailabilityEvidence(page);

              evidence.url = collected.url;
              evidence.title = collected.title;
              evidence.text = collected.text;

              evidence.dates = collected.dates;
              evidence.selectedDate = collected.selectedDate;
              evidence.slots = collected.times;
              evidence.availability = collected.availability;

              await log(
                task.id,
                "info",
                `${collected.times.length} horário(s) e ${collected.dates.length} data(s) encontrados`,
                "collect",
                {
                  dates: collected.dates,
                  selectedDate: collected.selectedDate,
                  slots: collected.times,
                  availability: collected.availability,
                },
              );

              if (!collected.times.length) {
                throw new Error(
                  "Nenhum horário encontrado na página.",
                );
              }

              break;
            }

            const collected = await collectPageEvidence(page);

            evidence.url = collected.url;
            evidence.title = collected.title;
            evidence.text = collected.text;

            if (step.value === "confirmation") {
              const confirmed = confirmationDetected(collected.text);
              const code = confirmationCode(collected.text);

              evidence.confirmed = confirmed;
              evidence.confirmationCode = code;

              if (!confirmed) {
                throw new Error(
                  "A página não apresentou confirmação explícita.",
                );
              }
            }

            break;
          }

          default:
            throw new Error(`Tipo de etapa não suportado: ${step.kind}`);
        }

        evidence.stepsCompleted = index + 1;

        await log(
          task.id,
          "info",
          `Etapa concluída: ${step.label}`,
          "step_complete",
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);

        evidence.failedStep = step.id;
        evidence.failedStepLabel = step.label;
        evidence.stepsCompleted = index;

        await screenshot(
          task.id,
          page,
          `erro-${index + 1}`,
        );

        await log(
          task.id,
          step.optional ? "warn" : "error",
          `Etapa ${step.label} falhou: ${message}`,
          "step_failed",
        );

        if (step.optional) continue;

        const current = await collectPageEvidence(page).catch(() => ({
          url: page.url(),
          title: "",
          text: "",
        }));

        evidence.url = current.url;
        evidence.title = current.title;
        evidence.text = current.text;

        return {
          status:
            /captcha|recaptcha|hcaptcha|turnstile/i.test(
              current.text,
            )
              ? "needs_intervention"
              : step.kind === "collect" &&
                  step.value === "confirmation"
                ? "needs_confirmation"
                : "needs_intervention",
          current_action: step.label,
          evidence,
          error: message,
        };
      }
    }

    const finalEvidence = await collectPageEvidence(page);

    evidence.url = finalEvidence.url;
    evidence.title = finalEvidence.title;
    evidence.text = finalEvidence.text;

    const confirmed = confirmationDetected(finalEvidence.text);
    const code = confirmationCode(finalEvidence.text);

    if (task.context.action === "book" && !confirmed) {
      await log(
        task.id,
        "warn",
        "Fluxo terminou, mas não houve confirmação explícita.",
        "confirmation",
      );

      return {
        status: "needs_confirmation",
        current_action: "aguardando confirmação explícita do site",
        evidence: {
          ...evidence,
          confirmed: false,
          confirmationCode: code,
        },
        error: "no_explicit_confirmation",
      };
    }

    await log(
      task.id,
      "info",
      "Runner concluiu todas as etapas",
      "browser_complete",
    );

    return {
      status: "completed",
      current_action: "execução concluída",
      evidence: {
        ...evidence,
        confirmed,
        confirmationCode: code,
      },
      result: {
        url: finalEvidence.url,
        title: finalEvidence.title,
        confirmationCode: code,
      },
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    await log(
      task.id,
      "error",
      `Runner de navegador falhou: ${message}`,
      "browser_error",
    );

    return {
      status: "failed",
      current_action: "falha ao iniciar/executar navegador",
      evidence,
      error: message.slice(0, 1000),
    };
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}
