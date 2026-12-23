import { describe, expect, it } from "vitest";
import { isQuestion } from "./build-chat.server";
import { isWeakModel, STRONG_FALLBACK } from "./build-quality";

describe("V35 criar projeto", () => {
  it("pergunta durante a construção vai para o chat; pedido vira ajuste anotado", () => {
    expect(isQuestion("Como tá indo?")).toBe(true);
    expect(isQuestion("o que falta")).toBe(true);
    expect(isQuestion("Falta menu com dashboard e o ícone do Instagram")).toBe(false);
    expect(isQuestion("Tudo bem continua")).toBe(false);
  });
  it("separa modelo forte de fraco", () => {
    expect(isWeakModel("gemini-2.5-flash")).toBe(false); // V38: está na lista gratuita de construção
    expect(isWeakModel("openai/gpt-4o-mini")).toBe(true);
    expect(isWeakModel("claude-sonnet-5")).toBe(false);
    expect(isWeakModel("openai/gpt-5.3-codex")).toBe(false);
    expect(isWeakModel("qwen/qwen-2.5-coder-32b-instruct:free")).toBe(false);
    expect(STRONG_FALLBACK.every((t) => !isWeakModel(t.model_id))).toBe(true);
  });
});

import { extractTechniques } from "./build-ref";
import { wantsToSkipInterview } from "./build-chat.server";
describe("V36", () => {
  it("tira da referência o código de movimento, não o resto", () => {
    const t = extractTechniques([
      { path: "src/Hero.tsx", content: "import x from 'y';\nconst a = 1;\n" + "// nada\n".repeat(30) + "gsap.to('.c', { scrollTrigger: { pin: true, scrub: true } });\n" },
      { path: "src/util.ts", content: "export const soma = (a, b) => a + b;\n" },
      { path: "src/styles.css", content: ".x { transition: transform .4s }\n@keyframes sobe { from { opacity: 0 } }\n" },
    ]);
    expect(t).toContain("scrollTrigger");
    expect(t).toContain("@keyframes");
    expect(t).not.toContain("soma");
  });
  it("'pode seguir' encerra a entrevista com as recomendações", () => {
    expect(wantsToSkipInterview("pode seguir")).toBe(true);
    expect(wantsToSkipInterview("Q1 sim, conceito 2, segue")).toBe(true);
    expect(wantsToSkipInterview("Q1 sim, conceito 2")).toBe(false);
  });
});

import { demoteRecentFailures } from "./gateway";
describe("V49: fila sem travar", () => {
  it("quem estourou o tempo há pouco vai para o fim; quem voltou a responder fica", () => {
    const now = Date.parse("2026-12-23T03:00:00Z");
    const list = [
      { slug: "mistral", last_error: "timeout: 30s", last_error_at: "2026-12-23T02:55:00Z", last_used_at: "2026-12-22T10:00:00Z" },
      { slug: "gemini", last_error: "unavailable: 503", last_error_at: "2026-12-23T02:50:00Z", last_used_at: "2026-12-23T02:58:00Z" },
      { slug: "kilo", last_error: "timeout", last_error_at: "2026-12-23T01:00:00Z", last_used_at: null },
    ];
    expect(demoteRecentFailures(list, now).map((p) => p.slug)).toEqual(["gemini", "kilo", "mistral"]);
  });
});

import { studiesFor } from "./build.server";
describe("V51: estudo só quando tem a ver", () => {
  it("pizzaria não aprende com estudo de barbearia; citar o nome traz o estudo", async () => {
    const rows = [
      { id: "1", kind: "build_ref", prompt: "Diferenciadus-site-painel", meta: { study: "Barbearia de quebrada: agendamento de corte, barba, navalha, cadeira de barbeiro." } },
      { id: "2", kind: "build", prompt: "forno-italiano", meta: { type: "landing", approved: true, plan: { name: "forno-italiano" }, study: "Pizzaria napolitana com forno a lenha, massa de fermentação longa, cardápio de pizzas." } },
    ];
    const db = { from: () => ({ select: () => ({ in: () => ({ order: () => ({ limit: async () => ({ data: rows }) }) }) }) }) };
    const r = await studiesFor(db as any, "landing", "Cria um site cinematográfico para uma pizzaria napolitana com forno a lenha e massa de fermentação de 48 horas", null).catch((e) => ({ error: String(e) }));
    expect((r as any).top?.map((s: any) => s.name) ?? r).toEqual(["forno-italiano"]);
    const r2: any = await studiesFor(db as any, "landing", "Site no estilo do Diferenciadus-site-painel para pizzaria", null);
    expect(r2.top.map((s: any) => s.name)).toContain("Diferenciadus-site-painel");
  });
});
