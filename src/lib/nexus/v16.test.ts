import { describe, expect, it } from "vitest";
import { chunkText, looksSecret, parsePick, parsePlan, parseReview, recallPrompt, toVec } from "./study";

describe("V16: a Nexus estuda", () => {
  it("corta textos em pedaços com sobra, sem perder conteúdo", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("curto")).toEqual(["curto"]);
    const longo = Array.from({ length: 40 }, (_, i) => `Parágrafo ${i} ${"x".repeat(80)}`).join("\n\n");
    const parts = chunkText(longo, 600, 100);
    expect(parts.length).toBeGreaterThan(4);
    expect(parts.every((p) => p.length <= 600)).toBe(true);
    expect(parts.join(" ")).toContain("Parágrafo 39");
  });
  it("não aprende segredo, mas aprende telefone e data", () => {
    expect(looksSecret("minha chave sk-abcdefghijklmnopqrstuv")).toBe(true);
    expect(looksSecret("token: abcdef1234567890")).toBe(true);
    expect(looksSecret("cartão 4111 1111 1111 1111")).toBe(true);
    expect(looksSecret("WhatsApp 5511936200449, reunião 2026-12-18")).toBe(false);
    expect(looksSecret("Faça uma landing page de confeitaria")).toBe(false);
  });
  it("vetor no formato do pgvector", () => {
    expect(toVec([0.1, -2, NaN])).toBe("[0.1,-2,0]");
  });
  it("só lembra do que é parecido o bastante", () => {
    const t = recallPrompt(
      [
        { title: "Proposta TW", content: "Landing page R$ 1.500", similarity: 0.7 },
        { title: "Nada a ver", content: "receita de bolo", similarity: 0.2 },
      ],
      [{ prompt: "faça uma copy", answer: "Copy aprovada", similarity: 0.8 }],
    );
    expect(t).toContain("Proposta TW");
    expect(t).not.toContain("receita de bolo");
    expect(t).toContain("Copy aprovada");
    expect(recallPrompt([], [])).toBe("");
  });
  it("Modo Turbo entende plano, revisão e escolha", () => {
    expect(parsePlan('```json\n[{"titulo":"A","tarefa":"fazer A","tipo":"code"},{"tarefa":"fazer B","tipo":"xyz"}]\n```')).toEqual([
      { titulo: "A", tarefa: "fazer A", tipo: "code" },
      { titulo: "fazer B", tarefa: "fazer B", tipo: "chat" },
    ]);
    expect(parsePlan("sem json")).toEqual([]);
    expect(parseReview('{"ok":false,"falta":"faltou o preço"}')).toEqual({ ok: false, falta: "faltou o preço" });
    expect(parseReview('{"ok":true}').ok).toBe(true);
    expect(parsePick("A melhor é a 2.", 3)).toBe(1);
    expect(parsePick("nenhuma", 3)).toBe(0);
  });
});

import { vi } from "vitest";
const calls: any[] = [];
let script: ((m: any[]) => string)[] = [];
vi.mock("./gateway", () => ({
  runGateway: async (_db: any, req: any) => {
    calls.push(req.messages);
    const f = script.shift();
    return f ? { ok: true, text: f(req.messages), provider_slug: "groq", provider_name: "Groq", model: "m", latency_ms: 1, attempts: 1 } : { ok: false, error: "x", tried: [] };
  },
}));
import { runTurbo } from "./turbo.server";

describe("V16: Modo Turbo", () => {
  const input = (userText: string) => ({
    system: "sys",
    past: [],
    current: { role: "user", content: userText },
    userText,
    specialty: "chat",
    targets: [],
  });
  it("pedido curto: melhor de 3 e escolhe a indicada", async () => {
    calls.length = 0;
    script = [() => '[{"tarefa":"responder"}]', () => "A", () => "B", () => "C", () => "3"];
    const r: any = await runTurbo({}, input("me dá um título"));
    expect(r.ok).toBe(true);
    expect(r.text).toBe("C");
    expect(r.turbo.calls).toBe(5);
  });
  it("pedido em passos: faz, confere, corrige e junta, sem passar de 8 chamadas", async () => {
    calls.length = 0;
    const longo = "Monte uma proposta completa ".repeat(30);
    script = [
      () => '[{"titulo":"Escopo","tarefa":"escrever escopo","tipo":"chat"},{"titulo":"Preço","tarefa":"calcular preço","tipo":"reasoning"}]',
      () => "escopo v1",
      () => '{"ok":false,"falta":"faltou prazo"}',
      () => "escopo v2 com prazo",
      () => "preço R$ 1.500",
      () => '{"ok":true}',
      () => "FINAL",
    ];
    const r: any = await runTurbo({}, input(longo));
    expect(r.ok).toBe(true);
    expect(r.text).toBe("FINAL");
    expect(r.turbo.steps).toEqual(["Escopo", "Preço"]);
    expect(r.turbo.calls).toBeLessThanOrEqual(8);
    expect(JSON.stringify(calls.at(-1))).toContain("escopo v2 com prazo");
  });
});

import { dispatchFilm } from "./film.functions";
describe("V16: voz em português no GitHub", () => {
  it("dispara o workflow de voz com o token do pedido", async () => {
    let url = "";
    let body: any = null;
    const f = (async (u: string, init: any) => {
      url = u;
      body = JSON.parse(init.body);
      return new Response(null, { status: 204 });
    }) as any;
    expect(await dispatchFilm("j1", "tok", { GITHUB_FILM_TOKEN: "t", GITHUB_FILM_REF: "main" } as any, f, "nexus-voice.yml")).toEqual({ ok: true });
    expect(url).toContain("/actions/workflows/nexus-voice.yml/dispatches");
    expect(body.inputs).toEqual({ job_id: "j1", job_token: "tok" });
  });
});
