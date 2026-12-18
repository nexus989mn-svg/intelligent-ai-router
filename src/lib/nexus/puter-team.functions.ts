// Aba "Time do Puter": ver e escolher quais IAs do Puter fazem cada parte do trabalho.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
const Role = z.enum(["design", "logic", "review", "vision", "reserve"]);

export const puterTeamGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const T = await import("./puter-team.server");
    const t = await T.puterTeam(admin);
    const st = await T.puterSettings(admin, true);
    const { data: p } = await admin.from("providers").select("status, last_error_at, enabled").eq("slug", "puter").maybeSingle();
    const noCredit = p?.status === "no_credit";
    return {
      hasKey: Boolean(await T.ensurePuterToken(admin)),
      account: await accountInfo(admin),
      enabled: st.enabled,
      live: t.live,
      models: t.models,
      auto: t.auto,
      team: t.team,
      overrides: st.roles,
      quota: noCredit ? "acabou" : p ? "ok" : "sem-provedor",
      quotaSince: noCredit ? p.last_error_at : null,
    };
  });

export const puterTeamSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        enabled: z.boolean(),
        roles: z.record(Role, z.array(z.string().min(1).max(120)).max(3)).default({}),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { SETTINGS_KEY, resetPuterCache } = await import("./puter-team.server");
    const roles = Object.fromEntries(Object.entries(data.roles).filter(([, v]) => v.length));
    const { error } = await admin
      .from("mq_settings")
      .upsert({ key: SETTINGS_KEY, value: { enabled: data.enabled, roles }, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    resetPuterCache();
    return { ok: true };
  });

export const puterTeamRefresh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { resetPuterCache } = await import("./puter-team.server");
    resetPuterCache();
    return { ok: true };
  });

/** Testa um modelo do Puter direto (sem cair em outro provedor). */
export const puterTeamTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ model: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: p } = await admin.from("providers").select("base_url").eq("slug", "puter").maybeSingle();
    const { ensurePuterToken } = await import("./puter-team.server");
    const key = await ensurePuterToken(admin);
    if (!key) return { ok: false, ms: 0, text: "Conecte sua conta do Puter nesta aba primeiro." };
    const base = (p?.base_url || "https://api.puter.com/puterai/openai/v1").replace(/\/$/, "");
    const t0 = Date.now();
    try {
      const r = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: data.model, messages: [{ role: "user", content: "Responda só: OK" }], max_tokens: 20 }),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok)
        return {
          ok: false,
          ms: Date.now() - t0,
          text: r.status === 402 ? "Cota do Puter acabou neste mês (volta na renovação mensal)." : `Erro ${r.status}: ${String(j?.error?.message ?? "").slice(0, 200)}`,
        };
      return { ok: true, ms: Date.now() - t0, text: String(j?.choices?.[0]?.message?.content ?? "").slice(0, 200) };
    } catch (e: any) {
      return { ok: false, ms: Date.now() - t0, text: String(e?.message ?? e) };
    }
  });

/** Cota do mês no Puter (valores em microcentavos: US$ 0,01 = 1.000.000). */
export const puterUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { parsePuterUsage, ensurePuterToken } = await import("./puter-team.server");
    const key = await ensurePuterToken(admin);
    if (!key) return { ok: false as const, reason: "Conecte sua conta do Puter nesta aba." };
    for (const url of ["https://api.puter.com/metering/usage", "https://api.puter.com/auth/get-monthly-usage"]) {
      try {
        const r = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
        if (!r.ok) continue;
        const u = parsePuterUsage(await r.json());
        if (u) return { ok: true as const, ...u };
      } catch {
        /* tenta o próximo */
      }
    }
    return { ok: false as const, reason: "O Puter não liberou a leitura da cota por esta chave. A situação (ativa ou acabou) aparece abaixo." };
  });

async function accountInfo(admin: any) {
  const { ACCOUNT_KEY } = await import("./puter-team.server");
  const { data } = await admin.from("mq_settings").select("value").eq("key", ACCOUNT_KEY).maybeSingle();
  return data?.value?.token ? { username: (data.value.username as string) ?? null, since: (data.value.saved_at as string) ?? null } : null;
}

/** Conecta a conta do Puter (login com e-mail feito no navegador): guarda o token e liga o provedor só para o time. */
export const puterConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ token: z.string().min(20).max(4000), username: z.string().max(120).nullable() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const base = "https://api.puter.com/puterai/openai/v1";
    // confere se o token vale antes de guardar
    const check = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${data.token}` } }).catch(() => null);
    if (!check || check.status === 401 || check.status === 403) throw new Error("O Puter recusou esse login. Entre de novo.");
    const { ACCOUNT_KEY, resetPuterCache } = await import("./puter-team.server");
    const { error } = await admin
      .from("mq_settings")
      .upsert({ key: ACCOUNT_KEY, value: { token: data.token, username: data.username, saved_at: new Date().toISOString() }, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    const { data: p } = await admin.from("providers").select("id").eq("slug", "puter").maybeSingle();
    const row = {
      name: "Puter (Claude, Codex, Gemini…)",
      base_url: base,
      secret_name: "PUTER_ACCOUNT",
      enabled: true,
      status: "active",
      default_model: "claude-sonnet-5",
      notes: "Conta conectada na aba Time do Puter. Só usado quando chamado pelo nome (time, skills).",
    };
    const r = p
      ? await admin.from("providers").update(row).eq("id", p.id)
      : await admin.from("providers").insert({ slug: "puter", queue_position: 999, ...row });
    if (r.error) throw new Error(r.error.message);
    resetPuterCache();
    return { ok: true };
  });

export const puterDisconnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { ACCOUNT_KEY, resetPuterCache } = await import("./puter-team.server");
    await admin.from("mq_settings").delete().eq("key", ACCOUNT_KEY);
    if (!process.env.PUTER_API_KEY) await admin.from("providers").update({ enabled: false, status: "disabled" }).eq("slug", "puter");
    resetPuterCache();
    (globalThis as any).__nexusPuterToken = undefined;
    return { ok: true };
  });
