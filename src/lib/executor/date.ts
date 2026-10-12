// Interpretação central de datas do Executor (pt-BR). Única fonte de conversão
// para a data canônica YYYY-MM-DD usada na fila, no banco e no seletor do calendário.

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

export type DateInterpretation = {
  originalDateText: string;
  normalizedDate: string | null;
  displayDate: string | null;
  timezone: string;
  interpretationStatus: "valid" | "ambiguous" | "invalid";
  reason?: string;
};

const MONTHS: Record<string, number> = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7,
  agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};
const WEEKDAYS: [RegExp, number][] = [
  [/\bdomingo\b/, 0], [/\bsegunda\b/, 1], [/\bterca\b/, 2], [/\bquarta\b/, 3],
  [/\bquinta\b/, 4], [/\bsexta\b/, 5], [/\bsabado\b/, 6],
];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function isValidYmd(y: number, m: number, d: number) {
  if (!Number.isInteger(y) || y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return d <= days;
}

/** Data local (Y, M, D) no fuso informado, não em UTC. */
export function localToday(now: Date, timezone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

function addDays(y: number, m: number, d: number, n: number) {
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}
const weekday = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();

export function interpretDate(input: string | null | undefined, opts: { now?: Date; timezone?: string } = {}): DateInterpretation {
  const timezone = opts.timezone || DEFAULT_TIMEZONE;
  const original = String(input ?? "").trim();
  const out = (status: DateInterpretation["interpretationStatus"], ymd?: { y: number; m: number; d: number } | null, reason?: string): DateInterpretation => ({
    originalDateText: original,
    normalizedDate: ymd ? iso(ymd.y, ymd.m, ymd.d) : null,
    displayDate: ymd ? `${pad(ymd.d)}/${pad(ymd.m)}/${ymd.y}` : null,
    timezone,
    interpretationStatus: status,
    ...(reason ? { reason } : {}),
  });
  if (!original) return out("invalid", null, "empty");
  const today = localToday(opts.now ?? new Date(), timezone);
  const text = original.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const check = (y: number, m: number, d: number) => {
    if (!isValidYmd(y, m, d)) return out("invalid", null, "impossible_date");
    const wd = WEEKDAYS.find(([rx]) => rx.test(text));
    if (wd && weekday(y, m, d) !== wd[1]) return out("ambiguous", { y, m, d }, "weekday_mismatch");
    return out("valid", { y, m, d });
  };
  /** Sem ano: próxima ocorrência a partir de hoje (local). */
  const nextYear = (m: number, d: number) => {
    const y = m < today.m || (m === today.m && d < today.d) ? today.y + 1 : today.y;
    if (!isValidYmd(y, m, d) && m === 2 && d === 29) return out("ambiguous", null, "year_required");
    return check(y, m, d);
  };

  // ISO explícito AAAA-MM-DD.
  let m = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return check(+m[1], +m[2], +m[3]);
  // Brasileiro DD/MM/AAAA (barra, hífen ou ponto).
  m = text.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/);
  if (m) return check(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  // DD/MM sem ano.
  m = text.match(/\b(\d{1,2})[\/.\-](\d{1,2})\b/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? nextYear(+m[2], +m[1]) : out("invalid", null, "impossible_date");
  // "12 de outubro de 2026", "12 outubro 2026", "12 de outubro".
  m = text.match(/\b(\d{1,2})\s+(?:de\s+)?([a-z]+)(?:\s+(?:de\s+)?(\d{4}))?/);
  if (m && MONTHS[m[2]]) return m[3] ? check(+m[3], MONTHS[m[2]], +m[1]) : nextYear(MONTHS[m[2]], +m[1]);

  if (/depois de amanha/.test(text)) return out("valid", addDays(today.y, today.m, today.d, 2));
  if (/\bamanha\b/.test(text)) return out("valid", addDays(today.y, today.m, today.d, 1));
  if (/\bhoje\b/.test(text)) return out("valid", today);

  // "dia 12", "dia 12 do mês que vem", "sexta, dia 16".
  m = text.match(/\bdia\s+(\d{1,2})\b/);
  if (m) {
    const d = +m[1];
    let y = today.y, mo = today.m;
    if (/(mes que vem|proximo mes)/.test(text)) { mo += 1; }
    else if (d < today.d) { mo += 1; }
    if (mo > 12) { mo = 1; y += 1; }
    return check(y, mo, d);
  }
  // "próxima segunda-feira", "na sexta".
  const wd = WEEKDAYS.find(([rx]) => rx.test(text));
  if (wd) {
    let diff = (wd[1] - weekday(today.y, today.m, today.d) + 7) % 7;
    if (diff === 0) diff = 7;
    return out("valid", addDays(today.y, today.m, today.d, diff));
  }
  return out("invalid", null, "unrecognized_date");
}

/** Meses entre o mês local atual e o mês da data alvo; negativo se a data já passou. */
export function monthStepsUntil(target: string, opts: { now?: Date; timezone?: string } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(target);
  if (!m || !isValidYmd(+m[1], +m[2], +m[3])) throw new Error(`date_invalid:${target}`);
  const today = localToday(opts.now ?? new Date(), opts.timezone || DEFAULT_TIMEZONE);
  return (+m[1] - today.y) * 12 + (+m[2] - today.m);
}

/** Data local de hoje em ISO — o Executor registra o ano corrente em toda evidência. */
export function localTodayIso(opts: { now?: Date; timezone?: string } = {}) {
  const t = localToday(opts.now ?? new Date(), opts.timezone || DEFAULT_TIMEZONE);
  return iso(t.y, t.m, t.d);
}

/** Seletor do calendário a partir de uma data já canônica; recusa qualquer outra forma. */
export function calendarDateSelector(normalizedDate: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalizedDate);
  if (!m || !isValidYmd(+m[1], +m[2], +m[3])) throw new Error(`date_invalid:${normalizedDate}`);
  return `[data-date="${normalizedDate}"]`;
}
