// Garante que só modelos GRATUITOS sejam escolhidos (agentes, skills, especialidades).
import { isFreeModel } from "./capabilities";
import type { RouteTarget } from "./specialties";

export async function assertFreeTextModel(admin: any, t: RouteTarget | null | undefined) {
  if (!t || !t.provider_slug || !t.model_id) return;
  let free: boolean | null = null;
  try {
    const { data } = await admin
      .from("nexus_model_catalog")
      .select("free")
      .eq("provider_slug", t.provider_slug)
      .eq("model_id", t.model_id)
      .maybeSingle();
    free = data?.free ?? null;
  } catch {
    /* sem catálogo: decide pela regra do provedor */
  }
  if (!isFreeModel(t.provider_slug, t.model_id, free))
    throw new Error(`${t.model_id} não está liberado para a Nexus.`);
}
