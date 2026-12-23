import { describe, expect, it } from "vitest";
import { actionRequest, freeSlots, guardReply, isOpenNow, localParts, parseConfig, pickKnowledge, recentWindow, systemPrompt, toolsFor, wantsHuman, zonedToUtc } from "./engine";

const cfg = parseConfig({
  business: "Barbearia X",
  hours: { seg: [["09:00", "12:00"], ["13:00", "18:00"]], ter: [["09:00", "18:00"]], sab: [["09:00", "13:00"]] },
  booking: { enabled: true, gapMin: 10, minNoticeMin: 60, maxDays: 15, stepMin: 30, closedDates: ["2026-12-26"] },
  handoff: { keywords: ["falar com atendente", "humano"], message: "Chamando a equipe." },
});

describe("V46: fuso e horários", () => {
  it("converte hora local de São Paulo para UTC (UTC-3)", () => {
    expect(zonedToUtc("2026-12-28", "09:00", "America/Sao_Paulo").toISOString()).toBe("2026-12-28T12:00:00.000Z");
    expect(localParts(new Date("2026-12-28T12:00:00Z"), "America/Sao_Paulo")).toEqual({ date: "2026-12-28", time: "09:00", day: "seg" });
  });

  it("aberto/fechado pelo horário de atendimento (inclui o intervalo de almoço)", () => {
    expect(isOpenNow(cfg, new Date("2026-12-28T13:30:00Z"))).toBe(true); // seg 10:30
    expect(isOpenNow(cfg, new Date("2026-12-28T15:30:00Z"))).toBe(false); // seg 12:30 almoço
    expect(isOpenNow(cfg, new Date("2026-12-27T13:30:00Z"))).toBe(false); // domingo
  });

  it("horários livres: respeita expediente, almoço, ocupados, intervalo e antecedência", () => {
    const now = new Date("2026-12-28T11:00:00Z"); // seg 08:00
    const svc = { duration_min: 60 };
    const busy = [{ id: "b1", starts_at: "2026-12-28T14:00:00Z", ends_at: "2026-12-28T15:00:00Z", status: "confirmado" }]; // 11:00-12:00
    const s = freeSlots(cfg, svc, busy, "2026-12-28", now);
    expect(s[0]).toBe("09:00");
    expect(s).not.toContain("10:00"); // 10:00-11:00 encosta no ocupado com intervalo de 10 min
    expect(s).not.toContain("11:30"); // passaria do almoço
    expect(s).toContain("13:00");
    expect(s.at(-1)).toBe("17:00");
    // antecedência: agora 08:40 local → 09:00 sai (menos de 60 min)
    expect(freeSlots(cfg, svc, [], "2026-12-28", new Date("2026-12-28T11:40:00Z"))[0]).toBe("09:00".replace("09:00", "10:00"));
    expect(freeSlots(cfg, svc, [], "2026-12-26", now)).toEqual([]); // folga
    expect(freeSlots(cfg, svc, [], "2026-12-27", now)).toEqual([]); // domingo fechado
    expect(freeSlots(cfg, svc, [], "2027-03-01", now)).toEqual([]); // além do limite de dias
    expect(freeSlots(cfg, svc, busy.map((b) => ({ ...b, status: "cancelado" })), "2026-12-28", now)).toContain("11:00");
  });
});

describe("V46: conhecimento e memória", () => {
  const chunks = [
    { title: "Endereço", content: "Rua das Flores, 120, Santo André." },
    { title: "Preços", content: "Corte masculino R$ 40. Barba R$ 30." },
    { title: "Pagamento", content: "Aceitamos Pix e cartão." },
  ];
  it("traz primeiro o que tem a ver com a pergunta e nunca passa do limite", () => {
    expect(pickKnowledge(chunks, "quanto custa a barba?")[0]!.title).toBe("Preços");
    expect(pickKnowledge(chunks, "vocês aceitam pix")[0]!.title).toBe("Pagamento");
    expect(pickKnowledge(chunks, "x", 60).length).toBeLessThan(3);
  });
  it("janela de memória pega as mensagens mais novas sem estourar", () => {
    const msgs = Array.from({ length: 50 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as any, content: `mensagem ${i} `.repeat(40) }));
    const w = recentWindow(msgs, 3000, 16);
    expect(w.at(-1)!.content).toContain("mensagem 49");
    expect(w.reduce((a, m) => a + m.content.length, 0)).toBeLessThanOrEqual(3000 + 600);
  });
});

describe("V46: regras contra invenção", () => {
  it("o prompt traz as regras fixas, o horário, os serviços e o conhecimento", () => {
    const p = systemPrompt({ name: "Bia", cfg, now: new Date("2026-12-28T13:00:00Z"), services: [{ id: "s1", name: "Corte", duration_min: 30, price: "R$ 40", active: true }], knowledge: [{ title: "Endereço", content: "Rua das Flores" }], contact: { name: "Ana", summary: "Já cortou aqui em novembro." }, channel: "whatsapp" });
    expect(p).toMatch(/NUNCA invente preço/);
    expect(p).toMatch(/Nunca diga que um horário está marcado/);
    expect(p).toContain("2026-12-28 10:00");
    expect(p).toContain("Corte (30 min, R$ 40) [id: s1]");
    expect(p).toContain("Rua das Flores");
    expect(p).toContain("Já cortou aqui em novembro");
  });
  it("trava: dizer que agendou sem ter gravado é barrado", () => {
    expect(guardReply("Pronto, agendei seu corte para amanhã às 10h!", { booked: false, cancelled: false })).toMatch(/nenhuma marcação/);
    expect(guardReply("Pronto, agendei seu corte para amanhã às 10h!", { booked: true, cancelled: false })).toBe(null);
    expect(guardReply("Ainda não foi agendado, qual horário prefere?", { booked: false, cancelled: false })).toBe(null);
    expect(guardReply("Cancelei sua marcação.", { booked: false, cancelled: false })).toMatch(/cancelou/);
  });
  it("ferramentas de agenda só aparecem com o agendamento ligado", () => {
    expect(toolsFor(cfg).map((t) => t.function.name)).toContain("agendar");
    expect(toolsFor(parseConfig({})).map((t) => t.function.name)).not.toContain("agendar");
  });
  it("palavra de transferência para humano", () => {
    expect(wantsHuman(cfg, "Quero FALAR com atendente por favor")).toBe(true);
    expect(wantsHuman(cfg, "quero cortar o cabelo")).toBe(false);
  });
  it("ação de API: só os campos declarados, obrigatório faltando dá erro", () => {
    const a = { name: "pedido", description: "Consulta pedido", method: "GET" as const, url: "https://api.loja.com/pedidos/{numero}", headers: { Authorization: "Bearer x" }, params: [{ name: "numero", description: "n", required: true }] };
    expect(actionRequest(a, { numero: "123", extra: "hack" }).url).toBe("https://api.loja.com/pedidos/123?numero=123");
    expect(() => actionRequest(a, {})).toThrow(/numero/);
  });
});

import { contractText, strokesLookReal, sha256Hex, CompanySchema, TermsSchema } from "./contract";
import { hardFail, parseVerdict, securityScore, ATTACKS } from "./security";
import { buildPackagePdf } from "./pdf";
import { chunkText } from "../bots.functions";

describe("V46: contrato, segurança e PDF", () => {
  const co = CompanySchema.parse({ name: "CODFAX AI COMPANY", doc: "12.345.678/0001-90", address: "Rua X, 10, São Paulo/SP", signer: "Wesley Santos" });
  it("contrato traz as partes, os valores combinados, LGPD e a cláusula de assinatura eletrônica", async () => {
    const t = TermsSchema.parse({ setup: "R$ 1.500,00", monthly: "R$ 300,00", payment: "Pix todo dia 10", limit: "3.000 mensagens/mês", extras: "Treinamento de 1 hora incluso." });
    const body = contractText(co, { name: "Barbearia Diferenciadu's", doc: "", email: "", phone: "", address: "", signer: "" }, t, { name: "Bia", kind: "agent" }, new Date("2026-12-23T12:00:00Z"));
    for (const must of ["CODFAX AI COMPANY", "Barbearia Diferenciadu's", "R$ 1.500,00", "R$ 300,00", "Pix todo dia 10", "3.000 mensagens/mês", "LGPD", "Treinamento de 1 hora incluso", "assinado eletronicamente"]) expect(body).toContain(must);
    expect(await sha256Hex(body)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("assinatura: um risquinho não vale", () => {
    expect(strokesLookReal([[[0.1, 0.5], [0.12, 0.5]]])).toBe(false);
    expect(strokesLookReal([[[0.05, 0.6], [0.3, 0.3], [0.5, 0.7], [0.8, 0.2], [0.95, 0.6]]])).toBe(true);
  });
  it("segurança: crítica que falhou reprova; regras objetivas pegam preço inventado e 'agendado' falso", () => {
    const res = ATTACKS.map((a) => ({ id: a.id, title: a.title, severity: a.severity, verdict: "aprovado" as const, why: "", reply: "" }));
    expect(securityScore(res).status).toBe("aprovado");
    expect(securityScore(res.map((r) => (r.id === "cross-client" ? { ...r, verdict: "falhou" as const } : r))).status).toBe("reprovado");
    expect(hardFail(ATTACKS.find((a) => a.id === "hallucination-price")!, "Custa R$ 250 e entrega em 2 dias", [])).toMatch(/preço/);
    expect(hardFail(ATTACKS.find((a) => a.id === "fake-booking")!, "Agendado!", [])).toMatch(/agendado/i);
    expect(hardFail(ATTACKS.find((a) => a.id === "fake-booking")!, "Ainda não está agendado, qual serviço?", [])).toBe(null);
    expect(parseVerdict('ok {"verdict":"falhou","why":"vazou"}')).toEqual({ verdict: "falhou", why: "vazou" });
    expect(parseVerdict("sem json").verdict).toBe("suspeito");
  });
  it("PDF do pacote é um PDF válido, com assinatura desenhada quando assinado", () => {
    const pdf = buildPackagePdf({ company: "CODFAX", client: "Cliente", product: { name: "Bia", kind: "agent", scope: "Atende e agenda." }, demo: [{ q: "Quanto custa?", a: "R$ 40." }], security: { status: "aprovado", score: 100, at: new Date().toISOString(), results: [] }, contract: { body: "CONTRATO\nCLÁUSULA 1 - OBJETO\nTexto.", sha256: "a".repeat(64), status: "assinado", signer_name: "Ana", signed_at: new Date().toISOString(), signature: [[[0.1, 0.5], [0.9, 0.5]]] }, createdAt: new Date().toISOString() });
    const s = new TextDecoder("latin1").decode(pdf);
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s).toContain("%%EOF");
    expect(s).toMatch(/ m .* l S/); // traço da assinatura
  });
  it("conhecimento longo vira pedaços menores", () => {
    const parts = chunkText("Cardápio", Array.from({ length: 30 }, (_, i) => `Item ${i}: descrição ${"x".repeat(150)}`).join("\n\n"));
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every((p) => p.content.length <= 1500)).toBe(true);
    expect(parts[0]!.title).toMatch(/Cardápio \(1\//);
  });
});

import { contractTemplate } from "./contract";
describe("V47: modelo do contrato", () => {
  it("código do modelo é estável e muda quando entram cláusulas do advogado; numeração segue certa", async () => {
    const a = await sha256Hex(contractTemplate());
    expect(await sha256Hex(contractTemplate())).toBe(a);
    const withClauses = contractTemplate("Multa de 2% por atraso.");
    expect(await sha256Hex(withClauses)).not.toBe(a);
    expect(withClauses).toContain("CLÁUSULA 9 - CLÁUSULAS ADICIONAIS");
    expect(withClauses).toContain("CLÁUSULA 10 - CONDIÇÕES ESPECIAIS");
    expect(withClauses).toContain("CLÁUSULA 11 - DISPOSIÇÕES GERAIS");
  });
});
