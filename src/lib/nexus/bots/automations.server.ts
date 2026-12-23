// V46 — automações nativas dos agentes (sem n8n): avisar a equipe no WhatsApp, mandar mensagem ao cliente,
// lembrete antes do horário e webhook para outro sistema. Nunca travam o atendimento: falhou, registra e segue.
import { fillTemplate, localParts, parseConfig, type Automation } from "./engine";

export type BotEvent = "agendamento" | "cancelamento" | "humano" | "novo_contato" | "lembrete";
export type EventVars = { nome?: string | null; telefone?: string | null; servico?: string | null; data?: string | null; hora?: string | null; mensagem?: string | null; codigo?: string | null };

const DEFAULT_TEXT: Record<BotEvent, string> = {
  agendamento: "📅 Novo agendamento: {nome} ({telefone}) — {servico} em {data} às {hora}.",
  cancelamento: "❌ Cancelado: {nome} — {servico} em {data} às {hora}.",
  humano: "🙋 {nome} ({telefone}) pediu atendimento humano: \"{mensagem}\"",
  novo_contato: "👋 Novo contato: {nome} ({telefone}): \"{mensagem}\"",
  lembrete: "Oi {nome}! Lembrando do seu horário: {servico} em {data} às {hora}. Até lá!",
};

/** Manda texto pelo WhatsApp conectado no agente (WhatsApp Web ou API oficial). */
export async function sendFromBot(db: any, botId: string, to: string, text: string) {
  const digits = to.replace(/\D/g, "");
  if (!/^\d{10,15}$/.test(digits)) throw new Error("número inválido");
  const { data: n } = await db.from("nexus_wa_numbers").select("*").eq("bot_id", botId).eq("status", "conectado").order("provider", { ascending: false }).limit(1).maybeSingle();
  if (!n) throw new Error("nenhum WhatsApp conectado neste agente");
  const { open, bindOf } = await import("../vault.server");
  if (n.provider === "cloud") {
    const token = await open(n.cloud?.token_cipher ?? "", bindOf(n.owner_id, "wa", `${n.id}:token`));
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(n.cloud.phone_number_id)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: digits, type: "text", text: { body: text.slice(0, 4000) } }),
      signal: AbortSignal.timeout(15_000),
    });
    // a Meta só aceita texto livre até 24h depois da última mensagem da pessoa; fora disso precisa de modelo aprovado
    if (!r.ok) throw new Error(`Meta recusou (${r.status})`);
  } else {
    const { data: s } = await db.from("nexus_wa_servers").select("*").eq("id", n.server_id).maybeSingle();
    if (!s) throw new Error("servidor do WhatsApp não encontrado");
    const { callWaServer } = await import("./public.server");
    await callWaServer(s, "/send", { number: n.id, to: digits, text: text.slice(0, 4000) });
  }
  const month = new Date().toISOString().slice(0, 7);
  await db.from("nexus_wa_numbers").update({ month, sent_month: n.month === month ? (n.sent_month ?? 0) + 1 : 1 }).eq("id", n.id);
}

async function runOne(db: any, bot: { id: string; name: string }, a: Automation, event: BotEvent, v: EventVars) {
  const text = fillTemplate(a.message?.trim() || DEFAULT_TEXT[event], { ...v, agente: bot.name } as any);
  if (a.action === "avisar_whatsapp" && a.to) return sendFromBot(db, bot.id, a.to, text);
  if (a.action === "mensagem_cliente" && v.telefone) return sendFromBot(db, bot.id, v.telefone, text);
  if (a.action === "webhook" && a.url) {
    const { isPublicUrl } = await import("../web/web");
    if (!isPublicUrl(a.url)) throw new Error("endereço do webhook não permitido");
    const r = await fetch(a.url, { method: "POST", redirect: "error", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evento: event, agente: bot.name, ...v, texto: text }), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`webhook respondeu ${r.status}`);
  }
}

/** Dispara as automações do evento. Erros não sobem: vão para o log do agente. */
export async function fireAutomations(db: any, bot: { id: string; name: string; config: unknown }, event: Exclude<BotEvent, "lembrete">, vars: EventVars) {
  let list: Automation[] = [];
  try {
    list = parseConfig(bot.config).automations.filter((a) => a.on === event);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const a of list) {
    try {
      await runOne(db, bot, a, event, vars);
      out.push(`ok:${a.action}`);
    } catch (e: any) {
      out.push(`erro:${a.action}:${String(e?.message ?? e).slice(0, 120)}`);
    }
  }
  return out;
}

/** Dados de um agendamento para as mensagens. */
export async function bookingVars(db: any, bookingId: string, tz: string): Promise<EventVars> {
  const { data: b } = await db.from("nexus_bot_bookings").select("id, customer_name, customer_phone, starts_at, service_id").eq("id", bookingId).maybeSingle();
  if (!b) return {};
  const { data: s } = b.service_id ? await db.from("nexus_bot_services").select("name").eq("id", b.service_id).maybeSingle() : { data: null };
  const lp = localParts(new Date(b.starts_at), tz);
  return { nome: b.customer_name, telefone: b.customer_phone, servico: s?.name ?? "", data: lp.date.split("-").reverse().join("/"), hora: lp.time, codigo: String(b.id).slice(0, 8) };
}

/**
 * Lembretes antes do horário. Roda a cada sinal do servidor de WhatsApp (5 min) e pelo endereço
 * /api/public/bot/tick (cron-job.org), então não precisa de agendador próprio.
 */
export async function runReminders(db: any, now = new Date()) {
  const { data: bots } = await db.from("nexus_bots").select("id, name, config, status").eq("status", "ativo");
  let sent = 0;
  for (const bot of bots ?? []) {
    let cfg;
    try {
      cfg = parseConfig(bot.config);
    } catch {
      continue;
    }
    for (const a of cfg.automations.filter((x) => x.on === "lembrete")) {
      const until = new Date(now.getTime() + a.hoursBefore * 3600_000).toISOString();
      const { data: due } = await db.from("nexus_bot_bookings").select("id").eq("bot_id", bot.id).eq("status", "confirmado").is("reminded_at", null).gt("starts_at", now.toISOString()).lte("starts_at", until).limit(50);
      for (const b of due ?? []) {
        // marca antes de enviar: dois sinais ao mesmo tempo não mandam duas vezes
        const { data: claimed } = await db.from("nexus_bot_bookings").update({ reminded_at: now.toISOString() }).eq("id", b.id).is("reminded_at", null).select("id").maybeSingle();
        if (!claimed) continue;
        try {
          await runOne(db, bot, a.action === "avisar_whatsapp" ? a : { ...a, action: a.action === "webhook" ? "webhook" : "mensagem_cliente" }, "lembrete", await bookingVars(db, b.id, cfg.timezone));
          sent++;
        } catch (e) {
          if (process.env.NEXUS_DEBUG_REMINDERS) console.error("lembrete", e);
          /* sem WhatsApp ligado ou número inválido: não insiste */
        }
      }
    }
  }
  return { sent };
}
