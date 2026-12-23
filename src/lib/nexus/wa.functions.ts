// V46 — WhatsApp dos agentes: servidores (teste grátis / clientes 24h no Render), números (WhatsApp Web
// pelo QR Code ou API oficial da Meta). A Nexus cria o servidor no Render sozinha, com a sua confirmação.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
async function who(context: any) {
  const { requireFeature, getAccess } = await import("./access.server");
  // Agentes ou AI OS: qualquer uma das duas caixinhas dá acesso (cada um só vê os seus)
  const pre = await getAccess(context);
  const acc = await requireFeature(context, pre.isAdmin || pre.features.has("agents") ? "agents" : "ai_os");
  return { userId: acc.userId as string, isAdmin: acc.isAdmin };
}
const Id = z.string().uuid();
/** Chave do Render nos segredos: RENDER_API_KEY ou qualquer segredo com chave do Render (começa com rnd_). */
function renderKey(): string {
  if (process.env.RENDER_API_KEY) return process.env.RENDER_API_KEY;
  for (const [k, v] of Object.entries(process.env)) if (/render/i.test(k) && typeof v === "string" && /^rnd_[A-Za-z0-9]{10,}$/.test(v.trim())) return v.trim();
  for (const v of Object.values(process.env)) if (typeof v === "string" && /^rnd_[A-Za-z0-9]{20,}$/.test(v.trim())) return v.trim();
  return "";
}
const randHex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function origin() {
  const { getRequest } = await import("@tanstack/react-start/server");
  return new URL(getRequest().url).origin;
}

// ------------------------------------------------------------------------------------------------
// Servidores
// ------------------------------------------------------------------------------------------------
export const waServers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await who(context);
    const d = await db();
    const { data, error } = await d.from("nexus_wa_servers").select("id, name, url, tier, last_seen, last_status, created_at").eq("owner_id", me.userId).order("created_at");
    if (error) return { rows: [], error: /nexus_wa/.test(error.message) ? "Rode o SQL da V46 no banco." : error.message, render: Boolean(renderKey()) };
    const { data: nums } = await d.from("nexus_wa_numbers").select("server_id").eq("owner_id", me.userId).eq("provider", "web");
    // saúde: o servidor avisa a cada 5 min; mais de 12 min sem notícia = caiu
    const rows = (data ?? []).map((s: any) => ({ ...s, numbers: (nums ?? []).filter((n: any) => n.server_id === s.id).length, online: Boolean(s.last_seen && Date.now() - new Date(s.last_seen).getTime() < 12 * 60_000) }));
    return { rows, error: null, render: Boolean(renderKey()) };
  });

/** Servidor já existente (você subiu à mão): gera o segredo e mostra as variáveis para colar nele. */
export const waServerAdd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ name: z.string().trim().min(2).max(60), url: z.string().trim().regex(/^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/?$/), tier: z.enum(["teste", "clientes"]) }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { seal, bindOf } = await import("./vault.server");
    const secret = randHex(32);
    const id = crypto.randomUUID();
    const { error } = await d.from("nexus_wa_servers").insert({ id, owner_id: me.userId, name: data.name, url: data.url.replace(/\/$/, ""), tier: data.tier, secret_cipher: await seal(secret, bindOf(me.userId, "wa", `server:${id}`)) });
    if (error) throw new Error(error.message);
    return { id, env: { NEXUS_URL: await origin(), WA_SERVER_ID: id, WA_SECRET: secret } };
  });

/**
 * Cria o servidor no Render pela API (repositório da Nexus, pasta tools/whatsapp-server).
 * "teste" = plano gratuito (dorme sem acesso; para testes). "clientes" = plano pago (24h, não dorme).
 * Só cria com confirm=true (a tela mostra o plano antes).
 */
export const waServerProvision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tier: z.enum(["teste", "clientes"]), confirm: z.literal(true), plan: z.enum(["free", "starter", "standard"]).optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    if (!me.isAdmin) throw new Error("Só o administrador cria servidores.");
    const key = renderKey();
    if (!key) throw new Error("Cole a chave de API do Render nos segredos da Nexus com o nome RENDER_API_KEY (Render → Account Settings → API Keys).");
    const plan = data.plan ?? (data.tier === "clientes" ? "starter" : "free");
    const repo = process.env.NEXUS_REPO_URL || "https://github.com/nexus989mn-svg/intelligent-ai-router";
    const api = (path: string, init: RequestInit = {}) =>
      fetch(`https://api.render.com/v1${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(30_000) }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`Render: ${j?.message ?? r.status}`);
        return j;
      });
    const owners: any[] = await api("/owners?limit=5");
    const ownerId = owners?.[0]?.owner?.id ?? owners?.[0]?.id;
    if (!ownerId) throw new Error("Não achei a sua conta no Render com essa chave.");
    const d = await db();
    const { seal, bindOf } = await import("./vault.server");
    const secret = randHex(32);
    const id = crypto.randomUUID();
    const name = `nexus-whatsapp-${data.tier}-${id.slice(0, 6)}`;
    const { error } = await d.from("nexus_wa_servers").insert({ id, owner_id: me.userId, name, url: `https://${name}.onrender.com`, tier: data.tier, secret_cipher: await seal(secret, bindOf(me.userId, "wa", `server:${id}`)) });
    if (error) throw new Error(error.message);
    const envVars = [
      { key: "NEXUS_URL", value: await origin() },
      { key: "WA_SERVER_ID", value: id },
      { key: "WA_SECRET", value: secret },
      { key: "WA_MAX_NUMBERS", value: plan === "free" ? "3" : plan === "starter" ? "15" : "40" },
    ];
    try {
      // V48: reaproveita o serviço do OmniRoute que já existe no Render (vira o servidor do WhatsApp)
      const list: any[] = await api("/services?limit=50").catch(() => []);
      const old = (list ?? []).map((x: any) => x.service ?? x).find((x: any) => x?.name === "nexus-omniroute" || x?.rootDir === "tools/omniroute-render");
      if (old?.id) {
        await api(`/services/${old.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: "nexus-whatsapp",
            rootDir: "tools/whatsapp-server",
            autoDeploy: "yes",
            serviceDetails: { ...(plan !== "free" ? { plan } : {}), healthCheckPath: "/health", envSpecificDetails: { dockerfilePath: "./Dockerfile", dockerContext: "." } },
          }),
        });
        await api(`/services/${old.id}/env-vars`, { method: "PUT", body: JSON.stringify(envVars) });
        if (old.suspended === "suspended") await api(`/services/${old.id}/resume`, { method: "POST" }).catch(() => undefined);
        await api(`/services/${old.id}/deploys`, { method: "POST", body: JSON.stringify({ clearCache: "clear" }) });
        const url = old.serviceDetails?.url ?? `https://${old.slug ?? "nexus-omniroute"}.onrender.com`;
        await d.from("nexus_wa_servers").update({ url, name: "nexus-whatsapp" }).eq("id", id);
        return { id, name: "nexus-whatsapp (era o OmniRoute)", plan, url, dashboard: old.dashboardUrl ?? null };
      }
      const made = await api("/services", {
        method: "POST",
        body: JSON.stringify({
          type: "web_service",
          name,
          ownerId,
          repo,
          branch: "main",
          rootDir: "tools/whatsapp-server",
          autoDeploy: "yes",
          serviceDetails: { runtime: "docker", plan, region: "oregon", healthCheckPath: "/health", envSpecificDetails: { dockerfilePath: "./Dockerfile", dockerContext: "." } },
          envVars,
        }),
      });
      const url = made?.service?.serviceDetails?.url ?? made?.serviceDetails?.url;
      if (url) await d.from("nexus_wa_servers").update({ url }).eq("id", id);
      return { id, name, plan, url: url ?? null, dashboard: made?.service?.dashboardUrl ?? made?.dashboardUrl ?? null };
    } catch (e) {
      await d.from("nexus_wa_servers").delete().eq("id", id);
      throw e;
    }
  });

export const waServerDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { count } = await d.from("nexus_wa_numbers").select("id", { count: "exact", head: true }).eq("server_id", data.id);
    if ((count ?? 0) > 0) throw new Error("Mude os números deste servidor para outro antes de remover.");
    await d.from("nexus_wa_servers").delete().eq("id", data.id).eq("owner_id", me.userId);
    return { ok: true, note: "Removido da Nexus. Se ele foi criado no Render, apague o serviço lá também para não ser cobrado." };
  });

// ------------------------------------------------------------------------------------------------
// Números
// ------------------------------------------------------------------------------------------------
async function myNumber(d: any, owner: string, id: string) {
  const { data } = await d.from("nexus_wa_numbers").select("*").eq("id", id).eq("owner_id", owner).maybeSingle();
  if (!data) throw new Error("Número não encontrado.");
  return data;
}
async function myServer(d: any, owner: string, id: string) {
  const { data } = await d.from("nexus_wa_servers").select("*").eq("id", id).eq("owner_id", owner).maybeSingle();
  if (!data) throw new Error("Servidor não encontrado.");
  return data;
}

/** WhatsApp Web: cria o número no servidor escolhido e já pede o QR Code. */
export const waNumberWeb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ botId: Id, serverId: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { data: bot } = await d.from("nexus_bots").select("id").eq("id", data.botId).eq("owner_id", me.userId).maybeSingle();
    if (!bot) throw new Error("Agente não encontrado.");
    const s = await myServer(d, me.userId, data.serverId);
    const { data: n, error } = await d.from("nexus_wa_numbers").insert({ owner_id: me.userId, bot_id: bot.id, provider: "web", server_id: s.id, status: "desconectado" }).select("*").single();
    if (error) throw new Error(error.message);
    const { callWaServer } = await import("./bots/public.server");
    await callWaServer(s, "/connect", { number: n.id, session: null }).catch((e) => {
      throw new Error(`O servidor ${s.name} não respondeu (${e.message}). Se ele é gratuito, pode estar dormindo: tente de novo em 1 minuto.`);
    });
    return { id: n.id };
  });

/** Liga de novo (usando a sessão guardada) ou muda o número de servidor sem novo QR. */
export const waNumberConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, serverId: Id.optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const n = await myNumber(d, me.userId, data.id);
    if (n.provider !== "web") throw new Error("Este número usa a API oficial (não tem QR).");
    const { callWaServer } = await import("./bots/public.server");
    const { open, bindOf } = await import("./vault.server");
    if (data.serverId && data.serverId !== n.server_id) {
      const old = n.server_id ? await myServer(d, me.userId, n.server_id).catch(() => null) : null;
      if (old) await callWaServer(old, "/disconnect", { number: n.id, logout: false }).catch(() => undefined);
      await d.from("nexus_wa_numbers").update({ server_id: data.serverId }).eq("id", n.id);
      n.server_id = data.serverId;
    }
    const s = await myServer(d, me.userId, n.server_id);
    const session = n.session_cipher ? await open(n.session_cipher, bindOf(n.owner_id, "wa", `${n.id}:session`)).catch(() => null) : null;
    await callWaServer(s, "/connect", { number: n.id, session });
    return { ok: true };
  });

export const waNumberDisconnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, logout: z.boolean().default(false), remove: z.boolean().default(false) }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const n = await myNumber(d, me.userId, data.id);
    if (n.provider === "web" && n.server_id) {
      const s = await myServer(d, me.userId, n.server_id).catch(() => null);
      if (s) {
        const { callWaServer } = await import("./bots/public.server");
        await callWaServer(s, "/disconnect", { number: n.id, logout: data.logout || data.remove }).catch(() => undefined);
      }
    }
    if (data.remove) await d.from("nexus_wa_numbers").delete().eq("id", n.id);
    else await d.from("nexus_wa_numbers").update({ status: "desconectado", qr: null, ...(data.logout ? { session_cipher: null } : {}) }).eq("id", n.id);
    return { ok: true };
  });

export const waNumberStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const n = await myNumber(await db(), me.userId, data.id);
    return { status: n.status as string, qr: n.qr as string | null, phone: n.phone as string | null, error: n.last_error as string | null, sentMonth: n.sent_month as number };
  });

/** API oficial da Meta: guarda o token (cifrado) e devolve o endereço do webhook + o código de verificação. */
export const waNumberCloud = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ botId: Id, phoneNumberId: z.string().regex(/^\d{5,30}$/), token: z.string().trim().min(20).max(1000), appSecret: z.string().trim().max(200).optional(), phone: z.string().regex(/^\d{8,15}$/).optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { data: bot } = await d.from("nexus_bots").select("id").eq("id", data.botId).eq("owner_id", me.userId).maybeSingle();
    if (!bot) throw new Error("Agente não encontrado.");
    // confere o token na Meta antes de guardar
    const chk = await fetch(`https://graph.facebook.com/v21.0/${data.phoneNumberId}?fields=display_phone_number`, { headers: { Authorization: `Bearer ${data.token}` } }).catch(() => null);
    if (!chk?.ok) throw new Error("A Meta recusou esse token ou o ID do número. Confira no painel do WhatsApp (Meta for Developers).");
    const info: any = await chk.json().catch(() => ({}));
    const { seal, bindOf } = await import("./vault.server");
    const id = crypto.randomUUID();
    const verify = randHex(16);
    const cloud = {
      phone_number_id: data.phoneNumberId,
      verify_token: verify,
      token_cipher: await seal(data.token, bindOf(me.userId, "wa", `${id}:token`)),
      ...(data.appSecret ? { app_secret_cipher: await seal(data.appSecret, bindOf(me.userId, "wa", `${id}:app`)) } : {}),
    };
    const phone = (data.phone ?? String(info?.display_phone_number ?? "")).replace(/\D/g, "") || null;
    const { error } = await d.from("nexus_wa_numbers").insert({ id, owner_id: me.userId, bot_id: bot.id, provider: "cloud", phone: phone && /^\d{8,15}$/.test(phone) ? phone : null, status: "conectado", cloud });
    if (error) throw new Error(error.message);
    return { id, webhook: `${await origin()}/api/public/wa/cloud/${id}`, verifyToken: verify };
  });
