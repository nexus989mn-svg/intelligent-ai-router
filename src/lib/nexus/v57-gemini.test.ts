import { expect, test } from "vitest";
import { modelStrength, pickGemini, rankFreeModels, targetRounds } from "@/lib/nexus/build-quality";

test("pickGemini escolhe o Pro e o Flash mais novos", () => {
  const r = pickGemini(["gemini-2.5-pro", "gemini-2.5-flash", "gemini-3.1-pro-preview", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.8-flash-tts", "gemini-pro-latest", "gemini-3-pro-image"]);
  expect(r.pro[0]).toBe("gemini-3.1-pro-preview");
  expect(r.flash).toEqual(["gemini-3.8-flash", "gemini-3.5-flash"]);
});

test("sem IA fixa: modelo novo e maior entra na frente sozinho; morto sai; sem cota vai para o fim", () => {
  const rows = [
    { provider_slug: "gemini", model_id: "gemini-2.5-flash" },
    { provider_slug: "gemini", model_id: "gemini-3.8-flash" },
    { provider_slug: "gemini", model_id: "gemini-3.1-pro-preview" },
    { provider_slug: "gemini", model_id: "gemini-3.8-flash-tts" },
    { provider_slug: "cerebras", model_id: "gpt-oss-120b" },
    { provider_slug: "cloudflare", model_id: "@cf/meta/llama-3.1-8b-instruct" },
    { provider_slug: "openrouter", model_id: "nvidia/nemotron-3-ultra-550b-a55b:free" },
    { provider_slug: "groq", model_id: "meta-llama/llama-prompt-guard-2-22m" },
  ];
  const enabled = new Set(["gemini", "cerebras", "cloudflare", "openrouter", "groq"]);
  const a = rankFreeModels(rows, { enabled });
  expect(a[0]).toEqual({ provider_slug: "gemini", model_id: "gemini-3.1-pro-preview" });
  expect(a.some((t) => /tts|guard/.test(t.model_id))).toBe(false);
  expect(a.at(-1)?.model_id).toContain("8b");
  // surgiu um modelo maior → vai para a frente sem mexer em código
  const b = rankFreeModels([...rows, { provider_slug: "gemini", model_id: "gemini-4.2-pro" }], { enabled });
  expect(b[0].model_id).toBe("gemini-4.2-pro");
  // saiu do ar (404) → sai; sem cota agora (429) → vai para o fim
  const c = rankFreeModels(rows, { enabled, dead: new Set(["gemini|gemini-3.1-pro-preview"]), busy: new Set(["openrouter|nvidia/nemotron-3-ultra-550b-a55b:free"]) });
  expect(c.some((t) => t.model_id === "gemini-3.1-pro-preview")).toBe(false);
  expect(c.findIndex((t) => t.provider_slug === "openrouter")).toBeGreaterThan(c.findIndex((t) => t.provider_slug === "cerebras"));
  expect(modelStrength("x", "whisper-large-v3")).toBeNull();
});

test("rodadas com um modelo por provedor", () => {
  const r = targetRounds([
    { provider_slug: "gemini", model_id: "a" },
    { provider_slug: "gemini", model_id: "b" },
    { provider_slug: "cerebras", model_id: "c" },
  ]);
  expect(r).toEqual([[{ provider_slug: "gemini", model_id: "a" }, { provider_slug: "cerebras", model_id: "c" }], [{ provider_slug: "gemini", model_id: "b" }]]);
});
