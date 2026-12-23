// Carrega skills do banco (com cache curto) e registra uso. Server-only.
import { pickSkills, type SkillRow } from "./skills";

let cache: { at: number; rows: SkillRow[] } | null = null;

export function invalidateSkillsCache() {
  cache = null;
}

const memberCache = new Map<string, { at: number; rows: SkillRow[] }>();

/** V44: skills do membro. Na primeira vez copia as suas skills ativas para ele (depois ele edita as dele). */
export async function memberSkills(admin: any, userId: string): Promise<(SkillRow & { id?: string; origin?: string; updated_at?: string })[]> {
  const cols = "id, slug, name, description, category, triggers, instructions, applies_to, enabled, origin, updated_at";
  try {
    const { data: m } = await admin.from("nexus_members").select("skills_seeded_at").eq("user_id", userId).maybeSingle();
    if (m && !m.skills_seeded_at) {
      const { data: mine } = await admin.from("nexus_skills").select("slug, name, description, category, triggers, instructions, applies_to").eq("enabled", true);
      const rows = ((mine ?? []) as any[]).slice(0, 150).map((r) => ({ ...r, owner_id: userId, origin: "copia", enabled: true }));
      if (rows.length) await admin.from("nexus_member_skills").upsert(rows, { onConflict: "owner_id,slug", ignoreDuplicates: true });
      await admin.from("nexus_members").update({ skills_seeded_at: new Date().toISOString() }).eq("user_id", userId);
      memberCache.delete(userId);
    }
    const { data, error } = await admin.from("nexus_member_skills").select(cols).eq("owner_id", userId).order("category").order("name");
    if (error) return [];
    return (data ?? []) as any[];
  } catch {
    return [];
  }
}

export function invalidateMemberSkills(userId: string) {
  memberCache.delete(userId);
}

export async function loadSkills(admin: any): Promise<SkillRow[]> {
  // V44: no pedido de um membro, valem as skills DELE (nunca as suas)
  const { currentGatewayAccess } = await import("./access.server");
  const who = currentGatewayAccess();
  if (who) {
    const hit = memberCache.get(who.userId);
    if (hit && Date.now() - hit.at < 60_000) return hit.rows;
    const rows = (await memberSkills(admin, who.userId)) as SkillRow[];
    memberCache.set(who.userId, { at: Date.now(), rows });
    return rows;
  }
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  try {
    const { data, error } = await admin
      .from("nexus_skills")
      .select("slug, name, description, category, triggers, instructions, applies_to, enabled");
    if (error) return cache?.rows ?? [];
    cache = { at: Date.now(), rows: (data ?? []) as SkillRow[] };
    return cache.rows;
  } catch {
    return [];
  }
}

export async function selectSkills(
  admin: any,
  text: string,
  scope: "chat" | "api",
  forced?: string[],
) {
  const rows = await loadSkills(admin);
  return pickSkills(rows, text, { scope, forced, max: 2 });
}

export async function markSkillsUsed(admin: any, slugs: string[]) {
  if (!slugs.length) return;
  const { currentGatewayAccess } = await import("./access.server");
  if (currentGatewayAccess()) return; // contagem é do seu painel
  try {
    for (const slug of slugs) {
      const { data } = await admin
        .from("nexus_skills")
        .select("uses")
        .eq("slug", slug)
        .maybeSingle();
      await admin
        .from("nexus_skills")
        .update({ uses: (data?.uses ?? 0) + 1, last_used_at: new Date().toISOString() })
        .eq("slug", slug);
    }
  } catch {
    /* estatística nunca bloqueia */
  }
}

/** Opt-in da API: só quando o app pede (nexus_skills: "auto" ou cabeçalho x-nexus-skills). */
export function wantsApiSkills(request: Request, body: any) {
  const h = (request.headers.get("x-nexus-skills") || "").toLowerCase();
  return (
    body?.nexus_skills === "auto" || body?.nexus_skills === true || h === "auto" || h === "true"
  );
}

export async function withApiSkills(
  admin: any,
  messages: any[],
  opts: { agent?: string | null } = {},
): Promise<{ messages: any[]; used: string[] }> {
  const { buildSkillSystemPrompt, pickAgentSkills } = await import("./skills");
  const text = messages
    .filter((m) => m?.role === "user")
    .slice(-2)
    .map((m) =>
      typeof m.content === "string"
        ? m.content
        : Array.isArray(m.content)
          ? m.content.map((c: any) => c?.text ?? "").join(" ")
          : "",
    )
    .join("\n");
  const picked = opts.agent
    ? pickAgentSkills(await loadSkills(admin), text, opts.agent)
    : await selectSkills(admin, text, "api");
  if (!picked.length) return { messages, used: [] };
  // agente da CODFAX: texto curto (cada token conta); app comum: como antes
  const content = buildSkillSystemPrompt(picked, { persona: false, budget: opts.agent ? 1600 : 6000 });
  const used = picked.map((s) => s.slug);
  const first = messages[0];
  if (opts.agent && first?.role === "system" && typeof first.content === "string")
    return { messages: [{ ...first, content: `${first.content}\n\n${content}` }, ...messages.slice(1)], used };
  return { messages: [{ role: "system", content }, ...messages], used };
}
