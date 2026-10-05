// Nexus Executor Runner — execução real de agendamentos com Playwright/Chromium.
// Rodando na VPS junto ao Xvfb/VNC existente: o navegador é visível no viewer noVNC.
// Sem lógica de IA: apenas executa o plano estruturado recebido do Nexus.
import { chromium } from "playwright";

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


// ───────────────────── descoberta adaptativa de horários ─────────────────────
// Cada site pode esconder os horários em uma etapa diferente.
// Procura primeiro onde está, depois avança pelas etapas de agendamento,
// procurando novamente após cada ação.

export async function collectAvailability(page, evidence, taskId, timeout = 15000) {
  /*
   * Descoberta adaptativa de disponibilidade.
   *
   * Não assume que horários existem na home.
   *
   * Exemplos aceitos:
   *   home -> agendar -> serviço -> data -> horário
   *   home -> reservar -> serviço -> calendário -> horário
   *   home -> agenda -> data -> horário
   *   home -> booking -> serviço -> calendário -> horário
   *
   * Resultado:
   *
   * evidence.availability = {
   *   dates: [
   *     { date: "YYYY-MM-DD", times: ["10:00", "10:30"] }
   *   ]
   * }
   */

  // Widgets frequentemente concatenam o texto de botões adjacentes no DOM
  // (por exemplo, "09:3014:00"). Não dependa de limites de palavra.
  const SLOT_RX = /(?:[01]?\d|2[0-3]):[0-5]\d/g;

  const DATE_RX = [
    /\b\d{2}\/\d{2}\/\d{4}\b/g,
    /\b\d{2}-\d{2}-\d{4}\b/g,
    /\b\d{4}-\d{2}-\d{2}\b/g,
  ];

  const normalizeDate = (value) => {
    const v = String(value || "").trim();

    let m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;

    m = v.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;

    m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return v;

    return null;
  };

  const extractDates = (text) => {
    const dates = [];

    for (const rx of DATE_RX) {
      for (const m of String(text || "").matchAll(rx)) {
        const date = normalizeDate(m[0]);

        if (
          date &&
          !dates.includes(date)
        ) {
          dates.push(date);
        }
      }
    }

    return dates.slice(0, 31);
  };

  const extractTimes = (text) => {
    return Array.from(
      new Set(
        Array.from(String(text || "").matchAll(SLOT_RX))
          .map((m) => m[0])
      )
    ).slice(0, 60);
  };

  const readPage = async () => {
    const texts = [];
    const attributes = [];

    for (const scope of allFrames(page)) {
      try {
        texts.push(
          await scope.locator("body").innerText().catch(() => "")
        );

        const attrs = await scope.locator(
          "button,a,[role='button'],[role='option'],[role='gridcell'],[aria-label],[title],[data-date],[data-time],[data-value],[value]"
        ).evaluateAll((els) =>
          els.map((el) =>
            [
              el.textContent,
              el.getAttribute("aria-label"),
              el.getAttribute("title"),
              el.getAttribute("data-date"),
              el.getAttribute("data-time"),
              el.getAttribute("data-value"),
              el.getAttribute("value"),
            ]
              .filter(Boolean)
              .join(" ")
          )
        );

        attributes.push(...attrs);
      } catch {}
    }

    const text = [...texts, ...attributes].join("\n");

    return {
      text,
      dates: extractDates(text),
      times: extractTimes(text),
    };
  };

  const findSelectedDate = async () => {
    for (const scope of allFrames(page)) {
      try {
        const locator = scope.locator(
          "input[type='date'],[data-date],[aria-current='date'],[aria-selected='true']"
        );

        const count = Math.min(await locator.count(), 100);

        for (let i = 0; i < count; i++) {
          const el = locator.nth(i);

          if (!(await el.isVisible().catch(() => false))) {
            continue;
          }

          const values = [
            await el.inputValue().catch(() => ""),
            await el.getAttribute("data-date").catch(() => ""),
            await el.getAttribute("aria-label").catch(() => ""),
            await el.getAttribute("title").catch(() => ""),
            await el.getAttribute("value").catch(() => ""),
          ];

          for (const value of values) {
            const normalized = normalizeDate(value);

            if (normalized) {
              return normalized;
            }

            const dates = extractDates(value);

            if (dates.length) {
              return dates[0];
            }
          }
        }
      } catch {}
    }

    return null;
  };

  if (!evidence.availability) {
    evidence.availability = {
      dates: [],
    };
  }

  if (!Array.isArray(evidence.availability.dates)) {
    evidence.availability.dates = [];
  }

  const record = async () => {
    const scan = await readPage();

    const selectedDate = await findSelectedDate();

    let date = selectedDate;

    /*
     * Se existe somente uma data explícita na tela,
     * podemos associar os horários a ela.
     */
    if (!date && scan.dates.length === 1) {
      date = scan.dates[0];
    }

    /*
     * Se existem horários mas não existe data explícita,
     * preserva os horários sem inventar uma data.
     */
    if (scan.times.length) {
      const existing = evidence.availability.dates.find(
        (item) => item.date === date
      );

      if (existing) {
        existing.times = Array.from(
          new Set([
            ...(existing.times || []),
            ...scan.times,
          ])
        ).slice(0, 60);
      } else {
        evidence.availability.dates.push({
          date: date || null,
          times: scan.times,
        });
      }

      evidence.slots = Array.from(
        new Set(
          evidence.availability.dates.flatMap(
            (item) => item.times || []
          )
        )
      ).slice(0, 60);

      evidence.dates = Array.from(
        new Set(
          evidence.availability.dates
            .map((item) => item.date)
            .filter(Boolean)
        )
      );

      evidence.url = page.url();
      evidence.title = await page.title().catch(() => "");
      evidence.text = scan.text.slice(0, 2500);

      return {
        hasTimes: true,
        dates: scan.dates,
        times: scan.times,
        selectedDate: date,
      };
    }

    /*
     * Mesmo sem horário, registra datas descobertas.
     */
    if (scan.dates.length) {
      evidence.discovered_dates = Array.from(
        new Set([
          ...(evidence.discovered_dates || []),
          ...scan.dates,
        ])
      ).slice(0, 31);
    }

    evidence.url = page.url();
    evidence.title = await page.title().catch(() => "");

    return {
      hasTimes: false,
      dates: scan.dates,
      times: [],
      selectedDate: date,
    };
  };

  /*
   * Controles que podem levar à etapa de disponibilidade.
   */
  const navigationHints = [
    "agendar",
    "agendamento",
    "marcar",
    "reservar",
    "booking",
    "appointment",
    "schedule",
    "agenda",
    "disponibilidade",
    "disponível",
    "disponivel",
    "ver horários",
    "ver horario",
    "horários disponíveis",
    "horarios disponiveis",
    "escolher horário",
    "escolher horario",
    "selecionar horário",
    "selecionar horario",
    "próximo",
    "proximo",
    "continuar",
    "avançar",
    "avancar",
    "next",
    "continue",
    "começar",
    "comecar",
    "iniciar",
    "start",
    "get started",
    "availability",
    "available times",
    "time slots",
    "appointment time",
    "serviço",
    "servicos",
    "service",
    "procedimento",
    "especialidade",
    "profissional",
    "professional",
    "especialista",
    "unidade",
    "local",
    "location",
    "calendário",
    "calendario",
    "calendar",
    "selecionar data",
    "escolher data",
    "choose date",
    "ver agenda",
    "open calendar",
    "escolher outra data",
    "outra data",
    "change date",
  ];

  const blockedHints = [
    "cancelar",
    "cancel",
    "excluir",
    "delete",
    "sair",
    "logout",
    "voltar",
    "back",
    "fechar",
    "close",
    "remover",
  ];

  const findNavigationControls = async () => {
    const found = [];

    for (const scope of allFrames(page)) {
      try {
        const locator = scope.locator(
          "button,a,[role='button'],[role='link'],[role='tab'],[role='option'],[onclick],[tabindex='0']"
        );

        const count = Math.min(await locator.count(), 150);

        for (let i = 0; i < count; i++) {
          const el = locator.nth(i);

          if (!(await el.isVisible().catch(() => false))) {
            continue;
          }

          const label = [
            await el.innerText().catch(() => ""),
            await el.getAttribute("aria-label").catch(() => ""),
            await el.getAttribute("title").catch(() => ""),
            await el.getAttribute("value").catch(() => ""),
          ]
            .filter(Boolean)
            .join(" ")
            .trim();

          if (!label) continue;

          const lower = label.toLowerCase();

          if (
            blockedHints.some(
              (word) => lower.includes(word)
            )
          ) {
            continue;
          }

          const matchesHint = navigationHints.some(
            (hint) => lower.includes(hint.toLowerCase())
          );

          const href = await el.getAttribute("href").catch(() => "");

          const hrefMatch =
            /(agenda|agend|booking|appointment|availability|available|schedule|horar|time|slot|reserv)/i
              .test(String(href || ""));

          if (matchesHint || hrefMatch) {
            found.push({
              element: el,
              label,
              href: href || "",
            });
          }
        }
      } catch {}
    }

    return found;
  };

  const findContextualChoiceControls = async () => {
    const found = [];
    const contextRx = /(escolh|selecione|selecione um|choose|select).{0,45}(servi|service|profission|professional|especialista|barbeir|barber|prestador|provider|equipe|staff|unidade|location|local)|(?:servi|service|profission|professional|especialista|barbeir|barber|prestador|provider|equipe|staff|unidade|location).{0,45}(escolh|selecione|choose|select)/i;
    const unsafeRx = /(cancel|cancelar|excluir|delete|remover|logout|sair|voltar|back|fechar|close)/i;

    for (const scope of allFrames(page)) {
      try {
        const body = await scope.locator("body").innerText().catch(() => "");
        if (!contextRx.test(body)) continue;

        const locator = scope.locator(
          "button,a,[role='button'],[role='option'],[role='radio'],[role='tab'],[data-value]"
        );
        const count = Math.min(await locator.count(), 100);

        for (let i = 0; i < count; i++) {
          const element = locator.nth(i);
          if (!(await element.isVisible().catch(() => false))) continue;
          const label = [
            await element.innerText().catch(() => ""),
            await element.getAttribute("aria-label").catch(() => ""),
            await element.getAttribute("title").catch(() => ""),
            await element.getAttribute("data-value").catch(() => ""),
          ].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
          if (!label || label.length > 180 || unsafeRx.test(label)) continue;
          found.push({ element, label, href: await element.getAttribute("href").catch(() => "") || "" });
        }
      } catch {}
    }

    return found;
  };

  /*
   * Datas de calendário.
   */
  const findDateControls = async () => {
    const found = [];

    for (const scope of allFrames(page)) {
      try {
        const bodyText = await scope.locator("body").innerText().catch(() => "");
        const isDateStage = /(escolha|selecione|choose|select).{0,20}(a\s+)?data|toque.{0,20}data|calendar|calend[aá]rio/i.test(bodyText);
        const locator = scope.locator([
          "[data-date]",
          "[aria-current='date']",
          "[aria-selected]",
          "[role='gridcell']",
          "input[type='date']",
          ...(isDateStage ? ["button"] : []),
        ].join(","));

        const count = Math.min(
          await locator.count(),
          100
        );

        for (let i = 0; i < count; i++) {
          const el = locator.nth(i);

          if (!(await el.isVisible().catch(() => false))) {
            continue;
          }

          const label = [
            await el.innerText().catch(() => ""),
            await el.getAttribute("aria-label").catch(() => ""),
            await el.getAttribute("data-date").catch(() => ""),
            await el.getAttribute("value").catch(() => ""),
            await el.getAttribute("title").catch(() => ""),
          ]
            .filter(Boolean)
            .join(" ")
            .trim();

          if (!label || /voltar|back|outra data|change date/i.test(label)) continue;

          const dateLike =
            /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(label) ||
            /\b(?:seg|ter|qua|qui|sex|s[aá]b|dom|mon|tue|wed|thu|fri|sat|sun)\b[\s\n]*\d{1,2}\b/i.test(label) ||
            Boolean(await el.getAttribute("data-date").catch(() => null));

          if (isDateStage && !dateLike) continue;

          found.push({
            element: el,
            label,
            date: normalizeDate(label),
          });
        }
      } catch {}
    }

    return found;
  };

  /*
   * Guarda uma fotografia do estado atual antes de clicar.
   */
  const beforeState = await record();
  evidence.availabilityAreaFound = Boolean(
    beforeState.dates.length || beforeState.times.length
  );

  /*
   * Evita repetir exatamente o mesmo controle.
   */
  const attempted = new Set();
  const visitedStates = new Set();
  const navigationTrail = [];
  let screenshotsTaken = 0;

  const stateKey = async () => {
    const text = await page.locator("body").innerText().catch(() => "");
    return `${page.url()}|${text.replace(/\s+/g, " ").slice(0, 500)}`;
  };

  const recordProgress = async (kind, label) => {
    const entry = {
      kind,
      label: String(label).slice(0, 180),
      url: page.url(),
    };
    navigationTrail.push(entry);
    evidence.navigationTrail = navigationTrail.slice(-40);
    await sendLog(
      taskId,
      "info",
      `Explorando disponibilidade: ${entry.label}`,
      "availability_navigation",
      entry
    );
    if (screenshotsTaken < 8) {
      const shot = await page.screenshot({ type: "png" }).catch(() => null);
      if (shot) {
        screenshotsTaken += 1;
        await sendShot(taskId, `availability-${screenshotsTaken}`, shot);
      }
    }
  };

  const waitForAvailabilityResponse = async () => {
    const loadingRx = /(consultando|buscando|carregando|verificando|loading|checking).{0,35}(disponibilidade|hor[aá]rio|availability|time)/i;
    const startedAt = Date.now();
    let latest = await record();

    while (loadingRx.test(latest.text) && Date.now() - startedAt < 30_000) {
      await page.waitForTimeout(750);
      latest = await record();
      if (latest.hasTimes) break;
    }

    return latest;
  };

  /*
   * Exploração:
   *
   * 1. olha onde está;
   * 2. tenta datas;
   * 3. coleta horários daquela data;
   * 4. continua procurando outras datas;
   * 5. se não houver calendário, avança pela etapa de agendamento;
   * 6. depois de cada ação, procura novamente.
   */
  const searchStartedAt = Date.now();
  for (let attempt = 0; attempt < 40 && Date.now() - searchStartedAt < 90_000; attempt++) {
    const blocker = await detectBlocker(page);
    if (blocker) {
      evidence.blocker = blocker;
      evidence.availabilitySearchStopped = "site_intervention_required";
      break;
    }

    const currentState = await stateKey();
    if (visitedStates.has(currentState) && attempt > 0) {
      evidence.repeatedState = true;
    }
    visitedStates.add(currentState);

    let state = await waitForAvailabilityResponse();
    if (state.dates.length || state.times.length) {
      evidence.availabilityAreaFound = true;
    }

    // Disponibilidade é uma consulta: ao encontrar horários, não clique neles.
    if (state.hasTimes) break;

    const onTimeStage = /(escolha|selecione|choose|select).{0,20}(o\s+)?hor[aá]rio|consultando disponibilidade|checking availability/i.test(state.text);
    if (onTimeStage && Array.isArray(evidence.discovered_dates) && evidence.discovered_dates.length) {
      const returnControl = await resolveVisible(page, [
        "Escolher outra data",
        "Outra data",
        "Change date",
        "Voltar",
        "Back",
      ]);
      if (returnControl?.element) {
        await returnControl.element.click({ timeout: Math.min(timeout, 8000) }).catch(async () => {
          await returnControl.element.click({ timeout: Math.min(timeout, 8000), force: true });
        });
        await page.waitForTimeout(500);
        await recordProgress("return_to_dates", "tentar próxima data");
        continue;
      }
    }

    /*
     * Primeiro explora datas.
     */
    const dateControls = await findDateControls();

    let dateClicked = false;

    for (const item of dateControls) {
      const key = `date:${item.label}`;

      if (attempted.has(key)) {
        continue;
      }

      attempted.add(key);

      try {
        await item.element.scrollIntoViewIfNeeded().catch(() => null);

        await item.element.click({
          timeout: Math.min(timeout, 8000),
        }).catch(async () => {
          await item.element.click({
            timeout: Math.min(timeout, 8000),
            force: true,
          });
        });

        await page.waitForLoadState("domcontentloaded", {
          timeout: Math.min(timeout, 8000),
        }).catch(() => null);
        await page.waitForTimeout(700);

        state = await waitForAvailabilityResponse();
        evidence.availabilityAreaFound = true;
        await recordProgress("date", item.label);

        dateClicked = true;
        // Os controles anteriores pertencem à tela antiga. Releia a interface
        // antes de tentar outra data ou avançar para outro estágio.
        break;
      } catch {}
    }

    /*
     * Se uma data foi clicada, dá outra rodada
     * para encontrar os horários e outras datas.
     */
    if (dateClicked) {
      if (state.hasTimes) break;
      continue;
    }

    /*
     * Se não existe calendário/data evidente,
     * procura o próximo passo do agendamento.
     */
    const directControls = await findNavigationControls();
    const contextualControls = await findContextualChoiceControls();
    const controls = [...directControls, ...contextualControls];
    if (directControls.some((item) =>
      /(agenda|agend|booking|appointment|availability|available|schedule|hor[áa]r|time slot|reserv|calend)/i
        .test(`${item.label} ${item.href}`)
    )) {
      evidence.availabilityAreaFound = true;
    }

    let progressed = false;

    for (const item of controls) {
      const key = `nav:${item.label}|${item.href}`;

      if (attempted.has(key)) {
        continue;
      }

      attempted.add(key);

      try {
        await item.element.scrollIntoViewIfNeeded().catch(() => null);

        await item.element.click({
          timeout: Math.min(timeout, 8000),
        }).catch(async () => {
          await item.element.click({
            timeout: Math.min(timeout, 8000),
            force: true,
          });
        });

        await page.waitForLoadState("domcontentloaded", {
          timeout: Math.min(timeout, 8000),
        }).catch(() => null);
        await page.waitForTimeout(700);

        state = await waitForAvailabilityResponse();

        await recordProgress("navigation", item.label);
        progressed = true;
        break;
      } catch {}
    }

    if (!progressed) {
      break;
    }
  }

  /*
   * Última leitura.
   */
  const finalState = await record();

  // A última ação pode navegar do calendário para uma página que contém apenas
  // horários, sem repetir a data. Preserve esses horários sem inventar uma data.
  if (finalState.times.length) {
    const knownDate = finalState.selectedDate ||
      (Array.isArray(evidence.discovered_dates) && evidence.discovered_dates.length === 1
        ? evidence.discovered_dates[0]
        : null);
    const existing = evidence.availability.dates.find(
      (item) => item.date === knownDate
    );
    if (existing) {
      existing.times = Array.from(new Set([
        ...(existing.times || []),
        ...finalState.times,
      ])).slice(0, 60);
    } else {
      evidence.availability.dates.push({
        date: knownDate,
        times: finalState.times,
      });
    }
  }

  evidence.url = page.url();
  evidence.title = await page.title().catch(() => "");

  /*
   * Mantém compatibilidade com o executor atual.
   */
  evidence.slots = Array.from(
    new Set(
      evidence.availability.dates.flatMap(
        (item) => item.times || []
      )
    )
  ).slice(0, 60);

  evidence.dates = Array.from(
    new Set(
      evidence.availability.dates
        .map((item) => item.date)
        .filter(Boolean)
    )
  );

  evidence.availabilityAreaFound = Boolean(
    evidence.availabilityAreaFound ||
    evidence.dates.length ||
    evidence.slots.length
  );
  evidence.availabilitySearch = {
    controlsTried: attempted.size,
    statesVisited: visitedStates.size,
    screenshotsTaken,
    initialDates: beforeState.dates,
    initialTimes: beforeState.times,
  };

  return evidence.slots || [];
}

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
      // Disponibilidade NÃO significa procurar somente na tela atual.
      // O site pode exigir:
      // Agendar -> Serviço -> Data -> Horário
      // ou qualquer outra sequência.

      if (value === "slots") {
        const slots = await collectAvailability(
          page,
          evidence,
          task.id,
          timeout
        );

        if (slots.length) {
          await sendLog(
            task.id,
            "info",
            `${slots.length} horário(s) encontrado(s) após descoberta adaptativa`,
            "collect"
          );
        } else {
          await sendLog(
            task.id,
            "warn",
            "Nenhum horário encontrado após explorar as etapas de disponibilidade",
            "collect"
          );
        }

        // O resultado final será tratado pelo executeTask.
        return true;
      }

      const text = (
        await page.locator("body").innerText().catch(() => "")
      ).slice(0, 8000);

      evidence.url = page.url();
      evidence.title = await page.title().catch(() => "");
      evidence.text = text.slice(0, 2500);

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

  const evidence = {
    engine: "playwright",
    stepsTotal: (task.plan || []).length,
    stepsCompleted: 0,
    failedStep: null,
  };
  let browser = null;
  let context = null;
  let page = null;
  try {
    await sendStatus(id, { status: "running", current_action: "abrindo navegador", live_url: LIVE_URL || undefined });
    await sendLog(id, "info", `Abrindo Chromium para ${task.url}`, "browser");

    browser = await chromium.launch({
      headless: HEADLESS,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--start-maximized"],
    });
    context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    page = await context.newPage();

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
      const slots = evidence.slots ?? [];
      const blocker = evidence.blocker || await detectBlocker(page);

      if (blocker) {
        await sendStatus(id, {
          status: "needs_intervention",
          current_action: `bloqueio: ${blocker}`,
          evidence: { ...evidence, blocker },
          error: `blocked_by_${blocker}`,
        });
        return;
      }

      const areaFound = Boolean(
        evidence.availabilityAreaFound ||
        evidence.discovered_dates?.length ||
        evidence.availability?.dates?.length ||
        /hor[áa]rio|disponibilidade|availability|time slot/i.test(String(evidence.text || ""))
      );
      await sendStatus(id, {
        status: areaFound ? "completed" : "failed",
        current_action: slots.length
          ? "horários coletados"
          : areaFound
            ? "nenhum horário disponível"
            : "área de horários não encontrada",
        evidence: {
          ...evidence,
          slots,
          available: slots.length > 0,
          count: slots.length,
          availabilityAreaFound: areaFound,
        },
        result: {
          action: "availability",
          available: slots.length > 0,
          count: slots.length,
          slots,
          url: evidence.url ?? page.url(),
          reason: slots.length ? null : areaFound ? "no_availability" : "availability_area_not_found",
        },
        error: areaFound ? null : "availability_area_not_found",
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
    const error = String(e?.message || e).slice(0, 1000);
    evidence.error = error;
    await sendStatus(id, {
      status: cancelled ? "cancelled" : "failed",
      current_action: cancelled ? "cancelado" : "erro de execução",
      evidence,
      error,
    });
  } finally {
    await page?.close().catch(() => null);
    await context?.close().catch(() => null);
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
    await api("heartbeat", {
      online: true,
      capacity: MAX_CONCURRENCY,
      active: active.size,
      headless: HEADLESS,
      chromium: "playwright",
    });
    if (!canAccept()) return;
    const data = await api("claim", { limit: MAX_CONCURRENCY - active.size });
    for (const task of data?.tasks ?? []) {
      logger?.info?.(`executor: tarefa reivindicada ${task.id}`);
      executeTask(task).catch((e) => logger?.error?.(String(e)));
    }
  };
  setInterval(() => { tick().catch(() => null); }, 5000);
}
