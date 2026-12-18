import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs sem tipos (roda no GitHub Actions)
import { contract, extractHtml } from "../../../tools/nexus-film/agent.mjs";
import { dispatchFilm } from "./film.functions";
import { filmAuthorized, jobTokenOk, sha256Hex } from "../../routes/api/public/film/job";
import styles from "./film-styles.json";

describe("V15: filmes em código", () => {
  it("tira o index.html da resposta da IA", () => {
    expect(extractHtml("Aqui:\n```html\n<!DOCTYPE html><html><body>x</body></html>\n```")).toBe(
      "<!DOCTYPE html><html><body>x</body></html>",
    );
    expect(extractHtml("<html><body>y</body></html> fim")).toBe("<html><body>y</body></html>");
    expect(extractHtml("não sei")).toBeNull();
  });
  it("o contrato pede DUR, render, READY e nada da internet", () => {
    const c = contract(30, "1280x720");
    expect(c).toContain("window.DUR = 30");
    expect(c).toContain("window.render");
    expect(c).toContain("window.READY");
    expect(c).toContain("Nada da internet");
  });
  it("só estilos que rodam sem gerador de imagem nem material próprio", () => {
    expect((styles as any[]).length).toBeGreaterThan(80);
    expect((styles as any[]).some((s) => s.slug === "manga-panels")).toBe(false);
    expect((styles as any[]).some((s) => s.category === "Edit & Documentary")).toBe(false);
  });
  it("dispara o GitHub e tenta master se main não existir", async () => {
    const calls: any[] = [];
    const f = (async (url: string, init: any) => {
      calls.push(JSON.parse(init.body).ref);
      return new Response(calls.length === 1 ? "No ref found" : null, { status: calls.length === 1 ? 422 : 204 });
    }) as any;
    expect(await dispatchFilm("abc", "tok", { GITHUB_FILM_TOKEN: "t" } as any, f)).toEqual({ ok: true });
    expect(calls).toEqual(["main", "master"]);
    expect((await dispatchFilm("abc", "tok", {} as any, f)).ok).toBe(false);
  });
  it("a ponte só aceita o token da Nexus", () => {
    expect(filmAuthorized("Bearer 1234567890abcdef", "1234567890abcdef")).toBe(true);
    expect(filmAuthorized("Bearer errado", "1234567890abcdef")).toBe(false);
    expect(filmAuthorized("Bearer x", undefined)).toBe(false);
  });
});

import { isFreeModel } from "./ai/capabilities";
describe("V15: Puter como provedor", () => {
  it("o Puter entra na fila de provedores com qualquer modelo dele", () => {
    expect(isFreeModel("puter", "gpt-5.4-nano", null)).toBe(true);
    expect(isFreeModel("puter", "claude-sonnet-5", null)).toBe(true);
  });
});

describe("V15: token do pedido", () => {
  it("só vale para o filme dele e enquanto não terminou", async () => {
    const tok = "a".repeat(48);
    const job = { status: "running", meta: { token_hash: await sha256Hex(tok) } };
    expect(await jobTokenOk(`Bearer ${tok}`, job)).toBe(true);
    expect(await jobTokenOk(`Bearer ${"b".repeat(48)}`, job)).toBe(false);
    expect(await jobTokenOk(`Bearer ${tok}`, { ...job, status: "succeeded" })).toBe(false);
    expect(await jobTokenOk(`Bearer ${tok}`, { status: "running", meta: {} })).toBe(false);
  });
});
