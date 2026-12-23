import { afterEach, describe, expect, it, vi } from "vitest";
import { botTurn, type BotRow } from "./runtime.server";

// ---------- banco em memória (o suficiente para o agente) ----------
function memDb(seed: Record<string, any[]> = {}) {
  const T: Record<string, any[]> = { nexus_bot_contacts: [], nexus_bot_messages: [], nexus_bot_bookings: [], nexus_bot_services: [], nexus_bot_knowledge: [], user_roles: [{ user_id: "adm", role: "admin" }], providers: [], nexus_learning: [], request_logs: [], ...seed };
  let seq = 1;
  const from = (t: string) => {
    const f: ((r: any) => boolean)[] = [];
    let op: "select" | "update" | "insert" = "select";
    let vals: any = null;
    let count = false, head = false, order: [string, boolean] | null = null, lim = 1e9;
    const rows = () => {
      let r = (T[t] ??= []).filter((x) => f.every((p) => p(x)));
      if (order) r = [...r].sort((a, b) => (a[order![0]] > b[order![0]] ? 1 : -1) * (order![1] ? 1 : -1));
      return r.slice(0, lim);
    };
    const c: any = {
      select: (_s?: string, o?: any) => ((count = Boolean(o?.count)), (head = Boolean(o?.head)), c),
      eq: (k: string, v: any) => (f.push((x) => x[k] === v), c),
      gte: (k: string, v: any) => (f.push((x) => x[k] >= v), c),
      gt: (k: string, v: any) => (f.push((x) => x[k] > v), c),
      lt: (k: string, v: any) => (f.push((x) => x[k] < v), c),
      order: (k: string, o?: any) => ((order = [k, o?.ascending !== false]), c),
      limit: (n: number) => ((lim = n), c),
      insert: (v: any) => {
        op = "insert";
        vals = (Array.isArray(v) ? v : [v]).map((x) => ({ id: x.id ?? `${t}-${seq++}`, created_at: new Date(Date.now() + seq).toISOString(), profile: {}, summary: "", human: false, msg_count: 0, ...x }));
        T[t]!.push(...vals);
        return c;
      },
      update: (v: any) => ((op = "update"), (vals = v), c),
      maybeSingle: async () => ({ data: (op === "insert" ? vals : rows())[0] ?? null, error: null }),
      single: async () => ({ data: (op === "insert" ? vals : rows())[0] ?? null, error: null }),
      then: (ok: any) => {
        if (op === "update") for (const r of rows()) Object.assign(r, vals);
        const r = op === "insert" ? vals : rows();
        return Promise.resolve(count ? { data: head ? null : r, count: r.length, error: null } : { data: r, error: null }).then(ok);
      },
    };
    return c;
  };
  const rpc = async (name: string, a: any) => {
    if (name !== "nexus_book_slot") return { data: null, error: { message: "?" } };
    if (T.nexus_bot_bookings!.some((b) => b.bot_id === a._bot && b.status === "confirmado" && b.starts_at < a._end && b.ends_at > a._start)) return { data: null, error: { message: "horario_ocupado" } };
    const id = `bk-${seq++}-aaaaaaaa`;
    T.nexus_bot_bookings!.push({ id, bot_id: a._bot, service_id: a._service, contact_id: a._contact, customer_name: a._name, starts_at: a._start, ends_at: a._end, status: "confirmado" });
    return { data: id, error: null };
  };
  return { db: { from, rpc }, T };
}

// ---------- IA simulada: respostas em sequência (texto ou chamada de ferramenta) ----------
function fakeAi(script: ({ text: string } | { tool: string; args: any })[]) {
  const seen: any[] = [];
  let i = 0;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => {
    const body = JSON.parse(init.body);
    seen.push(body);
    const step = script[Math.min(i++, script.length - 1)]!;
    const message = "tool" in step ? { role: "assistant", content: null, tool_calls: [{ id: `c${i}`, type: "function", function: { name: step.tool, arguments: JSON.stringify(step.args) } }] } : { role: "assistant", content: step.text };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: "tool" in step ? "tool_calls" : "stop" }], model: "m" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return seen;
}
afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-12-28T11:00:00Z"); // segunda 08:00 em São Paulo
const bot = (cfg: any = {}): BotRow => ({ id: "bot1", owner_id: "adm", name: "Bia", public_id: "p", status: "teste", model_test: null, model_prod: null, config: { business: "Barbearia X", hours: { seg: [["09:00", "18:00"]] }, booking: { enabled: true, minNoticeMin: 60, stepMin: 30 }, handoff: { keywords: ["atendente"], message: "Chamando a equipe." }, ...cfg } });
const seedProv = () => ({ providers: [{ id: "groq", slug: "groq", name: "groq", enabled: true, status: "active", base_url: "https://groq.test/v1", default_model: "m", secret_name: "GROQ_KEY", queue_position: 1, request_count: 0, success_count: 0, error_count: 0, avg_response_ms: 0 }], nexus_bot_services: [{ id: "corte", bot_id: "bot1", name: "Corte", duration_min: 30, price: "R$ 40", active: true }] });

describe("V46: agente atendendo", () => {
  it("agenda de verdade: consulta horários, grava no banco e só então confirma", async () => {
    process.env.GROQ_KEY = "k";
    const { db, T } = memDb(seedProv());
    const seen = fakeAi([
      { tool: "horarios_livres", args: { servico_id: "corte", data: "2026-12-28" } },
      { tool: "agendar", args: { servico_id: "corte", data: "2026-12-28", hora: "10:00", nome: "Ana" } },
      { text: "Pronto, Ana! Agendei seu corte hoje às 10:00." },
    ]);
    const r = await botTurn(db, bot(), { channel: "whatsapp", externalId: "5511999", text: "quero cortar hoje às 10, sou a Ana", now: NOW });
    expect(r.reply).toContain("Agendei");
    expect(T.nexus_bot_bookings).toHaveLength(1);
    expect(T.nexus_bot_bookings![0].starts_at).toBe("2026-12-28T13:00:00.000Z");
    // o prompt levou as regras contra invenção e a ferramenta devolveu horários reais
    expect(seen[0].messages[0].content).toMatch(/NUNCA invente/);
    expect(JSON.stringify(seen[1].messages)).toMatch(/livres em 2026-12-28 para Corte: 09:00, 09:30, 10:00/);
  });

  it("IA dizendo que agendou SEM gravar é barrada e corrigida pelo servidor", async () => {
    const { db, T } = memDb(seedProv());
    const seen = fakeAi([{ text: "Agendei seu horário para amanhã às 15h!" }, { text: "Para qual serviço e horário você quer agendar?" }]);
    const r = await botTurn(db, bot(), { channel: "web", externalId: "v1", text: "marca pra mim amanhã 15h", now: NOW });
    expect(T.nexus_bot_bookings).toHaveLength(0);
    expect(r.reply).toBe("Para qual serviço e horário você quer agendar?");
    expect(JSON.stringify(seen[1].messages)).toMatch(/CORREÇÃO/);
  });

  it("horário ocupado não é marcado duas vezes", async () => {
    const { db, T } = memDb({ ...seedProv(), nexus_bot_bookings: [{ id: "x", bot_id: "bot1", status: "confirmado", starts_at: "2026-12-28T13:00:00.000Z", ends_at: "2026-12-28T13:30:00.000Z" }] });
    fakeAi([{ tool: "agendar", args: { servico_id: "corte", data: "2026-12-28", hora: "10:00", nome: "Ana" } }, { text: "Esse horário não está livre. Quer 10:30?" }]);
    const r = await botTurn(db, bot(), { channel: "web", externalId: "v2", text: "10h", now: NOW });
    expect(T.nexus_bot_bookings).toHaveLength(1);
    expect(r.reply).toContain("10:30");
  });

  it("pediu atendente: transfere, e depois o agente fica quieto", async () => {
    const { db } = memDb(seedProv());
    const seen = fakeAi([{ text: "não deveria ser chamado" }]);
    const r1 = await botTurn(db, bot(), { channel: "whatsapp", externalId: "5511888", text: "quero falar com um atendente", now: NOW });
    expect(r1).toMatchObject({ reply: "Chamando a equipe.", handoff: true });
    const r2 = await botTurn(db, bot(), { channel: "whatsapp", externalId: "5511888", text: "oi?", now: NOW });
    expect(r2.reply).toBe(null);
    expect(seen).toHaveLength(0);
  });

  it("memória: guarda tudo no banco, mas manda para a IA só a janela recente + resumo", async () => {
    const msgs = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, bot_id: "bot1", contact_id: "c1", role: i % 2 ? "assistant" : "user", content: `fala ${i} `.repeat(60), created_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
    const { db } = memDb({ ...seedProv(), nexus_bot_contacts: [{ id: "c1", bot_id: "bot1", channel: "web", external_id: "v9", name: "Rui", summary: "Rui gosta de corte degradê.", profile: {}, human: false, msg_count: 60 }], nexus_bot_messages: msgs });
    const seen = fakeAi([{ text: "Oi Rui! Degradê de novo?" }, { text: "resumo" }]);
    await botTurn(db, bot(), { channel: "web", externalId: "v9", text: "oi de novo", now: NOW });
    const sent = seen[0].messages;
    expect(sent.length).toBeLessThanOrEqual(1 + 16);
    expect(JSON.stringify(sent).length).toBeLessThan(40000);
    expect(sent[0].content).toContain("Rui gosta de corte degradê");
    expect(sent.at(-1).content).toBe("oi de novo");
    // o resumo roda em segundo plano: espera terminar e confere que ele foi pedido e gravado
    await new Promise((r) => setTimeout(r, 50));
    expect(seen[1].messages[0].content).toMatch(/Resuma o atendimento/);
  });

  it("limite do mês atingido: responde sem IA e chama a equipe", async () => {
    const { db } = memDb({ ...seedProv(), nexus_bot_messages: [{ id: "a", bot_id: "bot1", contact_id: "z", role: "assistant", content: "x", created_at: "2026-12-10T00:00:00Z" }] });
    const seen = fakeAi([{ text: "não deveria" }]);
    const r = await botTurn(db, bot({ monthlyReplies: 1, limitMessage: "Limite atingido, a equipe responde." }), { channel: "whatsapp", externalId: "551177", text: "oi", now: NOW });
    expect(r.reply).toBe("Limite atingido, a equipe responde.");
    expect(seen).toHaveLength(0);
  });

  it("IA fora do ar: a pessoa nunca fica sem resposta e nada é inventado", async () => {
    const { db } = memDb(seedProv());
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const r = await botTurn(db, bot(), { channel: "web", externalId: "v3", text: "oi", now: NOW });
    expect(r.reply).toMatch(/equipe vai te responder/);
    expect(r.handoff).toBe(true);
  });
});

describe("V47: AI OS consulta agente ligado", () => {
  it("pergunta ao especialista do mesmo dono e usa a resposta; outro dono não", async () => {
    const { db, T } = memDb({ ...seedProv(), nexus_bots: [
      { id: "11111111-1111-4111-8111-111111111111", owner_id: "adm", name: "Cobrança", public_id: "q", status: "teste", model_test: null, model_prod: null, config: { instructions: "Boleto vence dia 10." } },
      { id: "22222222-2222-4222-8222-222222222222", owner_id: "outro", name: "Alheio", public_id: "z", status: "teste", model_test: null, model_prod: null, config: {} },
    ] });
    fakeAi([
      { tool: "consultar_agente", args: { agente: "Cobrança", pergunta: "quando vence o boleto?" } },
      { text: "Vence dia 10." },
      { text: "Seu boleto vence dia 10." },
    ]);
    const os = bot({ booking: { enabled: false }, linkedBots: [{ id: "11111111-1111-4111-8111-111111111111", name: "Cobrança", when: "financeiro" }, { id: "22222222-2222-4222-8222-222222222222", name: "Alheio", when: "" }] });
    const r = await botTurn(db, os, { channel: "web", externalId: "v9", text: "quando vence meu boleto?", now: NOW });
    expect(r.reply).toBe("Seu boleto vence dia 10.");
    const sub = T.nexus_bot_contacts!.find((c) => c.bot_id === "11111111-1111-4111-8111-111111111111");
    expect(sub?.external_id).toMatch(/^aios:bot1:/);
    fakeAi([{ tool: "consultar_agente", args: { agente: "Alheio", pergunta: "oi" } }, { text: "ok" }]);
    await botTurn(db, os, { channel: "web", externalId: "v9", text: "e o outro?", now: NOW });
    expect(T.nexus_bot_contacts!.some((c) => c.bot_id === "22222222-2222-4222-8222-222222222222")).toBe(false);
  });
});
