// V42 — membros (até 5) e "Minha conta". Admin libera e-mail, funções, IAs da casa e aprova peças.
// Cada membro cuida das chaves dele e da máquina do GitHub dele. Chave nenhuma volta para a tela.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
async function adminOnly(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
async function origin() {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return new URL(getRequest().url).origin;
  } catch {
    return "https://intelligent-ai-router.lovable.app";
  }
}

/** Como conseguir a chave de cada provedor (gratuitos primeiro). Só entram provedores que existem na Nexus. */
export const KEY_GUIDES: Record<string, { free: boolean; url: string; steps: string[] }> = {
  openrouter: { free: true, url: "https://openrouter.ai/keys", steps: ["Entre em openrouter.ai e crie a conta (pode ser com Google).", "Abra Keys → Create Key, dê um nome e copie.", "Os modelos que terminam em :free não cobram nada."] },
  groq: { free: true, url: "https://console.groq.com/keys", steps: ["Entre em console.groq.com e crie a conta.", "API Keys → Create API Key e copie.", "Plano gratuito com limite por minuto, muito rápido."] },
  gemini: { free: true, url: "https://aistudio.google.com/app/apikey", steps: ["Entre no Google AI Studio com sua conta Google.", "Get API key → Create API key e copie.", "Tem cota gratuita diária."] },
  mistral: { free: true, url: "https://console.mistral.ai/api-keys", steps: ["Entre em console.mistral.ai e crie a conta.", "Escolha o plano Experiment (gratuito).", "API Keys → Create new key e copie."] },
  deepseek: { free: true, url: "https://platform.deepseek.com", steps: ["Entre em platform.deepseek.com e crie a conta com o email.", "API Keys → Create new API key e copie.", "O cadastro dá crédito grátis (5M tokens por 30 dias); sem saldo ele só para, não cobra."] },
  cerebras: { free: true, url: "https://cloud.cerebras.ai", steps: ["Entre em cloud.cerebras.ai e crie a conta.", "API Keys → Generate e copie.", "Plano gratuito com limite diário."] },
  cohere: { free: true, url: "https://dashboard.cohere.com/api-keys", steps: ["Entre em dashboard.cohere.com e crie a conta.", "API Keys → copie a chave de teste (Trial)."] },
  github: { free: true, url: "https://github.com/settings/personal-access-tokens/new", steps: ["No GitHub, crie uma chave (fine-grained token).", "Em Account permissions, marque Models: Read-only.", "Gere e copie."] },
  sambanova: { free: true, url: "https://cloud.sambanova.ai/apis", steps: ["Entre em cloud.sambanova.ai e crie a conta.", "APIs → crie a chave e copie."] },
  nvidia: { free: true, url: "https://build.nvidia.com/settings/api-keys", steps: ["Entre em build.nvidia.com e crie a conta.", "Settings → API Keys → Generate e copie."] },
  huggingface: { free: true, url: "https://huggingface.co/settings/tokens", steps: ["Entre em huggingface.co e crie a conta.", "Settings → Access Tokens → New token (Read) e copie."] },
  deepinfra: { free: false, url: "https://deepinfra.com/dash/api_keys", steps: ["Entre em deepinfra.com e crie a conta.", "Dashboard → API Keys → New key. É pago por uso."] },
  fireworks: { free: false, url: "https://fireworks.ai/account/api-keys", steps: ["Entre em fireworks.ai e crie a conta.", "Account → API Keys → Create. Pago por uso (tem crédito inicial)."] },
  novita: { free: false, url: "https://novita.ai/settings/key-management", steps: ["Entre em novita.ai e crie a conta.", "Settings → Key Management → Add New Key. Pago por uso."] },
};
// provedores que não servem chave de membro (conta do admin, mídia ou configuração especial)
const NOT_FOR_MEMBERS = new Set(["puter", "omniroute", "cloudflare", "fal-ai", "pollinations"]);

// ---------------------------------------------------------------------------------------------
// Minha conta (admin e membro)
// ---------------------------------------------------------------------------------------------
export const myAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getAccess, FEATURES } = await import("./access.server");
    const acc = await getAccess(context as any);
    const m = acc.member;
    // V44: a chave de API do painel já fica pronta quando o membro entra
    if (m?.active && !acc.isAdmin) {
      const { ensureMemberKey } = await import("./member-api.server");
      await ensureMemberKey(await db(), acc.userId);
    }
    const today = new Date().toISOString().slice(0, 10);
    return {
      isAdmin: acc.isAdmin,
      email: acc.email,
      hasAccess: acc.isAdmin || Boolean(m?.active),
      features: [...acc.features],
      catalog: FEATURES,
      member: m
        ? {
            name: m.name,
            active: m.active,
            houseAi: m.house_ai,
            houseLimit: m.house_daily_limit,
            houseUsedToday: m.house_day === today ? m.house_used : 0,
            githubRepo: m.github_repo,
            githubOk: Boolean(m.github_ok_at),
          }
        : null,
    };
  });

export const myKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getAccess } = await import("./access.server");
    const acc = await getAccess(context as any);
    if (!acc.isAdmin && !acc.member?.active) throw new Error("Forbidden");
    const d = await db();
    const [{ data: provs }, { data: keys }] = await Promise.all([
      d.from("providers").select("slug, name, enabled, secret_name").order("queue_position"),
      d.from("nexus_user_secrets").select("slug, last4, updated_at").eq("user_id", acc.userId).eq("kind", "ai"),
    ]);
    const mine = new Map(((keys ?? []) as any[]).map((k) => [k.slug, k]));
    // a lista aparece toda, mas cada IA só funciona com a chave do próprio membro (nada da conta do admin)
    const rows = ((provs ?? []) as any[]).filter((p) => !NOT_FOR_MEMBERS.has(p.slug) && p.secret_name !== "KEYLESS" && !String(p.slug).startsWith("ext-"));
    return {
      providers: rows
        .map((p) => ({
          slug: p.slug as string,
          name: p.name as string,
          guide: KEY_GUIDES[p.slug] ?? null,
          saved: mine.has(p.slug) ? { last4: mine.get(p.slug).last4 as string, updatedAt: mine.get(p.slug).updated_at as string } : null,
        }))
        .sort((a, b) => Number(Boolean(b.guide?.free)) - Number(Boolean(a.guide?.free))),
      free: ((provs ?? []) as any[]).filter((p) => p.enabled && p.secret_name === "KEYLESS").map((p) => p.name as string),
    };
  });

export const mySaveKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,40}$/), key: z.string().trim().min(8).max(400) }).parse(d))
  .handler(async ({ context, data }) => {
    const { getAccess, runWithGatewayAccess } = await import("./access.server");
    const acc = await getAccess(context as any);
    if (!acc.member?.active) throw new Error(acc.isAdmin ? "O administrador usa as chaves do servidor (IA → Provedores)." : "Forbidden");
    if (NOT_FOR_MEMBERS.has(data.slug)) throw new Error("Este provedor não aceita chave de membro.");
    const d = await db();
    const { data: prov } = await d.from("providers").select("slug, secret_name, default_model").eq("slug", data.slug).maybeSingle();
    if (!prov || prov.secret_name === "KEYLESS") throw new Error("Provedor não encontrado.");
    // teste rápido com a própria chave, antes de guardar
    const { runGateway } = await import("./gateway");
    const test = await runWithGatewayAccess({ userId: acc.userId, house: [], keys: { [data.slug]: data.key } }, () =>
      runGateway(d, { messages: [{ role: "user", content: "Responda só: ok" }], max_tokens: 8, temperature: 0 } as any, {
        targets: [{ provider_slug: data.slug, model_id: prov.default_model ?? "" }],
        strictTargets: true,
      }),
    );
    const { seal, last4, bindOf } = await import("./vault.server");
    const { error } = await d.from("nexus_user_secrets").upsert(
      { user_id: acc.userId, kind: "ai", slug: data.slug, cipher: await seal(data.key, bindOf(acc.userId, "ai", data.slug)), last4: last4(data.key), updated_at: new Date().toISOString() },
      { onConflict: "user_id,kind,slug" },
    );
    if (error) throw new Error(error.message);
    return { ok: true, tested: test.ok, model: test.ok ? test.model : null, warning: test.ok ? null : "Guardei, mas o teste não respondeu agora (a chave pode estar sem cota ou o provedor fora do ar)." };
  });

export const myDeleteKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,40}$/) }).parse(d))
  .handler(async ({ context, data }) => {
    const d = await db();
    await d.from("nexus_user_secrets").delete().eq("user_id", context.userId).eq("kind", "ai").eq("slug", data.slug);
    return { ok: true };
  });

/** Liga a máquina do GitHub do membro: confere a chave, o repositório e instala o workflow. */
export const myGithubConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ repo: z.string().trim().max(201), token: z.string().trim().min(20).max(400) }).parse(d))
  .handler(async ({ context, data }) => {
    const { getAccess } = await import("./access.server");
    const acc = await getAccess(context as any);
    if (!acc.member?.active) throw new Error(acc.isAdmin ? "Sua máquina é a do servidor (GITHUB_FILM_TOKEN)." : "Forbidden");
    const repo = data.repo.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
    const { REPO_RE, installMotor } = await import("./member-github.server");
    if (!REPO_RE.test(repo)) throw new Error('Repositório no formato "usuario/nome", por exemplo maria/nexus-motor.');
    const r = await installMotor(data.token, repo, await origin());
    const d = await db();
    if (r.ok) {
      const { seal, last4, bindOf } = await import("./vault.server");
      await d.from("nexus_user_secrets").upsert(
        { user_id: acc.userId, kind: "github", slug: "motor", cipher: await seal(data.token, bindOf(acc.userId, "github", "motor")), last4: last4(data.token), label: repo, updated_at: new Date().toISOString() },
        { onConflict: "user_id,kind,slug" },
      );
      await d.from("nexus_members").update({ github_repo: repo, github_ok_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("user_id", acc.userId);
    }
    return r;
  });

// ---------------------------------------------------------------------------------------------
// Admin: membros
// ---------------------------------------------------------------------------------------------
const FeatureList = z.array(z.string().regex(/^[a-z_0-9]{2,30}$/)).max(20);

export const membersList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await adminOnly(context);
    const d = await db();
    const { houseProviders, FEATURES } = await import("./access.server");
    const [{ data: members }, { data: provs }, house, { data: pending }] = await Promise.all([
      d.from("nexus_members").select("*").order("created_at"),
      d.from("providers").select("slug, name, enabled, secret_name").order("queue_position"),
      houseProviders(d),
      d.from("mq_jobs").select("id, prompt, meta, created_at").eq("kind", "kit_component").eq("meta->>pending", "true").order("created_at", { ascending: false }).limit(50),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const usage = await Promise.all(
      ((members ?? []) as any[]).map(async (m) => {
        if (!m.user_id) return { projects: 0, conversations: 0, keys: 0 };
        const [p, c, k] = await Promise.all([
          d.from("mq_jobs").select("id", { count: "exact", head: true }).eq("kind", "build").eq("created_by", m.user_id),
          d.from("nexus_conversations").select("id", { count: "exact", head: true }).eq("user_id", m.user_id),
          d.from("nexus_user_secrets").select("id", { count: "exact", head: true }).eq("user_id", m.user_id).eq("kind", "ai"),
        ]);
        return { projects: p.count ?? 0, conversations: c.count ?? 0, keys: k.count ?? 0 };
      }),
    );
    return {
      features: FEATURES,
      house,
      // IAs da casa = só as contas da extensão (ext-…); nenhum outro provedor seu é compartilhado
      providers: ((provs ?? []) as any[]).filter((p) => p.enabled && String(p.slug).startsWith("ext-")).map((p) => ({ slug: p.slug as string, name: p.name as string })),
      members: ((members ?? []) as any[]).map((m, i) => ({
        email: m.email as string,
        name: m.name as string | null,
        userId: m.user_id as string | null,
        joined: Boolean(m.user_id),
        active: m.active as boolean,
        features: m.features as string[],
        houseAi: m.house_ai as boolean,
        houseLimit: m.house_daily_limit as number,
        houseUsedToday: m.house_day === today ? (m.house_used as number) : 0,
        githubRepo: m.github_repo as string | null,
        githubOk: Boolean(m.github_ok_at),
        invitedAt: m.invited_at as string | null,
        ...usage[i]!,
      })),
      pending: ((pending ?? []) as any[]).map((j) => ({ id: j.id as string, name: j.prompt as string, target: j.meta?.target as string, doc: String(j.meta?.doc ?? ""), owner: j.meta?.owner as string | null, code: String(j.meta?.code ?? "").slice(0, 4000) })),
    };
  });

export const memberInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ email: z.string().email().max(200), name: z.string().max(80).optional(), features: FeatureList.default(["chat", "build"]), houseAi: z.boolean().default(false), houseLimit: z.number().int().min(0).max(100000).default(200) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await adminOnly(context);
    const d = await db();
    const email = data.email.toLowerCase();
    const { FEATURES } = await import("./access.server");
    const ok = new Set(FEATURES.filter((f) => f.ready).map((f) => f.id as string));
    const { data: isAdminMail } = await d.from("nexus_allowed_emails").select("is_admin").eq("email", email).maybeSingle();
    if (isAdminMail?.is_admin) throw new Error("Esse e-mail é de administrador.");
    const { error } = await d.from("nexus_members").upsert(
      { email, name: data.name ?? null, features: data.features.filter((f) => ok.has(f)), house_ai: data.houseAi, house_daily_limit: data.houseLimit, active: true, updated_at: new Date().toISOString() },
      { onConflict: "email" },
    );
    if (error) throw new Error(/Limite de 5/.test(error.message) ? "Limite de 5 membros atingido (6 com você)." : error.message);
    // convite por e-mail: a pessoa confirma e cria a senha pelo link (conta só nasce com e-mail confirmado)
    const { data: inv, error: invErr } = await (d.auth.admin as any).inviteUserByEmail(email, { redirectTo: `${await origin()}/auth?convite=1` });
    let note = "Convite enviado por e-mail.";
    if (invErr) {
      if (/already|registered|exists/i.test(invErr.message)) note = "Essa pessoa já tem conta: o acesso foi liberado, é só ela entrar.";
      else note = `Acesso liberado, mas o e-mail de convite falhou (${invErr.message}). Ela pode usar "Esqueci a senha" na tela de entrada.`;
    } else if (inv?.user?.id) await d.from("nexus_members").update({ user_id: inv.user.id }).eq("email", email).is("user_id", null);
    await d.from("nexus_members").update({ invited_at: new Date().toISOString() }).eq("email", email);
    const { auditAdmin } = await import("./security.server");
    await auditAdmin(context.userId, "membro_convidado", { email });
    return { ok: true, note };
  });

export const memberUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ email: z.string().email(), name: z.string().max(80).optional(), active: z.boolean().optional(), features: FeatureList.optional(), houseAi: z.boolean().optional(), houseLimit: z.number().int().min(0).max(100000).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await adminOnly(context);
    const d = await db();
    const { FEATURES } = await import("./access.server");
    const ok = new Set(FEATURES.filter((f) => f.ready).map((f) => f.id as string));
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.name !== undefined) patch.name = data.name;
    if (data.active !== undefined) patch.active = data.active;
    if (data.features) patch.features = data.features.filter((f) => ok.has(f));
    if (data.houseAi !== undefined) patch.house_ai = data.houseAi;
    if (data.houseLimit !== undefined) patch.house_daily_limit = data.houseLimit;
    const { error } = await d.from("nexus_members").update(patch).eq("email", data.email.toLowerCase());
    if (error) throw new Error(error.message);
    const { auditAdmin } = await import("./security.server");
    await auditAdmin(context.userId, "membro_alterado", { email: data.email, ...patch });
    return { ok: true };
  });

/** Remove o membro: tira da lista, bloqueia a entrada e apaga as chaves dele. Projetos e conversas ficam com você. */
export const memberRemove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().email() }).parse(d))
  .handler(async ({ context, data }) => {
    await adminOnly(context);
    const d = await db();
    const email = data.email.toLowerCase();
    const { data: m } = await d.from("nexus_members").select("user_id").eq("email", email).maybeSingle();
    if (m?.user_id) {
      await d.from("nexus_user_secrets").delete().eq("user_id", m.user_id);
      await (d.auth.admin as any).updateUserById(m.user_id, { ban_duration: "876000h" }).catch(() => undefined);
    }
    await d.from("nexus_members").delete().eq("email", email);
    await d.from("nexus_allowed_emails").delete().eq("email", email).eq("is_admin", false);
    const { auditAdmin } = await import("./security.server");
    await auditAdmin(context.userId, "membro_removido", { email });
    return { ok: true };
  });

/** IAs da casa: provedores seus que os membros com "IAs da casa" ligadas podem usar (com limite diário). */
export const houseSet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ slugs: z.array(z.string().regex(/^ext-[a-z0-9][a-z0-9_-]{0,36}$/, "Só contas da extensão podem ser compartilhadas")).max(30) }).parse(d))
  .handler(async ({ context, data }) => {
    await adminOnly(context);
    const d = await db();
    const { error } = await d.from("settings").upsert({ key: "house_providers", value: data.slugs, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Peça aprendida num projeto de membro: aprovar (entra no kit de todos) ou recusar (apaga). */
export const componentReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => {
    await adminOnly(context);
    const d = await db();
    const { data: j } = await d.from("mq_jobs").select("kind, meta").eq("id", data.id).single();
    if (j?.kind !== "kit_component" || !j.meta?.pending) throw new Error("Peça não está para aprovar.");
    if (!data.approve) await d.from("mq_jobs").delete().eq("id", data.id);
    else await d.from("mq_jobs").update({ meta: { ...j.meta, pending: false, active: true, approved_by: context.userId } }).eq("id", data.id);
    return { ok: true };
  });
