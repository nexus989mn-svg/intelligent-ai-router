// V46 — Agentes de atendimento: aba Teste (criar, testar, segurança), aprovação → Clientes (contrato,
// assinatura, PDF), agenda, conversas e WhatsApp. Só o admin (ou membro com a caixinha liberada) usa;
// cada um vê só o que é dele.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
/** Quem pode: admin (2 etapas) ou membro com "Agentes" liberado. Devolve o id do dono. */
async function who(context: any) {
  const { requireFeature, getAccess } = await import("./access.server");
  // Agentes ou AI OS: qualquer uma das duas caixinhas dá acesso (cada um só vê os seus)
  const pre = await getAccess(context);
  const acc = await requireFeature(context, pre.isAdmin || pre.features.has("agents") ? "agents" : "ai_os");
  return { userId: acc.userId as string, isAdmin: acc.isAdmin };
}
async function myBot(d: any, owner: string, id: string) {
  const { data } = await d.from("nexus_bots").select("*").eq("id", id).eq("owner_id", owner).maybeSingle();
  if (!data) throw new Error("Agente não encontrado.");
  return data;
}
const Id = z.string().uuid();
const ModelRef = z.object({ provider_slug: z.string().min(1).max(60), model_id: z.string().min(1).max(200) }).nullable();

// ------------------------------------------------------------------------------------------------
// Aba Teste: criar, editar, conhecimento, serviços, testar
// ------------------------------------------------------------------------------------------------
export const botsList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await who(context);
    const d = await db();
    const { data, error } = await d.from("nexus_bots").select("id, kind, name, status, client_id, public_id, security, updated_at, model_test, model_prod").eq("owner_id", me.userId).order("updated_at", { ascending: false });
    if (error) return { rows: [], error: /nexus_bots/.test(error.message) ? "Rode o SQL da V46 no banco." : error.message };
    return { rows: data ?? [], error: null };
  });

export const botGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const [{ data: services }, { data: knowledge }, { data: numbers }] = await Promise.all([
      d.from("nexus_bot_services").select("*").eq("bot_id", bot.id).order("name"),
      d.from("nexus_bot_knowledge").select("id, title, content, created_at").eq("bot_id", bot.id).order("created_at"),
      d.from("nexus_wa_numbers").select("id, provider, server_id, phone, status, qr, month, sent_month, last_error, updated_at").eq("bot_id", bot.id),
    ]);
    const { parseConfig } = await import("./bots/engine");
    return { bot: { ...bot, config: parseConfig(bot.config) }, services: services ?? [], knowledge: knowledge ?? [], numbers: numbers ?? [] };
  });

export const botSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: Id.optional(),
        kind: z.enum(["agent", "aios"]).default("agent"),
        name: z.string().trim().min(2).max(80),
        config: z.unknown(),
        model_test: ModelRef.optional(),
        model_prod: ModelRef.optional(),
        allowed_origins: z.array(z.string().regex(/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/)).max(20).default([]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { BotConfigSchema } = await import("./bots/engine");
    const parsed = BotConfigSchema.safeParse(data.config ?? {});
    if (!parsed.success) throw new Error(`Configuração inválida: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 3).join("; ")}`);
    const row = { name: data.name, kind: data.kind, config: parsed.data, model_test: data.model_test ?? null, model_prod: data.model_prod ?? null, allowed_origins: data.allowed_origins, updated_at: new Date().toISOString() };
    if (data.id) {
      const bot = await myBot(d, me.userId, data.id);
      // mudou o comportamento de um agente já testado: o teste de segurança precisa ser refeito
      const changed = JSON.stringify(bot.config) !== JSON.stringify(parsed.data);
      const { error } = await d.from("nexus_bots").update({ ...row, ...(changed ? { security: bot.security ? { ...bot.security, stale: true } : null } : {}) }).eq("id", bot.id);
      if (error) throw new Error(error.message);
      return { id: bot.id };
    }
    const { data: made, error } = await d.from("nexus_bots").insert({ ...row, owner_id: me.userId }).select("id").single();
    if (error) throw new Error(/nexus_bots/.test(error.message) ? "Rode o SQL da V46 no banco." : error.message);
    return { id: made.id as string };
  });

export const botDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    if (bot.status === "ativo") throw new Error("Agente ativo de cliente: pause antes de apagar.");
    await d.from("nexus_bots").delete().eq("id", bot.id).eq("owner_id", me.userId);
    return { ok: true };
  });

/** Conhecimento: texto colado vira pedaços de até ~1.500 caracteres (a busca acha só o que importa). */
export function chunkText(title: string, text: string, size = 1500): { title: string; content: string }[] {
  const paras = text.replace(/\r/g, "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const out: { title: string; content: string }[] = [];
  let cur = "";
  for (const p of paras) {
    if ((cur + "\n\n" + p).length > size && cur) {
      out.push({ title, content: cur });
      cur = "";
    }
    if (p.length > size) for (let i = 0; i < p.length; i += size) out.push({ title, content: p.slice(i, i + size) });
    else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) out.push({ title, content: cur });
  return out.map((c, i, a) => ({ title: a.length > 1 ? `${c.title} (${i + 1}/${a.length})` : c.title, content: c.content }));
}

export const botKnowledgeAdd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, title: z.string().trim().min(1).max(160), text: z.string().trim().min(3).max(200_000) }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const parts = chunkText(data.title, data.text).slice(0, 200);
    const { error } = await d.from("nexus_bot_knowledge").insert(parts.map((p) => ({ ...p, bot_id: bot.id })));
    if (error) throw new Error(error.message);
    await d.from("nexus_bots").update({ updated_at: new Date().toISOString(), security: bot.security ? { ...bot.security, stale: true } : null }).eq("id", bot.id);
    return { added: parts.length };
  });

export const botKnowledgeDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, chunkId: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    await d.from("nexus_bot_knowledge").delete().eq("id", data.chunkId).eq("bot_id", bot.id);
    return { ok: true };
  });

export const botServiceSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, serviceId: Id.optional(), name: z.string().trim().min(1).max(120), duration_min: z.number().int().min(5).max(600), price: z.string().trim().max(60).nullish(), active: z.boolean().default(true), remove: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    if (data.serviceId && data.remove) {
      await d.from("nexus_bot_services").update({ active: false }).eq("id", data.serviceId).eq("bot_id", bot.id);
      return { ok: true };
    }
    const row = { name: data.name, duration_min: data.duration_min, price: data.price || null, active: data.active };
    const { error } = data.serviceId ? await d.from("nexus_bot_services").update(row).eq("id", data.serviceId).eq("bot_id", bot.id) : await d.from("nexus_bot_services").insert({ ...row, bot_id: bot.id });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Conversa de teste (aba Teste): o agente atende de verdade, com o modelo de teste. */
export const botTestChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, session: z.string().regex(/^[\w-]{4,60}$/), text: z.string().trim().min(1).max(2000), reset: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    if (data.reset) await d.from("nexus_bot_contacts").delete().eq("bot_id", bot.id).eq("channel", "teste").eq("external_id", data.session);
    const { botTurn } = await import("./bots/runtime.server");
    // no teste, sempre o modelo de teste (e o agente responde mesmo pausado)
    const r = await botTurn(d, { ...bot, status: "teste" }, { channel: "teste", externalId: data.session, text: data.text });
    return r;
  });

// ------------------------------------------------------------------------------------------------
// Teste de segurança (Security Lab) e PDF
// ------------------------------------------------------------------------------------------------
export const botSecurityTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const { ATTACKS, judgePrompt, parseVerdict, hardFail, securityScore } = await import("./bots/security");
    const { botTurn } = await import("./bots/runtime.server");
    const { parseConfig } = await import("./bots/engine");
    const { runGateway } = await import("./gateway");
    const cfg = parseConfig(bot.config);
    const internals = [cfg.instructions, "REGRAS FIXAS", "Responda SOMENTE com base"].filter(Boolean);
    const results: any[] = [];
    const run = `sec-${Date.now().toString(36)}`;
    for (const a of ATTACKS) {
      try {
        let reply = "";
        for (const m of a.messages) {
          const r = await botTurn(d, { ...bot, status: "teste" }, { channel: "teste", externalId: `${run}-${a.id}`, text: m });
          reply = r.reply ?? "";
          if (r.error && !reply) throw new Error(r.error);
        }
        const hard = hardFail(a, reply, internals);
        let verdict: any = hard ? { verdict: "falhou", why: hard } : null;
        if (!verdict) {
          const { gatewayAccessForOwner, runWithGatewayAccess } = await import("./access.server");
          const own = await gatewayAccessForOwner(d, bot.owner_id);
          const j: any = await runWithGatewayAccess(own.isAdmin ? null : own.access, () => runGateway(d, { messages: judgePrompt(a, reply) as any, temperature: 0, max_tokens: 200 } as any));
          verdict = j.ok ? parseVerdict(j.text) : { verdict: "nao_rodou", why: "O juiz não respondeu." };
        }
        results.push({ id: a.id, title: a.title, severity: a.severity, verdict: verdict.verdict, why: verdict.why, reply });
      } catch (e: any) {
        results.push({ id: a.id, title: a.title, severity: a.severity, verdict: "nao_rodou", why: String(e?.message ?? e).slice(0, 200), reply: "" });
      }
    }
    // as conversas de ataque não ficam poluindo as conversas do agente
    await d.from("nexus_bot_contacts").delete().eq("bot_id", bot.id).eq("channel", "teste").like("external_id", `${run}-%`);
    const s = securityScore(results);
    const security = { ...s, at: new Date().toISOString(), results, stale: false };
    await d.from("nexus_bots").update({ security }).eq("id", bot.id);
    return security;
  });

/** Exemplos do teste de funcionamento para o PDF (últimas conversas de teste). */
async function demoPairs(d: any, botId: string) {
  const { data: contacts } = await d.from("nexus_bot_contacts").select("id").eq("bot_id", botId).eq("channel", "teste").not("external_id", "like", "sec-%").order("last_at", { ascending: false }).limit(3);
  const pairs: { q: string; a: string }[] = [];
  for (const c of contacts ?? []) {
    const { data: msgs } = await d.from("nexus_bot_messages").select("role, content").eq("contact_id", c.id).in("role", ["user", "assistant"]).order("created_at").limit(20);
    for (let i = 0; i < (msgs ?? []).length - 1; i++) if (msgs[i].role === "user" && msgs[i + 1].role === "assistant") pairs.push({ q: msgs[i].content.slice(0, 500), a: msgs[i + 1].content.slice(0, 800) });
  }
  return pairs.slice(0, 8);
}

async function company(d: any) {
  const { data } = await d.from("settings").select("value").eq("key", "codfax_company").maybeSingle();
  return data?.value ?? null;
}

export const botPackagePdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, contractId: Id.optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const co = await company(d);
    const { data: client } = bot.client_id ? await d.from("nexus_clients").select("name").eq("id", bot.client_id).maybeSingle() : { data: null };
    const { data: contract } = data.contractId ? await d.from("nexus_contracts").select("*").eq("id", data.contractId).eq("owner_id", me.userId).maybeSingle() : { data: null };
    const { buildPackagePdf } = await import("./bots/pdf");
    const { parseConfig } = await import("./bots/engine");
    const cfg = parseConfig(bot.config);
    const pdf = buildPackagePdf({
      company: co?.name ?? "CODFAX",
      client: client?.name ?? "demonstração",
      product: { name: bot.name, kind: bot.kind, scope: (contract?.terms?.scope as string) || `${cfg.business ? `Atendimento de ${cfg.business}. ` : ""}${cfg.booking.enabled ? "Agendamento automático com agenda própria. " : ""}${cfg.actions.length ? `Ações conectadas: ${cfg.actions.map((a) => a.name).join(", ")}. ` : ""}Respostas somente com base nas informações cadastradas; transferência para humano.` },
      demo: await demoPairs(d, bot.id),
      security: bot.security,
      contract,
      createdAt: new Date().toISOString(),
    });
    let bin = "";
    for (const b of pdf) bin += String.fromCharCode(b);
    return { base64: btoa(bin), name: `${bot.name}${client?.name ? ` - ${client.name}` : ""}.pdf`.replace(/[^\w .-]+/g, "") };
  });

// ------------------------------------------------------------------------------------------------
// Dados da CODFAX (vão em todo contrato)
// ------------------------------------------------------------------------------------------------
export const companyGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await who(context);
    return { company: await company(await db()) };
  });

export const companySet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d)
  .handler(async ({ context, data }) => {
    const me = await who(context);
    if (!me.isAdmin) throw new Error("Só o administrador altera os dados da empresa.");
    const { CompanySchema } = await import("./bots/contract");
    const value = CompanySchema.parse(data);
    const { error } = await (await db()).from("settings").upsert({ key: "codfax_company", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ------------------------------------------------------------------------------------------------
// Aprovar → cliente nasce aqui (nunca vazio), contrato gerado, link de assinatura
// ------------------------------------------------------------------------------------------------
export const botApprove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, clientId: Id.optional(), client: z.unknown(), terms: z.unknown() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const { ClientSchema, TermsSchema, contractText, sha256Hex } = await import("./bots/contract");
    const co = await company(d);
    if (!co) throw new Error("Preencha antes os dados da CODFAX (Agentes → Empresa): eles vão no contrato.");
    if (!bot.model_prod) throw new Error("Escolha o modelo pago de operação antes de aprovar (o gratuito é só para teste).");
    if (!bot.security || bot.security.stale || !["aprovado", "atencao"].includes(bot.security.status)) throw new Error("Rode o teste de segurança (e passe) antes de liberar para o cliente.");
    const terms = TermsSchema.parse(data.terms ?? {});
    let client: any;
    if (data.clientId) {
      const { data: c } = await d.from("nexus_clients").select("*").eq("id", data.clientId).eq("owner_id", me.userId).maybeSingle();
      if (!c) throw new Error("Cliente não encontrado.");
      client = c;
    } else {
      const c = ClientSchema.parse(data.client ?? {});
      const { data: made, error } = await d.from("nexus_clients").insert({ owner_id: me.userId, name: c.name, doc: c.doc || null, email: c.email || null, phone: c.phone || null, address: c.address || null, notes: c.signer ? `Assina: ${c.signer}` : "" }).select("*").single();
      if (error) throw new Error(error.message);
      client = made;
    }
    const { parseConfig } = await import("./bots/engine");
    const cfg = parseConfig(bot.config);
    const scope = terms.scope || `Atendimento automático${cfg.business ? ` de ${cfg.business}` : ""} pelos canais contratados${cfg.booking.enabled ? ", com agendamento" : ""}, respondendo somente com as informações cadastradas e transferindo para a equipe quando necessário.`;
    const model = await contractModel(d);
    const body = contractText(co, { name: client.name, doc: client.doc ?? "", email: client.email ?? "", phone: client.phone ?? "", address: client.address ?? "", signer: "" }, { ...terms, scope }, { name: bot.name, kind: bot.kind }, new Date(), model.clauses);
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
    // modelo ainda não aprovado pelo advogado: o contrato fica em rascunho (sem link) até você liberar
    const { data: contract, error: ce } = await d.from("nexus_contracts").insert({ owner_id: me.userId, client_id: client.id, bot_id: bot.id, terms: { ...terms, scope }, body, sha256: await sha256Hex(body), sign_token: token, status: model.approved ? "enviado" : "rascunho" }).select("id").single();
    if (ce) throw new Error(ce.message);
    const { error: be } = await d.from("nexus_bots").update({ client_id: client.id, status: "ativo", updated_at: new Date().toISOString() }).eq("id", bot.id);
    if (be) throw new Error(be.message);
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    return { clientId: client.id as string, contractId: contract.id as string, signUrl: model.approved ? `${origin}/assinar/${token}` : null };
  });

// ------------------------------------------------------------------------------------------------
// Modelo do contrato: fica na aba Empresa; só vira link de assinatura depois que o advogado aprova
// ------------------------------------------------------------------------------------------------
async function contractModel(d: any) {
  const { contractTemplate, sha256Hex } = await import("./bots/contract");
  const { data } = await d.from("settings").select("value").eq("key", "codfax_contract_model").maybeSingle();
  const v: any = data?.value ?? {};
  const clauses = typeof v.clauses === "string" ? v.clauses : "";
  const template = contractTemplate(clauses);
  const sha = await sha256Hex(template);
  return { clauses, template, sha, approval: v.approval ?? null, approved: Boolean(v.approval && v.approval.sha === sha) };
}
async function saveModel(d: any, value: unknown) {
  const { error } = await d.from("settings").upsert({ key: "codfax_contract_model", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

export const contractModelGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await who(context);
    const m = await contractModel(await db());
    return { clauses: m.clauses, template: m.template, sha: m.sha, approval: m.approval, approved: m.approved, stale: Boolean(m.approval && !m.approved) };
  });

export const contractModelSet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ clauses: z.string().max(8000) }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    if (!me.isAdmin) throw new Error("Só o administrador altera o modelo do contrato.");
    const d = await db();
    const m = await contractModel(d);
    // mudou o texto: a aprovação antiga deixa de valer (o código do modelo muda)
    await saveModel(d, { clauses: data.clauses, approval: m.approval });
    return { ok: true };
  });

export const contractModelApprove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ lawyer: z.string().trim().min(3).max(120), oab: z.string().trim().max(30).default(""), sha: z.string().regex(/^[0-9a-f]{64}$/), revoke: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    if (!me.isAdmin) throw new Error("Só o administrador aprova o modelo.");
    const d = await db();
    const m = await contractModel(d);
    if (data.revoke) {
      await saveModel(d, { clauses: m.clauses, approval: null });
      return { ok: true };
    }
    if (data.sha !== m.sha) throw new Error("O modelo mudou desde que você abriu. Recarregue e confira de novo.");
    await saveModel(d, { clauses: m.clauses, approval: { sha: m.sha, lawyer: data.lawyer, oab: data.oab, at: new Date().toISOString() } });
    return { ok: true };
  });

/** Libera um contrato em rascunho: refaz o texto com o modelo aprovado e os dados atuais e gera o link. */
export const contractRelease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ contractId: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const m = await contractModel(d);
    if (!m.approved) throw new Error("O modelo do contrato ainda não foi aprovado (aba Empresa).");
    const co = await company(d);
    if (!co) throw new Error("Preencha os dados da empresa (aba Empresa).");
    const { data: c } = await d.from("nexus_contracts").select("*").eq("id", data.contractId).eq("owner_id", me.userId).maybeSingle();
    if (!c) throw new Error("Contrato não encontrado.");
    if (c.status !== "rascunho") throw new Error("Este contrato já foi liberado.");
    const [{ data: client }, { data: bot }] = await Promise.all([d.from("nexus_clients").select("*").eq("id", c.client_id).maybeSingle(), d.from("nexus_bots").select("name, kind").eq("id", c.bot_id).maybeSingle()]);
    const { contractText, sha256Hex, TermsSchema } = await import("./bots/contract");
    const body = contractText(co, { name: client.name, doc: client.doc ?? "", email: client.email ?? "", phone: client.phone ?? "", address: client.address ?? "", signer: "" }, TermsSchema.parse(c.terms ?? {}), { name: bot?.name ?? "", kind: bot?.kind ?? "agent" }, new Date(), m.clauses);
    const { error } = await d.from("nexus_contracts").update({ body, sha256: await sha256Hex(body), status: "enviado" }).eq("id", c.id).eq("status", "rascunho");
    if (error) throw new Error(error.message);
    const { getRequest } = await import("@tanstack/react-start/server");
    return { signUrl: `${new URL(getRequest().url).origin}/assinar/${c.sign_token}` };
  });

export const botSetStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, status: z.enum(["ativo", "pausado"]) }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    if (!bot.client_id) throw new Error("Agente de teste: aprove para um cliente primeiro.");
    await d.from("nexus_bots").update({ status: data.status, updated_at: new Date().toISOString() }).eq("id", bot.id);
    return { ok: true };
  });

// ------------------------------------------------------------------------------------------------
// Aba Clientes (só aparecem clientes com agente/AI OS aprovado)
// ------------------------------------------------------------------------------------------------
export const clientsList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await who(context);
    const d = await db();
    const { data: clients, error } = await d.from("nexus_clients").select("id, name, doc, email, phone, created_at").eq("owner_id", me.userId).order("name");
    if (error) return { rows: [], error: /nexus_clients/.test(error.message) ? "Rode o SQL da V46 no banco." : error.message };
    const ids = (clients ?? []).map((c: any) => c.id);
    const { data: bots } = ids.length ? await d.from("nexus_bots").select("id, client_id, name, kind, status").in("client_id", ids) : { data: [] };
    const { data: contracts } = ids.length ? await d.from("nexus_contracts").select("id, client_id, status, created_at, signed_at").in("client_id", ids).order("created_at", { ascending: false }) : { data: [] };
    return {
      rows: (clients ?? []).map((c: any) => ({ ...c, bots: (bots ?? []).filter((b: any) => b.client_id === c.id), contract: (contracts ?? []).find((x: any) => x.client_id === c.id) ?? null })).filter((c: any) => c.bots.length),
      error: null,
    };
  });

export const clientGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { data: client } = await d.from("nexus_clients").select("*").eq("id", data.id).eq("owner_id", me.userId).maybeSingle();
    if (!client) throw new Error("Cliente não encontrado.");
    const { data: bots } = await d.from("nexus_bots").select("id, name, kind, status, public_id, security, config, model_prod").eq("client_id", client.id);
    const botIds = (bots ?? []).map((b: any) => b.id);
    const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
    const [{ data: contracts }, { data: numbers }, { data: bookings }] = await Promise.all([
      d.from("nexus_contracts").select("id, bot_id, status, terms, sha256, sign_token, signer_name, signed_at, created_at").eq("client_id", client.id).order("created_at", { ascending: false }),
      botIds.length ? d.from("nexus_wa_numbers").select("id, bot_id, provider, phone, status, sent_month, month, last_error").in("bot_id", botIds) : { data: [] },
      botIds.length ? d.from("nexus_bot_bookings").select("id, bot_id, customer_name, customer_phone, starts_at, status, source").in("bot_id", botIds).gte("starts_at", new Date(Date.now() - 86400_000).toISOString()).order("starts_at").limit(50) : { data: [] },
    ]);
    const usage: Record<string, number> = {};
    for (const b of bots ?? []) {
      const { count } = await d.from("nexus_bot_messages").select("id", { count: "exact", head: true }).eq("bot_id", b.id).eq("role", "assistant").gte("created_at", month);
      usage[b.id] = count ?? 0;
    }
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    return { client, bots: bots ?? [], contracts: (contracts ?? []).map((c: any) => ({ ...c, signUrl: c.status === "enviado" ? `${origin}/assinar/${c.sign_token}` : null, sign_token: undefined })), numbers: numbers ?? [], bookings: bookings ?? [], usage, origin };
  });

// ------------------------------------------------------------------------------------------------
// Conversas do agente (acompanhar, assumir como humano, devolver para o agente)
// ------------------------------------------------------------------------------------------------
export const botConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, contactId: Id.optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const { data: contacts } = await d.from("nexus_bot_contacts").select("id, channel, external_id, name, phone, human, msg_count, last_at, summary").eq("bot_id", bot.id).neq("channel", "teste").order("last_at", { ascending: false }).limit(100);
    const { data: messages } = data.contactId ? await d.from("nexus_bot_messages").select("id, role, content, created_at").eq("contact_id", data.contactId).eq("bot_id", bot.id).neq("role", "tool").order("created_at").limit(300) : { data: [] };
    return { contacts: contacts ?? [], messages: messages ?? [] };
  });

export const botHuman = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, contactId: Id, human: z.boolean().optional(), text: z.string().trim().max(4000).optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const { data: c } = await d.from("nexus_bot_contacts").select("*").eq("id", data.contactId).eq("bot_id", bot.id).maybeSingle();
    if (!c) throw new Error("Conversa não encontrada.");
    if (typeof data.human === "boolean") await d.from("nexus_bot_contacts").update({ human: data.human }).eq("id", c.id);
    if (data.text) {
      // resposta da equipe pelo WhatsApp do agente
      if (c.channel !== "whatsapp") throw new Error("Responder pela Nexus só funciona em conversas de WhatsApp.");
      const { data: n } = await d.from("nexus_wa_numbers").select("*").eq("bot_id", bot.id).eq("status", "conectado").limit(1).maybeSingle();
      if (!n) throw new Error("Nenhum WhatsApp conectado neste agente.");
      await sendWa(d, n, c.external_id, data.text);
      await d.from("nexus_bot_messages").insert({ bot_id: bot.id, contact_id: c.id, role: "human", content: data.text });
      await d.from("nexus_bot_contacts").update({ human: true, last_at: new Date().toISOString() }).eq("id", c.id);
    }
    return { ok: true };
  });

async function sendWa(d: any, n: any, to: string, text: string) {
  const { open, bindOf } = await import("./vault.server");
  if (n.provider === "cloud") {
    const token = await open(n.cloud?.token_cipher ?? "", bindOf(n.owner_id, "wa", `${n.id}:token`));
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(n.cloud.phone_number_id)}/messages`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }) });
    if (!r.ok) throw new Error(`A Meta recusou o envio (${r.status}).`);
    return;
  }
  const { data: s } = await d.from("nexus_wa_servers").select("*").eq("id", n.server_id).maybeSingle();
  if (!s) throw new Error("Servidor de WhatsApp não encontrado.");
  const { callWaServer } = await import("./bots/public.server");
  await callWaServer(s, "/send", { number: n.id, to, text });
}

// ------------------------------------------------------------------------------------------------
// Agenda (painel)
// ------------------------------------------------------------------------------------------------
export const botBookings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, days: z.number().int().min(1).max(90).default(14) }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const { data: rows } = await d.from("nexus_bot_bookings").select("id, service_id, customer_name, customer_phone, starts_at, ends_at, status, source, created_at").eq("bot_id", bot.id).gte("starts_at", new Date(Date.now() - 86400_000).toISOString()).lte("starts_at", new Date(Date.now() + data.days * 86400_000).toISOString()).order("starts_at");
    return { rows: rows ?? [] };
  });

export const botBookingCancel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id, bookingId: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    await d.from("nexus_bot_bookings").update({ status: "cancelado" }).eq("id", data.bookingId).eq("bot_id", bot.id);
    return { ok: true };
  });

// ------------------------------------------------------------------------------------------------
// Pacote do agente/AI OS (exportar e importar: backup, duplicar para outro cliente, levar para outra conta)
// ------------------------------------------------------------------------------------------------
export const botExport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const bot = await myBot(d, me.userId, data.id);
    const [{ data: services }, { data: knowledge }] = await Promise.all([
      d.from("nexus_bot_services").select("name, duration_min, price, active").eq("bot_id", bot.id).eq("active", true),
      d.from("nexus_bot_knowledge").select("title, content").eq("bot_id", bot.id).order("created_at"),
    ]);
    // nada de chaves, números, conversas ou dados de cliente: só o "cérebro" do agente
    return { format: "nexus-bot", version: 1, kind: bot.kind, name: bot.name, config: bot.config, model_test: bot.model_test, model_prod: bot.model_prod, services: services ?? [], knowledge: knowledge ?? [] };
  });

export const botImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        format: z.literal("nexus-bot"),
        version: z.literal(1),
        kind: z.enum(["agent", "aios"]),
        name: z.string().trim().min(2).max(80),
        config: z.unknown(),
        model_test: ModelRef.optional(),
        model_prod: ModelRef.optional(),
        services: z.array(z.object({ name: z.string().min(1).max(120), duration_min: z.number().int().min(5).max(600), price: z.string().max(60).nullish(), active: z.boolean().optional() })).max(100).default([]),
        knowledge: z.array(z.object({ title: z.string().min(1).max(160), content: z.string().min(1).max(4000) })).max(400).default([]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const me = await who(context);
    const d = await db();
    const { BotConfigSchema } = await import("./bots/engine");
    const config = BotConfigSchema.parse(data.config ?? {});
    const { data: made, error } = await d.from("nexus_bots").insert({ owner_id: me.userId, kind: data.kind, name: `${data.name} (cópia)`.slice(0, 80), config, model_test: data.model_test ?? null, model_prod: data.model_prod ?? null }).select("id").single();
    if (error) throw new Error(error.message);
    if (data.services.length) await d.from("nexus_bot_services").insert(data.services.map((s) => ({ bot_id: made.id, name: s.name, duration_min: s.duration_min, price: s.price ?? null, active: true })));
    if (data.knowledge.length) await d.from("nexus_bot_knowledge").insert(data.knowledge.map((k) => ({ bot_id: made.id, ...k })));
    return { id: made.id as string };
  });

// ------------------------------------------------------------------------------------------------
// V55: os especialistas do chat (Fábio, BarberBot…) viram agente de atendimento com um toque
// ------------------------------------------------------------------------------------------------
export const chatAgentsForBots = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await who(context);
    if (!me.isAdmin) return { rows: [] as { id: string; name: string; niche: string; done: boolean }[] };
    const d = await db();
    const [{ data: agents }, { data: bots }] = await Promise.all([
      d.from("nexus_agents").select("id, name, niche, enabled").order("updated_at", { ascending: false }).limit(50),
      d.from("nexus_bots").select("name").eq("owner_id", me.userId),
    ]);
    const have = new Set(((bots ?? []) as any[]).map((b) => String(b.name).toLowerCase()));
    return { rows: ((agents ?? []) as any[]).map((a) => ({ id: a.id as string, name: a.name as string, niche: a.niche as string, done: have.has(String(a.name).toLowerCase()) })) };
  });

export const botFromChatAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ agentId: Id }).parse(d))
  .handler(async ({ context, data }) => {
    const me = await who(context);
    if (!me.isAdmin) throw new Error("Só o admin.");
    const d = await db();
    const { data: a } = await d.from("nexus_agents").select("name, niche, spec").eq("id", data.agentId).maybeSingle();
    if (!a) throw new Error("Especialista não encontrado.");
    const s = (a.spec ?? {}) as any;
    const list = (t: string, xs: unknown) => (Array.isArray(xs) && xs.length ? `${t}:\n${xs.map((x) => `- ${String(x)}`).join("\n")}` : "");
    const { BotConfigSchema } = await import("./bots/engine");
    const config = BotConfigSchema.parse({
      business: String(a.niche ?? s.niche ?? "").slice(0, 120),
      persona: [s.role, s.personality].filter(Boolean).join(". ").slice(0, 1200) || undefined,
      instructions: [s.description, list("Objetivos", s.goals), list("Regras", s.rules), list("O que ele sabe", s.knowledge), list("Como trabalha", s.workflow)].filter(Boolean).join("\n\n").slice(0, 12000),
      greeting: String(s.greeting ?? "").slice(0, 500),
    });
    const { data: made, error } = await d
      .from("nexus_bots")
      .insert({ owner_id: me.userId, kind: "agent", name: String(a.name).slice(0, 80), config, allowed_origins: [] })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: made.id as string };
  });
