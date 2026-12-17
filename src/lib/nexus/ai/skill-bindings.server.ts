// Ligação skill → especialidade / modelo gratuito / ferramentas. Sem tabela, nada muda.
export interface SkillBinding {
  skill_slug: string;
  specialty: string | null;
  provider_slug: string | null;
  model_id: string | null;
  tools: string[];
  requirements: string | null;
  limitations: string | null;
}

export async function loadSkillBindings(admin: any, slugs?: string[]): Promise<SkillBinding[]> {
  if (slugs && !slugs.length) return [];
  try {
    let q = admin.from("nexus_skill_bindings").select("*");
    if (slugs) q = q.in("skill_slug", slugs);
    const { data, error } = await q;
    if (error) return [];
    return (data ?? []) as SkillBinding[];
  } catch {
    return [];
  }
}
