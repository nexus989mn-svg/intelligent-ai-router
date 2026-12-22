// V42 — quem pode o quê. Admin (você) pode tudo e vê tudo. Membro (até 5) só usa o que o admin liberou,
// só vê o que é dele e usa só as IAs dele (chaves próprias) e, se liberado, as "IAs da casa" com limite diário.
// Toda chamada de IA feita durante o pedido de um membro roda dentro do "escopo" dele (AsyncLocalStorage):
// o roteador lê o escopo sozinho, então nenhum caminho esquecido cai nas chaves do admin.
import { AsyncLocalStorage } from "node:async_hooks";

export type FeatureId = "chat" | "build" | "api" | "biblioteca" | "mesh3d" | "security_lab" | "media" | "film" | "design" | "agents";

/** Funções que o admin pode liberar. `ready` = já roda isolada com a IA do membro; o resto entra nas próximas versões. */
export const FEATURES: { id: FeatureId; label: string; hint: string; ready: boolean }[] = [
  { id: "chat", label: "Chat com IA", hint: "Conversar, anexar arquivos, buscar na web", ready: true },
  { id: "build", label: "Criar projeto", hint: "Site, sistema e modo livre (app, jogo, ferramenta), com o motor no GitHub dele", ready: true },
  { id: "api", label: "IAs por API", hint: "Chave de API própria para usar as IAs dele fora da Nexus", ready: true },
  { id: "biblioteca", label: "Biblioteca", hint: "Ver e usar a sua Biblioteca no chat (os projetos já usam por baixo dos panos)", ready: true },
  { id: "mesh3d", label: "Modelos 3D", hint: "Em breve: precisa rodar com a chave do membro", ready: false },
  { id: "security_lab", label: "Security Lab", hint: "Em breve: precisa rodar com a chave do membro", ready: false },
  { id: "media", label: "Imagem, voz e vídeo", hint: "Em breve: precisa rodar com a chave do membro", ready: false },
  { id: "film", label: "Filmes", hint: "Em breve", ready: false },
  { id: "design", label: "Design Studio", hint: "Em breve", ready: false },
  { id: "agents", label: "Agentes", hint: "Em breve", ready: false },
];
const READY = new Set(FEATURES.filter((f) => f.ready).map((f) => f.id));

export type MemberRow = {
  email: string;
  user_id: string | null;
  name: string | null;
  active: boolean;
  features: string[];
  house_ai: boolean;
  house_daily_limit: number;
  house_used: number;
  house_day: string;
  github_repo: string | null;
  github_ok_at: string | null;
};

export type Access = {
  userId: string;
  email: string | null;
  isAdmin: boolean;
  member: MemberRow | null;
  /** funções liberadas (admin: todas) */
  features: Set<string>;
};

/** Escopo de IA de um membro: quais provedores da casa ele pode usar e as chaves próprias (abertas só no servidor). */
export type GatewayAccess = {
  userId: string;
  house: string[];
  keys: Record<string, string>;
};

const scope = new AsyncLocalStorage<GatewayAccess | null>();
export const currentGatewayAccess = (): GatewayAccess | null => scope.getStore() ?? null;
export const runWithGatewayAccess = <T>(access: GatewayAccess | null, fn: () => T): T => scope.run(access, fn);

async function service() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export async function memberByUser(db: any, userId: string, email?: string | null): Promise<MemberRow | null> {
  const { data } = await db.from("nexus_members").select("*").eq("user_id", userId).maybeSingle();
  if (data) return data as MemberRow;
  if (!email) return null;
  // conta criada antes da ligação automática: liga pelo e-mail (só se ainda não tiver dono)
  const { data: byMail } = await db.from("nexus_members").select("*").eq("email", email.toLowerCase()).is("user_id", null).maybeSingle();
  if (!byMail) return null;
  await db.from("nexus_members").update({ user_id: userId, updated_at: new Date().toISOString() }).eq("email", byMail.email).is("user_id", null);
  return { ...(byMail as MemberRow), user_id: userId };
}

/** Lê o acesso de quem está logado (sem cobrar nada ainda). */
export async function getAccess(context: { supabase: any; userId: string; claims?: Record<string, any> }): Promise<Access> {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  const email = (context.claims?.email as string | undefined) ?? null;
  if (isAdmin) return { userId: context.userId, email, isAdmin: true, member: null, features: new Set(FEATURES.map((f) => f.id)) };
  const member = await memberByUser(await service(), context.userId, email);
  const features = new Set(member?.active ? member.features.filter((f) => READY.has(f as FeatureId)) : []);
  return { userId: context.userId, email: member?.email ?? email, isAdmin: false, member, features };
}

/** Exige a função. Admin: continua exigindo 2 etapas (requireAdmin). Membro: ativo e com a função liberada. */
export async function requireFeature(context: { supabase: any; userId: string; claims?: Record<string, any> }, feature: FeatureId): Promise<Access> {
  const acc = await getAccess(context);
  if (acc.isAdmin) {
    const { requireAdmin } = await import("./security.server");
    await requireAdmin(context);
    return acc;
  }
  if (!acc.member) throw new Error("Forbidden: esta conta não tem acesso à Nexus.");
  if (!acc.member.active) throw new Error("Forbidden: conta desativada pelo administrador.");
  if (!acc.features.has(feature)) throw new Error("Forbidden: função não liberada para a sua conta.");
  return acc;
}

/** IAs da casa = SÓ as contas da extensão (slug "ext-…"). Nenhum outro provedor do admin é compartilhado. */
export const isHouseSlug = (s: unknown): s is string => typeof s === "string" && /^ext-[a-z0-9][a-z0-9_-]{0,36}$/.test(s);

/** Contas da extensão que o admin liberou para os membros (settings.house_providers). */
export async function houseProviders(db: any): Promise<string[]> {
  const { data } = await db.from("settings").select("value").eq("key", "house_providers").maybeSingle();
  const v = data?.value;
  return Array.isArray(v) ? v.filter(isHouseSlug) : [];
}

/** true quando a chamada atual é de um membro (nada de conta do admin: Cloudflare, busca paga etc.). */
export function isMemberCall(): boolean {
  return currentGatewayAccess() != null;
}

/** Chaves de IA do usuário, abertas só aqui no servidor. */
export async function userAiKeys(db: any, userId: string): Promise<Record<string, string>> {
  const { data } = await db.from("nexus_user_secrets").select("slug, cipher").eq("user_id", userId).eq("kind", "ai");
  const { open, bindOf } = await import("./vault.server");
  const out: Record<string, string> = {};
  for (const r of (data ?? []) as any[]) {
    try {
      out[r.slug] = await open(r.cipher, bindOf(userId, "ai", r.slug));
    } catch {
      /* chave corrompida ou de outra conta: ignora */
    }
  }
  return out;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Escopo de IA de um membro (null = admin, usa a fila normal). */
export async function gatewayAccessFor(db: any, userId: string, member: MemberRow | null, isAdmin: boolean): Promise<GatewayAccess | null> {
  if (isAdmin) return null;
  const keys = await userAiKeys(db, userId);
  let house: string[] = [];
  if (member?.active && member.house_ai) {
    const used = member.house_day === today() ? member.house_used : 0;
    if (used < member.house_daily_limit) house = await houseProviders(db);
  }
  return { userId, house, keys };
}

/** Conta uma chamada às IAs da casa (zera a cada dia). */
export async function countHouseUse(userId: string) {
  try {
    const db = await service();
    const { data: m } = await db.from("nexus_members").select("house_used, house_day").eq("user_id", userId).maybeSingle();
    if (!m) return;
    const day = today();
    await db
      .from("nexus_members")
      .update({ house_used: m.house_day === day ? Number(m.house_used) + 1 : 1, house_day: day })
      .eq("user_id", userId);
  } catch {
    /* contagem nunca bloqueia a resposta */
  }
}

/** Para funções de servidor: exige a função e roda tudo no escopo de IA de quem pediu. */
export async function asUser<T>(context: { supabase: any; userId: string; claims?: Record<string, any> }, feature: FeatureId, fn: (acc: Access) => Promise<T>): Promise<T> {
  const acc = await requireFeature(context, feature);
  const ga = await gatewayAccessFor(await service(), acc.userId, acc.member, acc.isAdmin);
  return runWithGatewayAccess(ga, () => fn(acc));
}

/** Para a máquina do GitHub (sem sessão): escopo do dono do projeto. */
export async function gatewayAccessForOwner(db: any, ownerId: string | null): Promise<{ isAdmin: boolean; access: GatewayAccess | null; member: MemberRow | null }> {
  if (!ownerId) return { isAdmin: true, access: null, member: null };
  const { data: roles } = await db.from("user_roles").select("role").eq("user_id", ownerId);
  const isAdmin = ((roles ?? []) as any[]).some((r) => r.role === "admin");
  if (isAdmin) return { isAdmin: true, access: null, member: null };
  const member = await memberByUser(db, ownerId);
  // sem cadastro de membro ativo: escopo vazio (nenhuma IA), nunca as chaves do admin
  if (!member?.active) return { isAdmin: false, access: { userId: ownerId, house: [], keys: {} }, member };
  return { isAdmin: false, access: await gatewayAccessFor(db, ownerId, member, false), member };
}

/** Filtro de dono: admin vê tudo (opcionalmente um membro); membro só o dele. */
export function ownerFilter<Q extends { eq: (c: string, v: string) => Q }>(q: Q, column: string, acc: Access, onlyUser?: string | null): Q {
  if (!acc.isAdmin) return q.eq(column, acc.userId);
  return onlyUser ? q.eq(column, onlyUser) : q;
}
