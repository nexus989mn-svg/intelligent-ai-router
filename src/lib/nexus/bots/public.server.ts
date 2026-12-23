// V46 — portas públicas dos agentes: balão/API (/api/public/bot/<id>/…) e WhatsApp
// (API oficial da Meta e servidor de WhatsApp Web). Tudo por endereço aleatório do agente,
// com limite por IP, e os dados do banco só pelo servidor.
import { freeSlots, localParts, parseConfig, zonedToUtc, type Booking } from "./engine";
import type { BotRow } from "./runtime.server";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

function cors(req: Request, bot: { allowed_origins?: string[] | null }) {
  const origin = req.headers.get("origin") ?? "";
  const list = (bot.allowed_origins ?? []).filter(Boolean);
  const ok = !list.length || list.some((o) => o === origin);
  return { ok, headers: { "Access-Control-Allow-Origin": ok && origin ? origin : list.length ? list[0]! : "*", Vary: "Origin", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization" } };
}

async function botByPublic(d: any, publicId: string): Promise<(BotRow & { allowed_origins: string[] }) | null> {
  if (!/^[0-9a-f]{32}$/.test(publicId)) return null;
  const { data } = await d.from("nexus_bots").select("id, owner_id, name, public_id, status, config, model_test, model_prod, allowed_origins").eq("public_id", publicId).maybeSingle();
  return data && data.status !== "pausado" ? data : null;
}

/** /api/public/bot/<publicId>/<acao> */
export async function botPublicApi(request: Request, splat: string): Promise<Response> {
  const [publicId = "", action = ""] = splat.split("/");
  // /api/public/bot/tick — lembretes (cron-job.org a cada 5–10 min, com o cabeçalho x-nexus-token)
  if (publicId === "tick") {
    const token = process.env.NEXUS_GATEWAY_TOKEN;
    if (!token || !sameText(request.headers.get("x-nexus-token") ?? "", token)) return json({ error: "não autorizado" }, 401);
    const { runReminders } = await import("./automations.server");
    return json(await runReminders(await db()), 200);
  }
  const d = await db();
  const bot = await botByPublic(d, publicId);
  if (!bot) return json({ error: "Agente não encontrado" }, 404, { "Access-Control-Allow-Origin": "*" });
  const c = cors(request, bot);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: c.headers });
  const { rateLimit } = await import("../security.server");
  const limited = rateLimit(request, `bot:${publicId}:${action}`, action === "chat" || action === "book" ? 30 : 120);
  if (limited) return limited;
  const cfg = parseConfig(bot.config);
  const now = new Date();

  if (action === "widget.js") {
    const { widgetScript } = await import("./widget");
    const base = new URL(request.url).origin;
    return new Response(widgetScript(base, publicId), { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });
  }
  if (!c.ok) return json({ error: "Este site não está liberado para este agente." }, 403, c.headers);

  if (action === "info" && request.method === "GET") {
    const { data: services } = await d.from("nexus_bot_services").select("id, name, duration_min, price").eq("bot_id", bot.id).eq("active", true).order("name");
    return json({ name: bot.name, greeting: cfg.greeting, color: (cfg as any).color ?? null, booking: cfg.booking.enabled, services: cfg.booking.enabled ? services ?? [] : [] }, 200, c.headers);
  }

  if (action === "chat" && request.method === "POST") {
    const body: any = await request.json().catch(() => ({}));
    const text = String(body?.text ?? "").slice(0, 2000);
    // API: com a chave do dono (nxk_), o sistema dele escolhe o identificador do contato
    let channel: "web" | "api" = "web";
    let external = String(body?.visitor ?? "").replace(/[^\w-]/g, "").slice(0, 80);
    if (/^Bearer\s+nxk_/.test(request.headers.get("authorization") ?? "")) {
      const { apiAuth } = await import("../api/keys.server");
      const caller = await apiAuth(request, "chat");
      if (caller instanceof Response) return caller;
      if (caller.ownerId !== bot.owner_id) return json({ error: "Esta chave não é do dono deste agente." }, 403, c.headers);
      channel = "api";
      external = String(body?.contact ?? external).replace(/[^\w@.+-]/g, "").slice(0, 120);
    }
    if (!text || external.length < 4) return json({ error: "Mensagem ou visitante inválido" }, 400, c.headers);
    const { botTurn } = await import("./runtime.server");
    const r = await botTurn(d, bot, { channel, externalId: external, text, name: body?.name ?? null, phone: body?.phone ?? null });
    return json({ reply: r.reply, handoff: r.handoff }, 200, c.headers);
  }

  if (!cfg.booking.enabled) return json({ error: "Agendamento desligado" }, 404, c.headers);

  if (action === "slots" && request.method === "GET") {
    const u = new URL(request.url);
    const date = u.searchParams.get("date") ?? "";
    const { data: s } = await d.from("nexus_bot_services").select("id, duration_min").eq("bot_id", bot.id).eq("id", u.searchParams.get("service") ?? "").eq("active", true).maybeSingle();
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ slots: [] }, 200, c.headers);
    const from = zonedToUtc(date, "00:00", cfg.timezone).toISOString();
    const to = zonedToUtc(date, "23:59", cfg.timezone).toISOString();
    const { data: busy } = await d.from("nexus_bot_bookings").select("id, starts_at, ends_at, status").eq("bot_id", bot.id).eq("status", "confirmado").lt("starts_at", to).gt("ends_at", from);
    return json({ slots: freeSlots(cfg, s, (busy ?? []) as Booking[], date, now) }, 200, c.headers);
  }

  if (action === "book" && request.method === "POST") {
    const b: any = await request.json().catch(() => ({}));
    const name = String(b?.name ?? "").trim().slice(0, 120);
    const phone = String(b?.phone ?? "").replace(/[^\d+]/g, "").slice(0, 20);
    if (name.length < 2) return json({ error: "Informe seu nome." }, 400, c.headers);
    const { data: s } = await d.from("nexus_bot_services").select("id, name, duration_min").eq("bot_id", bot.id).eq("id", String(b?.service ?? "")).eq("active", true).maybeSingle();
    if (!s) return json({ error: "Serviço não encontrado." }, 400, c.headers);
    const date = String(b?.date ?? "");
    const time = String(b?.time ?? "");
    const from = zonedToUtc(date, "00:00", cfg.timezone).toISOString();
    const to = zonedToUtc(date, "23:59", cfg.timezone).toISOString();
    const { data: busy } = await d.from("nexus_bot_bookings").select("id, starts_at, ends_at, status").eq("bot_id", bot.id).eq("status", "confirmado").lt("starts_at", to).gt("ends_at", from);
    if (!freeSlots(cfg, s, (busy ?? []) as Booking[], date, now).includes(time)) return json({ error: "Esse horário não está mais livre. Escolha outro." }, 409, c.headers);
    const start = zonedToUtc(date, time, cfg.timezone);
    const end = new Date(start.getTime() + s.duration_min * 60_000);
    const { data: id, error } = await d.rpc("nexus_book_slot", { _bot: bot.id, _service: s.id, _contact: null, _name: name, _phone: phone || null, _start: start.toISOString(), _end: end.toISOString(), _source: "site", _notes: "" });
    if (error) return json({ error: /ocupado/.test(error.message) ? "Esse horário acabou de ser ocupado. Escolha outro." : "Não foi possível agendar." }, 409, c.headers);
    const lp = localParts(start, cfg.timezone);
    try {
      const { fireAutomations, bookingVars } = await import("./automations.server");
      await Promise.race([fireAutomations(d, bot, "agendamento", await bookingVars(d, String(id), cfg.timezone)), new Promise((r) => setTimeout(r, 6000))]);
    } catch {
      /* aviso não trava o agendamento */
    }
    return json({ ok: true, code: String(id).slice(0, 8), when: `${s.name} em ${lp.date.split("-").reverse().join("/")} às ${lp.time}` }, 200, c.headers);
  }

  return json({ error: "Rota desconhecida" }, 404, c.headers);
}

// ------------------------------------------------------------------------------------------------
// WhatsApp — API oficial da Meta (Cloud API): webhook por número
// ------------------------------------------------------------------------------------------------
async function hmacHex(secret: string, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const sameText = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
};

async function numberWithBot(d: any, numberId: string) {
  if (!/^[0-9a-f-]{36}$/.test(numberId)) return null;
  const { data: n } = await d.from("nexus_wa_numbers").select("*").eq("id", numberId).maybeSingle();
  if (!n) return null;
  const { data: bot } = await d.from("nexus_bots").select("id, owner_id, name, public_id, status, config, model_test, model_prod").eq("id", n.bot_id).maybeSingle();
  return bot ? { n, bot } : null;
}

async function countSent(d: any, n: any) {
  const month = new Date().toISOString().slice(0, 7);
  await d.from("nexus_wa_numbers").update(n.month === month ? { sent_month: (n.sent_month ?? 0) + 1, updated_at: new Date().toISOString() } : { month, sent_month: 1, updated_at: new Date().toISOString() }).eq("id", n.id);
}

/** /api/public/wa/cloud/<numberId> */
export async function waCloudWebhook(request: Request, numberId: string): Promise<Response> {
  const d = await db();
  const found = await numberWithBot(d, numberId);
  if (!found || found.n.provider !== "cloud") return new Response("not found", { status: 404 });
  const { n, bot } = found;
  const cloud = n.cloud ?? {};
  if (request.method === "GET") {
    // verificação do webhook pela Meta
    const u = new URL(request.url);
    if (u.searchParams.get("hub.mode") === "subscribe" && cloud.verify_token && sameText(u.searchParams.get("hub.verify_token") ?? "", String(cloud.verify_token)))
      return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
    return new Response("forbidden", { status: 403 });
  }
  const raw = await request.text();
  const { open, bindOf } = await import("../vault.server");
  if (cloud.app_secret_cipher) {
    const secret = await open(cloud.app_secret_cipher, bindOf(n.owner_id, "wa", `${n.id}:app`)).catch(() => "");
    const got = (request.headers.get("x-hub-signature-256") ?? "").replace(/^sha256=/, "");
    if (!secret || !sameText(got, await hmacHex(secret, raw))) return new Response("bad signature", { status: 401 });
  }
  let body: any = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("ok");
  }
  const token = cloud.token_cipher ? await open(cloud.token_cipher, bindOf(n.owner_id, "wa", `${n.id}:token`)).catch(() => "") : "";
  const { botTurn } = await import("./runtime.server");
  for (const entry of body?.entry ?? [])
    for (const ch of entry?.changes ?? [])
      for (const m of ch?.value?.messages ?? []) {
        if (m?.type !== "text" || !m?.from) continue;
        const name = ch?.value?.contacts?.find((x: any) => x.wa_id === m.from)?.profile?.name ?? null;
        const r = await botTurn(d, bot, { channel: "whatsapp", externalId: String(m.from), text: String(m.text?.body ?? ""), name, phone: String(m.from) });
        if (r.reply && token && cloud.phone_number_id) {
          const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(cloud.phone_number_id)}/messages`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ messaging_product: "whatsapp", to: m.from, type: "text", text: { body: r.reply.slice(0, 4000) } }),
          }).catch(() => null);
          if (res?.ok) await countSent(d, n);
          else await d.from("nexus_wa_numbers").update({ last_error: `envio falhou (${res?.status ?? "rede"})`, updated_at: new Date().toISOString() }).eq("id", n.id);
        }
      }
  return new Response("ok");
}

// ------------------------------------------------------------------------------------------------
// WhatsApp Web — conversa com o servidor de WhatsApp (Render/Northflank…), assinado com HMAC
// ------------------------------------------------------------------------------------------------
async function serverAuth(request: Request, raw: string) {
  const serverId = request.headers.get("x-nexus-server") ?? "";
  const ts = Number(request.headers.get("x-nexus-ts") ?? 0);
  const sig = request.headers.get("x-nexus-sig") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(serverId) || !ts || Math.abs(Date.now() - ts) > 5 * 60_000) return null;
  const d = await db();
  const { data: s } = await d.from("nexus_wa_servers").select("*").eq("id", serverId).maybeSingle();
  if (!s) return null;
  const { open, bindOf } = await import("../vault.server");
  const secret = await open(s.secret_cipher, bindOf(s.owner_id, "wa", `server:${s.id}`)).catch(() => "");
  if (!secret || !sameText(sig, await hmacHex(secret, `${ts}.${raw}`))) return null;
  return { d, s };
}

/** /api/public/wa/web/<acao>: o servidor de WhatsApp Web avisa status/QR, guarda sessão e entrega mensagens. */
export async function waWebApi(request: Request, action: string): Promise<Response> {
  const raw = request.method === "POST" ? await request.text() : "";
  const auth = await serverAuth(request, raw);
  if (!auth) return json({ error: "não autorizado" }, 401);
  const { d, s } = auth;
  const body: any = raw ? JSON.parse(raw) : {};
  const now = new Date().toISOString();
  await d.from("nexus_wa_servers").update({ last_seen: now, ...(action === "hello" ? { last_status: body?.status ?? null } : {}) }).eq("id", s.id);
  const { open, seal, bindOf } = await import("../vault.server");

  if (action === "hello") {
    // a cada sinal do servidor (5 min) a Nexus manda os lembretes que venceram
    try {
      const { runReminders } = await import("./automations.server");
      await Promise.race([runReminders(d), new Promise((r) => setTimeout(r, 8000))]);
    } catch {
      /* lembrete nunca atrapalha o servidor */
    }
    // o servidor (re)ligou: devolve os números dele com a sessão guardada para reconectar sem QR
    const { data: nums } = await d.from("nexus_wa_numbers").select("id, owner_id, session_cipher, status").eq("server_id", s.id).eq("provider", "web");
    const out = [];
    for (const n of nums ?? []) out.push({ id: n.id, session: n.session_cipher ? await open(n.session_cipher, bindOf(n.owner_id, "wa", `${n.id}:session`)).catch(() => null) : null, wanted: n.status !== "desconectado" || Boolean(n.session_cipher) });
    return json({ numbers: out });
  }
  const numberId = String(body?.number ?? "");
  const { data: n } = await d.from("nexus_wa_numbers").select("*").eq("id", numberId).eq("server_id", s.id).maybeSingle();
  if (!n) return json({ error: "número não é deste servidor" }, 404);

  if (action === "status") {
    const status = ["qr", "conectado", "desconectado", "erro"].includes(body?.status) ? body.status : "erro";
    await d.from("nexus_wa_numbers").update({ status, qr: status === "qr" ? String(body?.qr ?? "").slice(0, 4000) : null, ...(body?.phone ? { phone: String(body.phone).replace(/\D/g, "").slice(0, 15) } : {}), last_error: body?.error ? String(body.error).slice(0, 300) : null, ...(status === "desconectado" && body?.loggedOut ? { session_cipher: null } : {}), updated_at: now }).eq("id", n.id);
    return json({ ok: true });
  }
  if (action === "session") {
    const sess = typeof body?.session === "string" ? body.session : "";
    if (sess.length > 2_000_000) return json({ error: "sessão grande demais" }, 413);
    await d.from("nexus_wa_numbers").update({ session_cipher: sess ? await seal(sess, bindOf(n.owner_id, "wa", `${n.id}:session`)) : null, updated_at: now }).eq("id", n.id);
    return json({ ok: true });
  }
  if (action === "incoming") {
    const { data: bot } = await d.from("nexus_bots").select("id, owner_id, name, public_id, status, config, model_test, model_prod").eq("id", n.bot_id).maybeSingle();
    if (!bot) return json({ reply: null });
    const from = String(body?.from ?? "").replace(/\D/g, "").slice(0, 20);
    if (!from) return json({ reply: null });
    const { botTurn } = await import("./runtime.server");
    const r = await botTurn(d, bot, { channel: "whatsapp", externalId: from, text: String(body?.text ?? ""), name: body?.name ?? null, phone: from });
    if (r.reply) await countSent(d, n);
    return json({ reply: r.reply });
  }
  return json({ error: "ação desconhecida" }, 404);
}

/** Assina um pedido da Nexus para o servidor de WhatsApp (conectar, desconectar, enviar). */
export async function callWaServer(server: { id: string; url: string; owner_id: string; secret_cipher: string }, path: string, payload: unknown) {
  const { open, bindOf } = await import("../vault.server");
  const secret = await open(server.secret_cipher, bindOf(server.owner_id, "wa", `server:${server.id}`));
  const raw = JSON.stringify(payload ?? {});
  const ts = Date.now();
  const res = await fetch(`${server.url.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-nexus-ts": String(ts), "x-nexus-sig": await hmacHex(secret, `${ts}.${raw}`) },
    body: raw,
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? `servidor respondeu ${res.status}`);
  return data;
}
export { hmacHex };
