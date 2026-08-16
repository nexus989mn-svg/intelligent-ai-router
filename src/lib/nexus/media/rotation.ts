// Media Queue — fila CIRCULAR própria (mesmo conceito da fila principal do Gateway),
// persistida em mq_settings. Quando um modelo esgota o limite/crédito ele entra em
// cooldown e vai para o FINAL da fila; volta automaticamente quando o crédito renova.
import { MEDIA_MODELS, type MediaKind, type MediaModel, queueOf } from "./catalog";

export interface MediaRotationEntry {
  key: string; // provider|model
  provider: string;
  model: string;
  kind: MediaKind;
  cooldownUntil?: string | null;
  reason?: string | null;
  rotations: number;
  lastUsedAt?: string | null;
}

export interface MediaRotationState {
  order: string[];
  entries: Record<string, MediaRotationEntry>;
  activeKey?: string | null;
  updatedAt: string;
}

export const COOLDOWN_MS = {
  rate_limit: 5 * 60_000,
  no_credit: 6 * 60 * 60_000,
  auth: 30 * 60_000,
  bad_request: 12 * 60 * 60_000,
  other: 60_000,
} as const;

export const keyOf = (provider: string, model: string) => `${provider}|${model}`;
export const rotationKey = (queue: "media" | "voice") => `rotation:${queue}`;

function empty(): MediaRotationState {
  return { order: [], entries: {}, activeKey: null, updatedAt: new Date().toISOString() };
}

export async function loadMediaRotation(
  admin: any,
  queue: "media" | "voice",
): Promise<MediaRotationState> {
  const { data } = await admin
    .from("mq_settings")
    .select("value")
    .eq("key", rotationKey(queue))
    .maybeSingle();
  const v = (data?.value ?? null) as MediaRotationState | null;
  if (!v || !Array.isArray(v.order) || v.order.length === 0) return syncMediaRotation(empty(), queue).state;
  return {
    order: v.order,
    entries: v.entries ?? {},
    activeKey: v.activeKey ?? null,
    updatedAt: v.updatedAt ?? new Date().toISOString(),
  };
}

export async function saveMediaRotation(
  admin: any,
  queue: "media" | "voice",
  state: MediaRotationState,
) {
  state.updatedAt = new Date().toISOString();
  await admin.from("mq_settings").upsert(
    { key: rotationKey(queue), value: state as any, updated_at: state.updatedAt },
    { onConflict: "key" },
  );
}

/** Sincroniza a fila com o catálogo gratuito (atualizador inteligente). */
export function syncMediaRotation(
  state: MediaRotationState,
  queue: "media" | "voice",
  allowedProviders?: Set<string>,
): { state: MediaRotationState; added: string[]; removed: string[] } {
  const catalog = MEDIA_MODELS.filter(
    (m) => queueOf(m.kind) === queue && (!allowedProviders || allowedProviders.has(m.provider)),
  ).sort((a, b) => b.quality * 0.6 + b.speed * 0.4 - (a.quality * 0.6 + a.speed * 0.4));

  const available = new Map(catalog.map((m) => [keyOf(m.provider, m.model), m]));
  const added: string[] = [];
  const removed: string[] = [];
  const order: string[] = [];
  const entries: Record<string, MediaRotationEntry> = {};

  for (const k of state.order) {
    if (!available.has(k)) {
      removed.push(k);
      continue;
    }
    order.push(k);
    entries[k] = state.entries[k] ?? {
      key: k,
      provider: available.get(k)!.provider,
      model: available.get(k)!.model,
      kind: available.get(k)!.kind,
      rotations: 0,
    };
  }
  for (const [k, m] of available) {
    if (entries[k]) continue;
    order.push(k);
    entries[k] = { key: k, provider: m.provider, model: m.model, kind: m.kind, rotations: 0 };
    added.push(k);
  }

  return {
    state: { order, entries, activeKey: state.activeKey ?? null, updatedAt: new Date().toISOString() },
    added,
    removed,
  };
}

export function isAvailable(e: MediaRotationEntry, now = Date.now()): boolean {
  return !e.cooldownUntil || new Date(e.cooldownUntil).getTime() <= now;
}

/** Próximos modelos disponíveis, na ordem circular, para uma modalidade. */
export function nextAvailable(
  state: MediaRotationState,
  kind: MediaKind,
  limit = 6,
): MediaRotationEntry[] {
  const now = Date.now();
  const out: MediaRotationEntry[] = [];
  for (const k of state.order) {
    const e = state.entries[k];
    if (!e || e.kind !== kind) continue;
    if (!isAvailable(e, now)) continue;
    out.push(e);
    if (out.length >= limit) break;
  }
  return out;
}

/** Marca cooldown e joga o modelo para o final da fila circular. */
export function penalize(
  state: MediaRotationState,
  key: string,
  reason: keyof typeof COOLDOWN_MS,
): MediaRotationState {
  const e = state.entries[key];
  if (!e) return state;
  e.cooldownUntil = new Date(Date.now() + (COOLDOWN_MS[reason] ?? COOLDOWN_MS.other)).toISOString();
  e.reason = reason;
  e.rotations += 1;
  const order = state.order.filter((k) => k !== key);
  order.push(key);
  return { ...state, order, entries: { ...state.entries, [key]: e } };
}

export function markUsed(state: MediaRotationState, key: string): MediaRotationState {
  const e = state.entries[key];
  if (!e) return state;
  e.lastUsedAt = new Date().toISOString();
  e.cooldownUntil = null;
  e.reason = null;
  return { ...state, entries: { ...state.entries, [key]: e } };
}

export function rotationView(state: MediaRotationState) {
  const now = Date.now();
  return state.order.map((k, i) => {
    const e = state.entries[k]!;
    const cat = MEDIA_MODELS.find((m) => keyOf(m.provider, m.model) === k);
    return {
      position: i + 1,
      key: k,
      provider: e.provider,
      model: e.model,
      kind: e.kind,
      label: cat?.label ?? e.model,
      available: isAvailable(e, now),
      active: state.activeKey === k,
      cooldownUntil: e.cooldownUntil ?? null,
      reason: e.reason ?? null,
      rotations: e.rotations,
      lastUsedAt: e.lastUsedAt ?? null,
    };
  });
}

export function catalogModel(key: string): MediaModel | undefined {
  return MEDIA_MODELS.find((m) => keyOf(m.provider, m.model) === key);
}
