// Acesso aos dados: Supabase (com RLS) quando o .env está preenchido; senão, modo demonstração em memória
// Começa vazio; "Ver com exemplos" carrega os exemplos da descrição (só na demonstração, nunca no banco).
import { supabase } from "../lib/supabase";
import type { Row } from "./types";
import { spec } from "./spec";

const memory = new Map<string, Row[]>();
const listeners = new Set<() => void>();
export const demo = !supabase;
export const onDemoChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const changed = () => listeners.forEach((f) => f());
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export async function list(table: string): Promise<Row[]> {
  if (!supabase) return [...(memory.get(table) ?? [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const { data, error } = await supabase.from(table).select("*").order("created_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as Row[];
}
export async function get(table: string, id: string): Promise<Row | null> {
  if (!supabase) return memory.get(table)?.find((r) => r.id === id) ?? null;
  const { data, error } = await supabase.from(table).select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Row) ?? null;
}
export async function save(table: string, values: Record<string, unknown>, id?: string): Promise<Row> {
  if (!supabase) {
    const rows = memory.get(table) ?? [];
    let row: Row;
    if (id) {
      row = { ...(rows.find((r) => r.id === id) as Row), ...values, id };
      memory.set(table, rows.map((r) => (r.id === id ? row : r)));
    } else {
      row = { ...values, id: uid(), created_at: new Date().toISOString() };
      memory.set(table, [row, ...rows]);
    }
    changed();
    return row;
  }
  const q = id ? supabase.from(table).update(values).eq("id", id) : supabase.from(table).insert(values);
  const { data, error } = await q.select("*").single();
  if (error) throw new Error(error.message);
  return data as Row;
}
export async function remove(table: string, id: string) {
  if (!supabase) {
    memory.set(table, (memory.get(table) ?? []).filter((r) => r.id !== id));
    changed();
    return;
  }
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export const hasSamples = () => !supabase && spec.entities.some((e) => e.samples?.length);

/** Exemplos da descrição, espalhados nos últimos 30 dias (os gráficos ganham forma). Referências ligam por posição. */
export function seedDemo() {
  if (supabase) return;
  const ids: Record<string, string[]> = {};
  for (const e of spec.entities) ids[e.key] = (e.samples ?? []).map(() => uid());
  for (const e of spec.entities) {
    const rows = (e.samples ?? []).map((s, i) => {
      const r: Row = { id: ids[e.key]![i]!, created_at: new Date(Date.now() - ((i * 7919) % 30) * 864e5 - i * 3.6e6).toISOString() };
      for (const f of e.fields) {
        let v = s[f.key];
        if (f.type === "ref" && f.ref) {
          const pool = ids[f.ref] ?? [];
          v = typeof v === "number" ? pool[v] : pool.length ? pool[i % pool.length] : null;
        }
        r[f.key] = v ?? (f.type === "boolean" ? false : null);
      }
      return r;
    });
    memory.set(e.key, [...rows, ...(memory.get(e.key) ?? [])]);
  }
  changed();
}
