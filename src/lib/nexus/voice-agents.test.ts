import { describe, expect, it, vi, afterEach } from "vitest";
import { pickBestWindow } from "@/lib/audio/to-wav";
import { langCode, textSimilarity, transcribe } from "./media/voice-agents.server";

afterEach(() => vi.unstubAllGlobals());

describe("agente da amostra", () => {
  it("escolhe o trecho com fala em vez do começo em silêncio", () => {
    const rate = 1000;
    const data = new Float32Array(30 * rate); // 30 s
    // 0–10 s silêncio, 10–25 s fala, 25–30 s fala estourada
    for (let i = 10 * rate; i < 25 * rate; i++) data[i] = 0.3 * Math.sin(i / 3);
    for (let i = 25 * rate; i < 30 * rate; i++) data[i] = i % 2 ? 1 : -1;
    const w = pickBestWindow(data, rate, 12);
    expect(w.start).toBeGreaterThanOrEqual(10 * rate - 50);
    expect(w.end).toBeLessThanOrEqual(25 * rate + 50);
    expect(w.speechRatio).toBeGreaterThan(0.9);
    expect(w.clipped).toBe(0);
  });
});

describe("agentes de idioma e revisor", () => {
  it("converte o idioma do Whisper", () => {
    expect(langCode("Portuguese")).toBe("pt");
    expect(langCode("japanese")).toBe("ja");
    expect(langCode("pt")).toBe("pt");
    expect(langCode(null)).toBeNull();
  });
  it("mede a semelhança entre texto pedido e ouvido", () => {
    expect(textSimilarity("Olá, eu sou o Goku!", "ola eu sou o goku")).toBe(1);
    expect(textSimilarity("Olá eu sou o Goku", "ola eu sou")).toBeLessThan(0.75);
    expect(textSimilarity("Olá eu sou o Goku", "")).toBe(0);
  });
  it("chama o Whisper do Groq e lê o idioma", async () => {
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      expect(url).toContain("api.groq.com/openai/v1/audio/transcriptions");
      expect(init.headers.Authorization).toBe("Bearer gsk_x");
      return new Response(JSON.stringify({ text: "Olá", language: "portuguese" }));
    });
    const r = await transcribe("gsk_x", new Uint8Array(10), "audio/wav");
    expect(r).toEqual({ text: "Olá", language: "pt" });
  });
});
