// Project Queue — fila CIRCULAR independente (não altera a fila principal do Gateway).
// Estado persistido em sr_settings (key = "rotation"): ordem circular + cooldowns.
import type { Candidate } from "./router";

export interface RotationEntry {
  key: string; // `${provider}|${model}`
  provider: string;
  model: string;
  cooldownUntil?: string | null;
  reason?: string | null;
  rotations: number;
  lastUsedAt?: string | null;
}

export interface RotationState {
  order: string[];
  entries: Record<string, RotationEntry>;
  /** Modelo ATIVO no momento (em execução na Project Queue). */
  activeKey?: string | null;
  updatedAt: string;
}

export const ROTATION_KEY = "rotation";
export const COOLDOWN_MS = {
  rate_limit: 5 * 60_000,
  no_credit: 6 * 60 * 60_000,
  auth: 30 * 60_000,
  other: 60_000,
} as const;

export const keyOf = (provider: string, model: string) => `${provider}|${model}`;

function empty(): RotationState {
  return { order: [], entries: {}, activeKey: null, updatedAt: new Date().toISOString() };
}

export async function loadRotation(admin: any): Promise<RotationState> {
  const { data } = await admin
    .from("sr_settings")
    .select("value")
    .eq("key", ROTATION_KEY)
    .maybeSingle();
  const v = (data?.value ?? null) as RotationState | null;
  if (!v || !Array.isArray(v.order)) return empty();
  return {
    order: v.order,
    entries: v.entries ?? {},
    activeKey: v.activeKey ?? null,
    updatedAt: v.updatedAt ?? new Date().toISOString(),
  };
}

export async function saveRotation(admin: any, state: RotationState) {
  state.updatedAt = new Date().toISOString();
  await admin
    .from("sr_settings")
    .upsert(
      { key: ROTATION_KEY, value: state as any, updated_at: state.updatedAt },
      { onConflict: "key" },
    );
}

/**
 * Atualizador inteligente da fila: sincroniza a rotação com os modelos gratuitos
 * realmente disponíveis (provedores ativos + secret configurado), mantendo a ordem
 * circular atual e inserindo novos modelos por ordem de score.
 */
export function syncRotation(
  state: RotationState,
  candidates: Candidate[],
): {
  state: RotationState;
  added: string[];
  removed: string[];
} {
  const available = new Map(candidates.map((c) => [keyOf(c.provider, c.model), c]));
  const added: string[] = [];
  const removed: string[] = [];

  // remove modelos que não estão mais disponíveis
  const order = state.order.filter((k) => {
    if (available.has(k)) return true;
    removed.push(k);
    delete state.entries[k];
    return false;
  });

  // adiciona novos (melhor score primeiro)
  for (const c of candidates) {
    const k = keyOf(c.provider, c.model);
    if (order.includes(k)) continue;
    order.push(k);
    added.push(k);
    state.entries[k] = {
      key: k,
      provider: c.provider,
      model: c.model,
      cooldownUntil: null,
      reason: null,
      rotations: 0,
      lastUsedAt: null,
    };
  }

  for (const k of order) {
    if (!state.entries[k]) {
      const c = available.get(k)!;
      state.entries[k] = {
        key: k,
        provider: c.provider,
        model: c.model,
        cooldownUntil: null,
        reason: null,
        rotations: 0,
        lastUsedAt: null,
      };
    }
  }

  state.order = order;
  return { state, added, removed };
}

const onCooldown = (e?: RotationEntry) =>
  !!e?.cooldownUntil && new Date(e.cooldownUntil).getTime() > Date.now();

/**
 * Aplica a ordem circular aos candidatos: disponíveis primeiro (na ordem da fila),
 * modelos em cooldown vão para o final (voltam naturalmente quando o limite renova).
 */
export function applyRotation(candidates: Candidate[], state: RotationState): Candidate[] {
  const byKey = new Map(candidates.map((c) => [keyOf(c.provider, c.model), c]));
  const ready: Candidate[] = [];
  const cooling: Candidate[] = [];
  for (const k of state.order) {
    const c = byKey.get(k);
    if (!c) continue;
    byKey.delete(k);
    (onCooldown(state.entries[k]) ? cooling : ready).push(c);
  }
  // candidatos ainda não presentes na rotação entram após os prontos
  return [...ready, ...byKey.values(), ...cooling];
}

/** Move o modelo para o FINAL da fila e aplica cooldown conforme o motivo. */
export function rotateToEnd(
  state: RotationState,
  provider: string,
  model: string,
  reason: keyof typeof COOLDOWN_MS | string,
): RotationState {
  const k = keyOf(provider, model);
  const ms = (COOLDOWN_MS as Record<string, number>)[reason] ?? COOLDOWN_MS.other;
  const entry: RotationEntry = state.entries[k] ?? {
    key: k,
    provider,
    model,
    rotations: 0,
    cooldownUntil: null,
    reason: null,
    lastUsedAt: null,
  };
  entry.rotations += 1;
  entry.reason = String(reason);
  entry.cooldownUntil = new Date(Date.now() + ms).toISOString();
  state.entries[k] = entry;
  state.order = [...state.order.filter((x) => x !== k), k];
  return state;
}

/** Marca uso bem-sucedido: modelo continua na fila, apenas registra e rotaciona suavemente. */
export function markUsed(state: RotationState, provider: string, model: string): RotationState {
  const k = keyOf(provider, model);
  const entry: RotationEntry = state.entries[k] ?? {
    key: k,
    provider,
    model,
    rotations: 0,
    cooldownUntil: null,
    reason: null,
    lastUsedAt: null,
  };
  entry.lastUsedAt = new Date().toISOString();
  entry.cooldownUntil = null;
  entry.reason = null;
  state.entries[k] = entry;
  if (!state.order.includes(k)) state.order.push(k);
  return state;
}

/** Marca o modelo como ATIVO (em execução) na Project Queue. */
export function setActive(state: RotationState, provider: string, model: string): RotationState {
  state.activeKey = keyOf(provider, model);
  return state;
}

/** Libera o modelo ativo (fim da execução). */
export function clearActive(state: RotationState): RotationState {
  state.activeKey = null;
  return state;
}

export function rotationView(state: RotationState) {
  return state.order.map((k, i) => {
    const e = state.entries[k];
    const available = !onCooldown(e);
    const active = state.activeKey === k;
    return {
      status: active ? ("ativo" as const) : available ? ("pronto" as const) : ("espera" as const),
      active,
      position: i + 1,
      key: k,
      provider: e?.provider ?? k.split("|")[0]!,
      model: e?.model ?? k.split("|")[1]!,
      available,
      cooldownUntil: e?.cooldownUntil ?? null,
      reason: e?.reason ?? null,
      rotations: e?.rotations ?? 0,
      lastUsedAt: e?.lastUsedAt ?? null,
    };
  });
}
