// Idioma da chamada (pt-BR, en, es). Puro, sem I/O.
// O Executor e o Designer respondem/criam no mesmo idioma de quem chamou.
export type CallLanguage = "pt-BR" | "en" | "es";

export function normalizeLanguage(value: unknown): CallLanguage | null {
  const v = String(value ?? "").trim().toLowerCase().replace("_", "-");
  if (!v) return null;
  if (v.startsWith("pt") || v.includes("portug")) return "pt-BR";
  if (v.startsWith("es") || v.includes("span") || v.includes("espa")) return "es";
  if (v.startsWith("en") || v.includes("engl") || v.includes("ingl")) return "en";
  return null;
}

const WORDS: Record<CallLanguage, string[]> = {
  "pt-BR": ["não", "você", "agendamento", "horário", "cardápio", "catálogo", "corte", "para", "com", "uma", "seu", "sua", "preço", "contato", "fazer", "quero", "ção", "ções", "ão", "barba", "amanhã", "obrigado", "também"],
  es: ["usted", "cita", "horario", "menú", "catálogo", "corte", "para", "con", "una", "su", "precio", "contacto", "hacer", "quiero", "ción", "ñ", "mañana", "gracias", "también", "el", "los", "las", "y"],
  en: ["the", "and", "with", "your", "appointment", "schedule", "booking", "menu", "catalog", "haircut", "price", "contact", "want", "please", "for", "of", "tomorrow", "thanks", "create", "design"],
};

/** Detecta o idioma pelo texto; empate ou texto vazio → fallback. */
export function detectLanguage(text: string, fallback: CallLanguage = "pt-BR"): CallLanguage {
  const t = ` ${String(text || "").toLowerCase()} `;
  if (t.trim().length < 3) return fallback;
  const tokens = t.split(/[^a-zà-ÿñ]+/).filter(Boolean);
  const score = (lang: CallLanguage) =>
    WORDS[lang].reduce((n, w) => n + (w.length <= 3 && !["ção", "ão", "ñ", "ción"].includes(w) ? tokens.filter((x) => x === w).length : t.split(w).length - 1), 0);
  const s = { "pt-BR": score("pt-BR"), es: score("es"), en: score("en") };
  if (/[ãõç]/.test(t)) s["pt-BR"] += 2;
  if (/[ñ¿¡]/.test(t)) s.es += 2;
  const best = (Object.entries(s) as [CallLanguage, number][]).sort((a, b) => b[1] - a[1]);
  return best[0][1] > 0 && best[0][1] > best[1][1] ? best[0][0] : fallback;
}

/** Idioma explícito (campo/headers) vence; senão detecta pelos textos enviados. */
export function resolveCallLanguage(raw: Record<string, unknown>, texts: unknown[], request?: Request): CallLanguage {
  const explicit = normalizeLanguage(raw.language ?? raw.lang ?? raw.locale ?? raw.idioma);
  if (explicit) return explicit;
  const fromText = texts.filter(Boolean).map(String).join(" ");
  const header = normalizeLanguage(request?.headers.get("accept-language")?.split(",")[0]);
  return detectLanguage(fromText, header ?? "pt-BR");
}

export const LANGUAGE_NAME: Record<CallLanguage, string> = {
  "pt-BR": "Brazilian Portuguese (pt-BR)",
  en: "English",
  es: "Spanish (español)",
};

const STATUS_MESSAGES: Record<string, Record<CallLanguage, string>> = {
  completed: { "pt-BR": "Tarefa concluída com sucesso.", en: "Task completed successfully.", es: "Tarea completada con éxito." },
  failed: { "pt-BR": "Não foi possível concluir a tarefa.", en: "The task could not be completed.", es: "No fue posible completar la tarea." },
  needs_customer: { "pt-BR": "Faltam dados do cliente para continuar.", en: "Customer information is missing to continue.", es: "Faltan datos del cliente para continuar." },
  needs_intervention: { "pt-BR": "O site exige verificação humana (CAPTCHA/login/código).", en: "The website requires human verification (CAPTCHA/login/code).", es: "El sitio requiere verificación humana (CAPTCHA/inicio de sesión/código)." },
  needs_confirmation: { "pt-BR": "Aguardando confirmação antes de finalizar.", en: "Waiting for confirmation before finishing.", es: "Esperando confirmación antes de finalizar." },
  cancelled: { "pt-BR": "Tarefa cancelada.", en: "Task cancelled.", es: "Tarea cancelada." },
  queued: { "pt-BR": "Tarefa na fila.", en: "Task queued.", es: "Tarea en cola." },
  running: { "pt-BR": "Tarefa em execução.", en: "Task in progress.", es: "Tarea en ejecución." },
  review: { "pt-BR": "Arte em revisão de qualidade.", en: "Artwork in quality review.", es: "Arte en revisión de calidad." },
  done: { "pt-BR": "Arte concluída.", en: "Artwork completed.", es: "Arte terminado." },
};

export function statusMessage(status: string, lang: CallLanguage): string {
  const entry = STATUS_MESSAGES[status] ?? STATUS_MESSAGES[status === "starting" || status === "waiting" ? "running" : ""];
  return entry?.[lang] ?? (lang === "en" ? `Status: ${status}` : lang === "es" ? `Estado: ${status}` : `Status: ${status}`);
}

/** Data/hora naturais no idioma, sem alterar os valores reais (ISO e HH:MM). */
export function formatDateTime(date: string | null | undefined, time: string | null | undefined, lang: CallLanguage): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ""));
  const hhmm = /^\d{1,2}:\d{2}/.exec(String(time ?? ""))?.[0] ?? null;
  const d = m ? `${m[3]}/${m[2]}/${m[1]}` : null;
  const enD = m ? `${m[2]}/${m[3]}/${m[1]}` : null;
  if (lang === "en") return [enD ? `on ${enD}` : "", hhmm ? `at ${hhmm}` : ""].filter(Boolean).join(" ");
  if (lang === "es") return [d ? `el ${d}` : "", hhmm ? `a las ${hhmm}` : ""].filter(Boolean).join(" ");
  return [d ? `em ${d}` : "", hhmm ? `às ${hhmm}` : ""].filter(Boolean).join(" ");
}

/** Mensagem para o cliente: status traduzido + data/hora natural. Códigos técnicos ficam no campo error. */
export function taskMessage(status: string, lang: CallLanguage, date?: string | null, time?: string | null): string {
  const base = statusMessage(status, lang);
  const when = formatDateTime(date, time, lang);
  if (!when || !["completed", "needs_confirmation", "queued", "running", "starting", "waiting"].includes(status)) return base;
  const label = lang === "en" ? "Appointment" : lang === "es" ? "Cita" : "Agendamento";
  return `${base} ${label} ${when}.`;
}

/** Regra única de idioma para Designer: rótulos novos no idioma; textos do cliente intocados. */
export function designLanguageRule(language: unknown): string {
  const lang = normalizeLanguage(language) ?? "pt-BR";
  return `Language of the piece: ${LANGUAGE_NAME[lang]}. Every new heading, label or helper word must be in that language. Client-provided brand names, product names, prices, phones, addresses and texts must stay EXACTLY as given — never translate them unless the client explicitly asked for a translation.`;
}
