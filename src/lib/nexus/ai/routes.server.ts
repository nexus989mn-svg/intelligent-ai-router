// Aplica a escolha de provedor/modelo por especialidade. Tudo aqui é ADITIVO: sem rota
// configurada, sem tabela ou com erro, a ordem original da fila é mantida.
import {
  routeTargets,
  type SpecialtyId,
  type SpecialtyRoute,
  type RouteTarget,
} from "./specialties";

const CACHE_MS = 30_000;
let cache: { at: number; rows: Map<string, SpecialtyRoute> } | null = null;

export function clearRouteCache() {
  cache = null;
}

export async function loadRoutes(admin: any): Promise<Map<string, SpecialtyRoute>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
  const rows = new Map<string, SpecialtyRoute>();
  try {
    const { data, error } = await admin.from("nexus_specialty_routes").select("*");
    if (!error)
      for (const r of data ?? [])
        rows.set(r.specialty, {
          specialty: r.specialty,
          provider_slug: r.provider_slug,
          model_id: r.model_id,
          fallbacks: Array.isArray(r.fallbacks) ? r.fallbacks : [],
          enabled: r.enabled !== false,
        });
  } catch {
    /* tabela ainda não criada: segue sem rotas */
  }
  cache = { at: Date.now(), rows };
  return rows;
}

export async function loadRoute(admin: any, specialty: SpecialtyId) {
  return (await loadRoutes(admin)).get(specialty) ?? null;
}

/**
 * Coloca os provedores escolhidos para a especialidade no começo da fila, cada um com o
 * modelo escolhido. O resto da fila continua depois, na ordem de antes (fallback normal).
 */
export function orderBySpecialty<T extends { slug: string }>(
  providers: T[],
  targets: RouteTarget[],
): { ordered: T[]; models: Map<string, string> } {
  const models = new Map<string, string>();
  if (!targets.length) return { ordered: providers, models };
  const first: T[] = [];
  for (const t of targets) {
    const p = providers.find((x) => x.slug === t.provider_slug);
    if (!p || models.has(p.slug)) continue;
    models.set(p.slug, t.model_id);
    first.push(p);
  }
  return { ordered: [...first, ...providers.filter((p) => !models.has(p.slug))], models };
}

export async function specialtyTargets(admin: any, specialty?: SpecialtyId | null) {
  if (!specialty) return [];
  return routeTargets(await loadRoute(admin, specialty));
}
