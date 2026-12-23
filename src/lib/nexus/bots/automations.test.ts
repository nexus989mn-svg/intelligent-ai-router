import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../vault.server", () => ({ open: async () => "TOKEN-META", bindOf: () => "b", seal: async (x: string) => x }));
import { fireAutomations, runReminders } from "./automations.server";

function memDb(T: Record<string, any[]>) {
  const from = (t: string) => {
    const f: ((r: any) => boolean)[] = [];
    let op: "select" | "update" = "select";
    let vals: any = null;
    let lim = 1e9;
    const rows = () => (T[t] ??= []).filter((x) => f.every((p) => p(x))).slice(0, lim);
    const run = () => {
      const r = rows();
      if (op === "update") for (const x of r) Object.assign(x, vals);
      return r;
    };
    const c: any = {
      select: () => c,
      eq: (k: string, v: any) => (f.push((x) => x[k] === v), c),
      is: (k: string, v: any) => (f.push((x) => (x[k] ?? null) === v), c),
      gt: (k: string, v: any) => (f.push((x) => x[k] > v), c),
      lte: (k: string, v: any) => (f.push((x) => x[k] <= v), c),
      order: () => c,
      limit: (n: number) => ((lim = n), c),
      update: (v: any) => ((op = "update"), (vals = v), c),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: any) => Promise.resolve({ data: run(), error: null }).then(ok),
    };
    return c;
  };
  return { from } as any;
}

const calls: { url: string; body: any }[] = [];
afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
});
function stubFetch() {
  vi.stubGlobal("fetch", async (url: string, init: any) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response("{}", { status: 200 });
  });
}

const cloudNumber = { id: "n1", bot_id: "b1", owner_id: "adm", provider: "cloud", status: "conectado", cloud: { phone_number_id: "123456", token_cipher: "x" }, month: "", sent_month: 0 };

describe("V46: automações nativas", () => {
  it("agendamento avisa a equipe no WhatsApp com o texto preenchido e chama o webhook", async () => {
    stubFetch();
    const db = memDb({ nexus_wa_numbers: [{ ...cloudNumber }] });
    const bot = { id: "b1", name: "Bia", config: { automations: [
      { on: "agendamento", action: "avisar_whatsapp", to: "5511999990000", message: "Novo: {nome} {servico} {data} {hora}" },
      { on: "agendamento", action: "webhook", url: "https://hooks.exemplo.com/x" },
      { on: "humano", action: "avisar_whatsapp", to: "5511999990000" },
    ] } };
    const out = await fireAutomations(db, bot, "agendamento", { nome: "Ana", telefone: "5511988887777", servico: "Corte", data: "24/12/2026", hora: "10:00" });
    expect(out).toEqual(["ok:avisar_whatsapp", "ok:webhook"]);
    expect(calls[0]!.url).toContain("graph.facebook.com/v21.0/123456/messages");
    expect(calls[0]!.body).toMatchObject({ to: "5511999990000", text: { body: "Novo: Ana Corte 24/12/2026 10:00" } });
    expect(calls[1]!.body).toMatchObject({ evento: "agendamento", nome: "Ana", servico: "Corte" });
  });

  it("sem WhatsApp ligado não quebra: devolve o erro e segue", async () => {
    stubFetch();
    const db = memDb({ nexus_wa_numbers: [] });
    const out = await fireAutomations(db, { id: "b1", name: "Bia", config: { automations: [{ on: "humano", action: "avisar_whatsapp", to: "5511999990000" }] } }, "humano", { nome: "Ana" });
    expect(out[0]).toMatch(/^erro:avisar_whatsapp:nenhum WhatsApp/);
    expect(calls).toHaveLength(0);
  });

  it("webhook para endereço interno é bloqueado", async () => {
    stubFetch();
    const out = await fireAutomations(memDb({}), { id: "b1", name: "Bia", config: { automations: [{ on: "novo_contato", action: "webhook", url: "https://127.0.0.1/x" }] } }, "novo_contato", {});
    expect(out[0]).toMatch(/^erro:webhook/);
    expect(calls).toHaveLength(0);
  });

  it("lembrete sai uma vez só, para o telefone do cliente, dentro da janela", async () => {
    stubFetch();
    const now = new Date("2026-12-23T12:00:00Z");
    const db = memDb({
      nexus_bots: [{ id: "b1", name: "Bia", status: "ativo", config: { automations: [{ on: "lembrete", hoursBefore: 24, action: "mensagem_cliente" }] } }],
      nexus_wa_numbers: [{ ...cloudNumber }],
      nexus_bot_services: [{ id: "s1", name: "Corte" }],
      nexus_bot_bookings: [
        { id: "bk1aaaaaaaa", bot_id: "b1", status: "confirmado", customer_name: "Ana", customer_phone: "5511988887777", service_id: "s1", starts_at: "2026-12-24T11:00:00.000Z", reminded_at: null },
        { id: "bk2", bot_id: "b1", status: "confirmado", customer_name: "Beto", customer_phone: "5511977776666", service_id: "s1", starts_at: "2026-12-27T13:00:00.000Z", reminded_at: null },
      ],
    });
    expect(await runReminders(db, now)).toEqual({ sent: 1 });
    expect(calls[0]!.body.to).toBe("5511988887777");
    expect(calls[0]!.body.text.body).toContain("Ana");
    expect(calls[0]!.body.text.body).toContain("08:00");
    expect(await runReminders(db, now)).toEqual({ sent: 0 });
  });
});
