import data from "./app.json";
import type { AppSpec, Design, Entity, Field, Row, View } from "./types";

const DESIGN: Design = { mode: "dark", accent: "#6d5efc", font: "Inter", radius: 14, density: "comfortable", style: "glass", layout: "sidebar", form: "drawer" };
const raw = data as unknown as AppSpec & { theme?: Partial<Design>; dashboard?: { widgets?: AppSpec["dashboard"]["widgets"] } };
export const spec: AppSpec = {
  ...raw,
  // Padrões para não quebrar a tela (branca) quando o app.json vier incompleto ou em formato antigo.
  app: { name: raw.app?.name ?? "Sistema", tagline: raw.app?.tagline ?? "" },
  entities: Array.isArray(raw.entities) ? raw.entities : [],
  theme: { ...DESIGN, ...(raw.theme ?? {}) },
  dashboard: { widgets: Array.isArray(raw.dashboard?.widgets) ? raw.dashboard.widgets : [] },
  pages: Array.isArray(raw.pages) ? raw.pages : [],
  home: typeof raw.home === "string" ? raw.home : undefined,
};
export const entityOf = (key: string | undefined): Entity | undefined => spec.entities.find((e) => e.key === key);

/** Confere um registro antes de salvar (o banco confere de novo: not null, check das opções). */
export function validate(entity: Entity, values: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  for (const f of entity.fields) {
    const v = values[f.key];
    const empty = v === undefined || v === null || v === "";
    if (f.required && empty && f.type !== "boolean") {
      errors[f.key] = "Obrigatório";
      continue;
    }
    if (empty) continue;
    if ((f.type === "number" || f.type === "money") && !Number.isFinite(Number(v))) errors[f.key] = "Número inválido";
    if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) errors[f.key] = "E-mail inválido";
    if (f.type === "phone" && String(v).replace(/\D/g, "").length < 10) errors[f.key] = "Telefone com DDD";
    if (f.type === "select" && f.options?.length && !f.options.includes(String(v))) errors[f.key] = "Escolha uma opção";
  }
  return errors;
}

/** Converte o que veio do formulário para o tipo certo do banco. */
export function normalize(entity: Entity, values: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const f of entity.fields) {
    const v = values[f.key];
    if (f.type === "boolean") out[f.key] = Boolean(v);
    else if (v === "" || v === undefined) out[f.key] = null;
    else if (f.type === "number" || f.type === "money") out[f.key] = Number(v);
    else out[f.key] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function show(f: Field, v: unknown, refLabel?: (id: string) => string) {
  if (v === null || v === undefined || v === "") return "—";
  switch (f.type) {
    case "money": return brl.format(Number(v));
    case "number": return Number(v).toLocaleString("pt-BR");
    case "date": return new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
    case "datetime": return new Date(String(v)).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    case "boolean": return v ? "Sim" : "Não";
    case "phone": {
      const d = String(v).replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
      return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(v);
    }
    case "ref": return refLabel ? refLabel(String(v)) : String(v);
    default: return String(v);
  }
}

/** Campo que dá nome ao registro (para listas e referências). */
export const titleField = (e: Entity) => e.fields.find((f) => f.type === "text") ?? e.fields[0]!;
export const rowTitle = (e: Entity, r: Row) => String(r[titleField(e).key] ?? r.id);

/** Telas de cada entidade: a descrição escolhe; sem escolha, a Nexus decide pelo tipo dos campos. */
export const boardField = (e: Entity) => e.fields.find((f) => f.key === e.board && f.type === "select");
export const calendarField = (e: Entity) => e.fields.find((f) => f.key === e.calendar && (f.type === "date" || f.type === "datetime"));
export function viewsOf(e: Entity): View[] {
  const want: View[] = e.views?.length ? e.views : ["table"];
  return want.filter((v) => (v === "board" ? boardField(e) : v === "calendar" ? calendarField(e) : true));
}

/** Cor estável por opção (status): mesma opção, mesma cor em todo o sistema. */
const TONES = ["#6d5efc", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#a855f7", "#14b8a6"];
export function toneOf(f: Field | undefined, value: unknown) {
  const i = f?.options?.indexOf(String(value)) ?? -1;
  if (i >= 0) return TONES[i % TONES.length]!;
  let h = 0;
  for (const c of String(value ?? "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}
export const initials = (text: string) =>
  text.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "•";

/** Data que conta para gráficos: a da agenda, senão a de cadastro. */
export const dateOf = (e: Entity, r: Row) => {
  const f = calendarField(e);
  const v = (f && r[f.key]) || r.created_at;
  const d = v ? new Date(String(v).length === 10 ? `${v}T12:00:00` : String(v)) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const cap = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);
