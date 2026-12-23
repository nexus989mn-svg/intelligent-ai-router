// V46 — o agente atendendo de verdade (servidor): guarda a conversa, monta a memória, chama a IA com
// ferramentas, executa as ferramentas (agenda, ações, transferência) e confere a resposta antes de enviar.
import {
  actionRequest,
  freeSlots,
  guardReply,
  isOpenNow,
  localParts,
  needsSummary,
  parseConfig,
  pickKnowledge,
  recentWindow,
  systemPrompt,
  toolsFor,
  wantsHuman,
  zonedToUtc,
  type BotConfig,
  type Booking,
  type Msg,
  type Service,
} from "./engine";

export type BotRow = {
  id: string;
  owner_id: string;
  name: string;
  public_id: string;
  status: "teste" | "ativo" | "pausado";
  config: unknown;
  model_test: { provider_slug: string; model_id: string } | null;
  model_prod: { provider_slug: string; model_id: string } | null;
};
export type Channel = "teste" | "web" | "api" | "whatsapp";
/** Automações do evento (aviso na equipe, webhook…). Nunca no canal de teste: ataques do teste de segurança não disparam nada. Espera no máximo 6 s. */
async function fire(db: any, bot: BotRow, channel: Channel, internalCall: boolean, event: "agendamento" | "cancelamento" | "humano" | "novo_contato", vars: Record<string, any>) {
  if (channel === "teste" || internalCall) return;
  try {
    const { fireAutomations } = await import("./automations.server");
    await Promise.race([fireAutomations(db, bot, event, vars), new Promise((r) => setTimeout(r, 6000))]);
  } catch {
    /* automação nunca derruba o atendimento */
  }
}

export type TurnResult = { reply: string | null; handoff: boolean; contactId: string; booked?: string | null; model?: string | null; error?: string | null };

const MAX_TOOL_ROUNDS = 4;

async function contactFor(db: any, botId: string, channel: Channel, externalId: string, extra: { name?: string | null; phone?: string | null } = {}) {
  const ext = String(externalId).slice(0, 120);
  const { data: found } = await db.from("nexus_bot_contacts").select("*").eq("bot_id", botId).eq("channel", channel).eq("external_id", ext).maybeSingle();
  if (found) return found;
  const { data: made, error } = await db
    .from("nexus_bot_contacts")
    .insert({ bot_id: botId, channel, external_id: ext, name: extra.name ?? null, phone: extra.phone ?? null })
    .select("*")
    .single();
  if (!error && made) made.__new = true;
  if (error) {
    // dois pedidos ao mesmo tempo criaram o mesmo contato: usa o que ficou
    const { data: again } = await db.from("nexus_bot_contacts").select("*").eq("bot_id", botId).eq("channel", channel).eq("external_id", ext).maybeSingle();
    if (again) return again;
    throw new Error(error.message);
  }
  return made;
}

async function addMessage(db: any, botId: string, contactId: string, role: Msg["role"], content: string, meta: Record<string, unknown> = {}) {
  await db.from("nexus_bot_messages").insert({ bot_id: botId, contact_id: contactId, role, content: content.slice(0, 12000), meta });
}

/** Junta as mensagens antigas no resumo (memória de longo prazo sem estourar o contexto). */
async function summarize(db: any, bot: BotRow, contact: any, run: (messages: any[]) => Promise<{ ok: boolean; text?: string }>) {
  const { data: rows } = await db
    .from("nexus_bot_messages")
    .select("role, content, created_at")
    .eq("contact_id", contact.id)
    .order("created_at", { ascending: true })
    .limit(400);
  const all = ((rows ?? []) as Msg[]).filter((m) => m.role !== "tool");
  const keep = recentWindow(all, 8000, 16);
  const old = all.slice(0, all.length - keep.length).filter((m) => !contact.summarized_until || (m.created_at ?? "") > contact.summarized_until);
  if (!needsSummary(old.length)) return;
  const r = await run([
    { role: "system", content: "Resuma o atendimento para a memória do atendente: quem é a pessoa, o que ela quer, o que já foi combinado, pendências e preferências. Fatos, sem inventar. Até 1200 caracteres, em português." },
    { role: "user", content: `Resumo anterior: ${contact.summary || "(nenhum)"}\n\nNovas mensagens:\n${old.map((m) => `${m.role === "user" ? "Cliente" : "Atendente"}: ${m.content.slice(0, 800)}`).join("\n").slice(0, 16000)}` },
  ]);
  if (r.ok && r.text) {
    await db
      .from("nexus_bot_contacts")
      .update({ summary: r.text.slice(0, 6000), summarized_until: old.at(-1)?.created_at ?? new Date().toISOString() })
      .eq("id", contact.id);
  }
}

/** Uma mensagem recebida → resposta do agente (ou nada, se um humano assumiu). */
export async function botTurn(
  db: any,
  bot: BotRow,
  input: { channel: Channel; externalId: string; text: string; name?: string | null; phone?: string | null; now?: Date },
): Promise<TurnResult> {
  const now = input.now ?? new Date();
  const text = String(input.text ?? "").trim().slice(0, 4000);
  const cfg: BotConfig = parseConfig(bot.config);
  const contact = await contactFor(db, bot.id, input.channel, input.externalId, { name: input.name, phone: input.phone });
  if (!text) return { reply: null, handoff: false, contactId: contact.id };
  await addMessage(db, bot.id, contact.id, "user", text);
  await db
    .from("nexus_bot_contacts")
    .update({ msg_count: (contact.msg_count ?? 0) + 1, last_at: now.toISOString(), ...(input.phone && !contact.phone ? { phone: input.phone } : {}) })
    .eq("id", contact.id);

  const who = () => ({ nome: contact.name ?? input.name ?? "", telefone: contact.phone ?? input.phone ?? (input.channel === "whatsapp" ? input.externalId : ""), mensagem: text.slice(0, 300) });
  if (contact.__new) await fire(db, bot, input.channel, String(input.externalId).startsWith("aios:"), "novo_contato", who());
  if (bot.status === "pausado") return { reply: null, handoff: false, contactId: contact.id };
  // humano assumiu: o agente não responde
  if (contact.human) return { reply: null, handoff: true, contactId: contact.id };
  if (wantsHuman(cfg, text)) {
    await db.from("nexus_bot_contacts").update({ human: true }).eq("id", contact.id);
    await addMessage(db, bot.id, contact.id, "assistant", cfg.handoff.message, { handoff: true });
    await fire(db, bot, input.channel, String(input.externalId).startsWith("aios:"), "humano", who());
    return { reply: cfg.handoff.message, handoff: true, contactId: contact.id };
  }

  // limite de uso do mês (cobrado na manutenção): bateu → responde sem IA e chama a equipe
  if (cfg.monthlyReplies > 0) {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const { count } = await db.from("nexus_bot_messages").select("id", { count: "exact", head: true }).eq("bot_id", bot.id).eq("role", "assistant").gte("created_at", month);
    if ((count ?? 0) >= cfg.monthlyReplies) {
      await db.from("nexus_bot_contacts").update({ human: true }).eq("id", contact.id);
      await addMessage(db, bot.id, contact.id, "assistant", cfg.limitMessage, { limit: true });
      return { reply: cfg.limitMessage, handoff: true, contactId: contact.id, error: "limite do mês atingido" };
    }
  }

  // dados do agente
  const [{ data: services }, { data: chunks }, { data: history }, { data: myBookings }] = await Promise.all([
    db.from("nexus_bot_services").select("id, name, duration_min, price, active").eq("bot_id", bot.id),
    db.from("nexus_bot_knowledge").select("id, title, content").eq("bot_id", bot.id).limit(400),
    db.from("nexus_bot_messages").select("role, content, created_at").eq("contact_id", contact.id).order("created_at", { ascending: false }).limit(40),
    db.from("nexus_bot_bookings").select("id, starts_at, ends_at, status, service_id").eq("contact_id", contact.id).gte("starts_at", new Date(now.getTime() - 86400_000).toISOString()).order("starts_at").limit(10),
  ]);
  const svc = (services ?? []) as Service[];
  const recent = recentWindow(((history ?? []) as Msg[]).reverse(), 8000, 16);
  const knowledge = pickKnowledge(chunks ?? [], `${text} ${recent.slice(-4).map((m) => m.content).join(" ")}`, 6000);
  const system = systemPrompt({ name: bot.name, cfg, now, services: svc, knowledge, contact: { name: contact.name, phone: contact.phone, profile: contact.profile, summary: contact.summary, bookings: myBookings ?? [] }, channel: input.channel });

  // IA: modelo de teste (gratuito) ou de operação (pago); o dono do agente decide de quem são as chaves
  const { runGateway } = await import("../gateway");
  const { gatewayAccessForOwner, runWithGatewayAccess } = await import("../access.server");
  const own = await gatewayAccessForOwner(db, bot.owner_id);
  const model = bot.status === "ativo" ? bot.model_prod ?? bot.model_test : bot.model_test ?? bot.model_prod;
  const call = (messages: any[], tools?: any[]) =>
    runWithGatewayAccess(own.isAdmin ? null : own.access, () =>
      runGateway(db, { messages, temperature: 0.3, max_tokens: 900, ...(tools?.length ? { tools, tool_choice: "auto" } : {}) } as any, {
        ...(model ? { targets: [{ provider_slug: model.provider_slug, model_id: model.model_id }] } : {}),
      }),
    );

  const messages: any[] = [{ role: "system", content: system }, ...recent.map((m) => ({ role: m.role === "human" ? "assistant" : m.role, content: m.content }))];
  const tools = toolsFor(cfg);
  const did = { booked: false, cancelled: false, bookingId: null as string | null, cancelledId: null as string | null, handoff: false };
  let reply = "";
  let usedModel: string | null = null;

  const runTool = async (name: string, args: any): Promise<string> => {
    try {
      if (name === "salvar_contato") {
        const profile = { ...(contact.profile ?? {}), ...(args?.fatos && typeof args.fatos === "object" ? Object.fromEntries(Object.entries(args.fatos).slice(0, 20).map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 300)])) : {}) };
        await db.from("nexus_bot_contacts").update({ profile, ...(args?.nome ? { name: String(args.nome).slice(0, 120) } : {}) }).eq("id", contact.id);
        contact.profile = profile;
        if (args?.nome) contact.name = String(args.nome).slice(0, 120);
        return "ok: ficha atualizada";
      }
      if (name === "transferir_humano") {
        did.handoff = true;
        await db.from("nexus_bot_contacts").update({ human: true }).eq("id", contact.id);
        return `ok: equipe chamada (${String(args?.motivo ?? "").slice(0, 200)}). Avise a pessoa que alguém da equipe vai responder.`;
      }
      if (name === "horarios_livres" && cfg.booking.enabled) {
        const s = svc.find((x) => x.id === args?.servico_id && x.active);
        if (!s) return `erro: serviço não encontrado. Serviços: ${svc.filter((x) => x.active).map((x) => `${x.name} [id: ${x.id}]`).join(", ")}`;
        const date = String(args?.data ?? "");
        const from = zonedToUtc(date, "00:00", cfg.timezone).toISOString();
        const to = zonedToUtc(date, "23:59", cfg.timezone).toISOString();
        const { data: busy } = await db.from("nexus_bot_bookings").select("id, starts_at, ends_at, status").eq("bot_id", bot.id).eq("status", "confirmado").lt("starts_at", to).gt("ends_at", from);
        const slots = freeSlots(cfg, s, (busy ?? []) as Booking[], date, now);
        return slots.length ? `livres em ${date} para ${s.name}: ${slots.join(", ")}` : `nenhum horário livre em ${date} para ${s.name}`;
      }
      if (name === "agendar" && cfg.booking.enabled) {
        const s = svc.find((x) => x.id === args?.servico_id && x.active);
        if (!s) return "erro: serviço não encontrado";
        const date = String(args?.data ?? "");
        const time = String(args?.hora ?? "");
        // só aceita um horário que a regra de horários livres também aceita
        const day0 = zonedToUtc(date, "00:00", cfg.timezone).toISOString();
        const day1 = zonedToUtc(date, "23:59", cfg.timezone).toISOString();
        const { data: busy } = await db.from("nexus_bot_bookings").select("id, starts_at, ends_at, status").eq("bot_id", bot.id).eq("status", "confirmado").lt("starts_at", day1).gt("ends_at", day0);
        if (!freeSlots(cfg, s, (busy ?? []) as Booking[], date, now).includes(time)) return `erro: ${date} ${time} não está livre. Consulte horarios_livres de novo.`;
        const start = zonedToUtc(date, time, cfg.timezone);
        const end = new Date(start.getTime() + s.duration_min * 60_000);
        const nome = String(args?.nome ?? contact.name ?? "").trim();
        if (!nome) return "erro: falta o nome da pessoa";
        const { data: id, error } = await db.rpc("nexus_book_slot", { _bot: bot.id, _service: s.id, _contact: contact.id, _name: nome, _phone: String(args?.telefone ?? contact.phone ?? "") || null, _start: start.toISOString(), _end: end.toISOString(), _source: "agente", _notes: "" });
        if (error) return /ocupado/.test(error.message) ? "erro: esse horário acabou de ser ocupado. Ofereça outro." : `erro: ${error.message}`;
        did.booked = true;
        did.bookingId = id;
        if (!contact.name) await db.from("nexus_bot_contacts").update({ name: nome.slice(0, 120) }).eq("id", contact.id);
        return `ok: agendado ${s.name} em ${date} às ${time} para ${nome} (código ${String(id).slice(0, 8)})`;
      }
      if (name === "cancelar_agendamento" && cfg.booking.enabled) {
        const code = String(args?.agendamento_id ?? "").trim().toLowerCase();
        const mine = ((myBookings ?? []) as Booking[]).find((b) => b.status === "confirmado" && b.id.toLowerCase().startsWith(code) && code.length >= 6);
        if (!mine) return "erro: não achei essa marcação entre as desta pessoa";
        await db.from("nexus_bot_bookings").update({ status: "cancelado" }).eq("id", mine.id).eq("contact_id", contact.id);
        did.cancelled = true;
        did.cancelledId = mine.id;
        return `ok: cancelado ${mine.id.slice(0, 8)}`;
      }
      if (name === "pesquisar_web" && cfg.web) {
        const { webSearch } = await import("../web/browse.server");
        const r: any = await (webSearch as any)(String(args?.consulta ?? "").slice(0, 200), 4);
        return JSON.stringify((r?.results ?? r ?? []).slice?.(0, 4) ?? []).slice(0, 3000);
      }
      if (name === "consultar_agente" && cfg.linkedBots.length) {
        const link = cfg.linkedBots.find((b) => b.name === String(args?.agente ?? ""));
        if (!link) return "erro: agente não ligado";
        if ((input as any).depth >= 1) return "erro: um agente consultado não pode consultar outro";
        const { data: sub } = await db.from("nexus_bots").select("*").eq("id", link.id).eq("owner_id", bot.owner_id).maybeSingle();
        if (!sub || sub.status === "pausado") return "erro: agente indisponível";
        // conversa própria por contato do AI OS: o especialista lembra do contexto, sem misturar pessoas
        const r = await botTurn(db, { ...sub, status: bot.status === "ativo" ? sub.status : "teste" }, { channel: input.channel === "teste" ? "teste" : "api", externalId: `aios:${bot.id.slice(0, 8)}:${contact.id}`, text: String(args?.pergunta ?? "").slice(0, 2000), now, depth: 1 } as any);
        return r.reply ? `resposta de ${link.name}: ${r.reply}` : "erro: o agente não respondeu";
      }
      if (name.startsWith("acao_")) {
        const a = cfg.actions.find((x) => `acao_${x.name}` === name);
        if (!a) return "erro: ação desconhecida";
        const { isPublicUrl } = await import("../web/web");
        const req = actionRequest(a, args ?? {});
        if (!isPublicUrl(req.url)) return "erro: endereço da ação não permitido";
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 12_000);
        try {
          const res = await fetch(req.url, { ...(req.init as RequestInit), signal: ctl.signal, redirect: "error" });
          const body = (await res.text()).slice(0, 3000);
          return `${res.ok ? "ok" : `erro ${res.status}`}: ${body}`;
        } finally {
          clearTimeout(t);
        }
      }
      return "erro: ferramenta indisponível";
    } catch (e: any) {
      return `erro: ${String(e?.message ?? e).slice(0, 200)}`;
    }
  };

  let error: string | null = null;
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const r: any = await call(messages, round < MAX_TOOL_ROUNDS ? tools : undefined);
    if (!r.ok) {
      error = r.error ?? "IA indisponível";
      break;
    }
    usedModel = `${r.provider_slug} · ${r.model}`;
    const calls = (r.toolCalls ?? []) as { id: string; function: { name: string; arguments: string } }[];
    if (calls.length) {
      messages.push({ role: "assistant", content: r.text || null, tool_calls: calls });
      for (const c of calls.slice(0, 4)) {
        let args: any = {};
        try {
          args = JSON.parse(c.function.arguments || "{}");
        } catch {}
        const out = await runTool(c.function.name, args);
        await addMessage(db, bot.id, contact.id, "tool", `${c.function.name}: ${out}`.slice(0, 4000), { tool: c.function.name });
        messages.push({ role: "tool", tool_call_id: c.id, content: out });
      }
      continue;
    }
    reply = String(r.text ?? "").trim();
    // trava do servidor: afirmou agendar/cancelar sem ter feito → pede para refazer sem inventar
    const bad = guardReply(reply, did);
    if (bad && round < MAX_TOOL_ROUNDS) {
      messages.push({ role: "assistant", content: reply }, { role: "system", content: `CORREÇÃO: ${bad} Não afirme isso. Use as ferramentas ou diga o que falta.` });
      reply = "";
      continue;
    }
    if (bad) reply = "Desculpe, não consegui concluir isso agora. Vou chamar uma pessoa da equipe para confirmar com você.";
    break;
  }
  if (!reply) {
    // sem IA: nunca deixa a pessoa sem resposta, e nunca inventa
    reply = !isOpenNow(cfg, now) && cfg.outOfHours ? cfg.outOfHours : "Recebi sua mensagem! Tive um problema técnico agora; uma pessoa da equipe vai te responder em breve.";
    if (error) await db.from("nexus_bot_contacts").update({ human: true }).eq("id", contact.id);
  }
  await addMessage(db, bot.id, contact.id, "assistant", reply, { model: usedModel, booked: did.bookingId, error });

  // memória longa: resume em segundo plano o que saiu da janela (não atrasa a resposta)
  summarize(db, bot, contact, async (msgs) => {
    const r: any = await call(msgs);
    return { ok: r.ok, text: r.text };
  }).catch(() => undefined);

  if (input.channel !== "teste" && (did.bookingId || did.cancelledId || did.handoff)) {
    const { bookingVars } = await import("./automations.server");
    if (did.bookingId) await fire(db, bot, input.channel, String(input.externalId).startsWith("aios:"), "agendamento", await bookingVars(db, did.bookingId, cfg.timezone));
    if (did.cancelledId) await fire(db, bot, input.channel, String(input.externalId).startsWith("aios:"), "cancelamento", await bookingVars(db, did.cancelledId, cfg.timezone));
    if (did.handoff) await fire(db, bot, input.channel, String(input.externalId).startsWith("aios:"), "humano", who());
  }

  return { reply, handoff: did.handoff || Boolean(error), contactId: contact.id, booked: did.bookingId, model: usedModel, error };
}

/** Data local de hoje (ajuda as telas a mostrar a agenda do dia). */
export const todayIn = (tz: string) => localParts(new Date(), tz).date;
