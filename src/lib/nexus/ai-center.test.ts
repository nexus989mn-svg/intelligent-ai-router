import { describe, expect, it } from "vitest";
import { isFreeModel, parseModelList, estimateCaps, mergeCaps } from "./ai/capabilities";
import { normalizeOmniBase, omniConfig, resolveOmniRow } from "./ai/omniroute";
import { orderBySpecialty } from "./ai/routes.server";
import { routeTargets, specialtyForChat } from "./ai/specialties";
import { classifyError, creditState, summarizeUsage } from "./ai/usage";

describe("OmniRoute", () => {
  it("normaliza o endereço para /v1", () => {
    expect(normalizeOmniBase("https://omni.fly.dev")).toBe("https://omni.fly.dev/v1");
    expect(normalizeOmniBase("https://omni.fly.dev/v1/")).toBe("https://omni.fly.dev/v1");
    expect(normalizeOmniBase("ftp://x")).toBeNull();
    expect(normalizeOmniBase("")).toBeNull();
  });
  it("aponta o que falta e recusa localhost", () => {
    expect(omniConfig({}).missing).toEqual(["NEXUS_AI_BASE_URL", "NEXUS_AI_API_KEY"]);
    const local = omniConfig({
      NEXUS_AI_BASE_URL: "http://localhost:20128/v1",
      NEXUS_AI_API_KEY: "k",
    });
    expect(local.localhost).toBe(true);
    expect(local.configured).toBe(false);
    const ok = omniConfig({ NEXUS_AI_BASE_URL: "https://o.fly.dev", NEXUS_AI_API_KEY: "k" });
    expect(ok.configured).toBe(true);
    expect(ok.defaultModel).toBe(""); // nunca "auto" sozinho (pode cair em pago)
  });
  it("só troca a linha do omniroute", () => {
    const row = { slug: "groq", base_url: "https://g/v1", default_model: "x" };
    expect(resolveOmniRow(row)).toBe(row);
  });
});

describe("só modelos gratuitos", () => {
  it("segue o preço do provedor, :free do OpenRouter e free do OmniRoute", () => {
    expect(isFreeModel("openrouter", "meta/llama:free", null)).toBe(true);
    expect(isFreeModel("openrouter", "openai/gpt-5", null)).toBe(false);
    expect(isFreeModel("omniroute", "auto/coding:free", null)).toBe(true);
    expect(isFreeModel("omniroute", "auto", null)).toBe(false);
    expect(isFreeModel("groq", "llama-3.3-70b", null)).toBe(true);
    expect(isFreeModel("deepinfra", "x", null)).toBe(false);
    expect(isFreeModel("groq", "x", false)).toBe(false);
    expect(isFreeModel("fireworks", "x", true)).toBe(true);
  });
});

describe("catálogo", () => {
  it("lê metadados do OpenRouter (modalidades, ferramentas, preço)", () => {
    const [m] = parseModelList("openrouter", {
      data: [
        {
          id: "google/gemma-3-27b-it:free",
          name: "Gemma 3 27B",
          context_length: 96000,
          architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
          supported_parameters: ["tools", "temperature"],
          pricing: { prompt: "0", completion: "0" },
        },
      ],
    });
    expect(m.caps).toMatchObject({ chat: "metadados", vision: "metadados", tools: "metadados" });
    expect(m.free).toBe(true);
    expect(m.context).toBe(96000);
  });
  it("Gemini: tira o prefixo models/ e separa embeddings", () => {
    const list = parseModelList("gemini", {
      models: [
        {
          name: "models/gemini-2.5-flash",
          supportedGenerationMethods: ["generateContent"],
          inputTokenLimit: 1048576,
        },
        { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
      ],
    });
    expect(list[0].model_id).toBe("gemini-2.5-flash");
    expect(list[0].caps.chat).toBe("metadados");
    expect(list[1].caps).toEqual({ embeddings: "metadados" });
  });
  it("estimativa pelo nome fica marcada como estimada", () => {
    expect(estimateCaps("whisper-large-v3")).toEqual({ stt: "estimado" });
    expect(estimateCaps("qwen3-coder-480b").code).toBe("estimado");
  });
  it("não perde capacidade confirmada por teste ao redescobrir", () => {
    expect(mergeCaps({ vision: "teste" }, { chat: "estimado" })).toEqual({
      chat: "estimado",
      vision: "teste",
    });
  });
});

describe("especialidades", () => {
  it("ordem: escolhidos primeiro com o modelo certo, resto da fila depois", () => {
    const provs = [{ slug: "groq" }, { slug: "gemini" }, { slug: "cerebras" }];
    const r = orderBySpecialty(provs, [
      { provider_slug: "cerebras", model_id: "qwen-3" },
      { provider_slug: "gemini", model_id: "gemini-2.5-flash" },
    ]);
    expect(r.ordered.map((p) => p.slug)).toEqual(["cerebras", "gemini", "groq"]);
    expect(r.models.get("cerebras")).toBe("qwen-3");
  });
  it("sem rota, a fila não muda", () => {
    const provs = [{ slug: "a" }, { slug: "b" }];
    expect(orderBySpecialty(provs, []).ordered).toBe(provs);
    expect(routeTargets(null)).toEqual([]);
    expect(
      routeTargets({
        specialty: "code",
        provider_slug: "a",
        model_id: "m",
        fallbacks: [{ provider_slug: "a", model_id: "m" }],
        enabled: true,
      }),
    ).toHaveLength(1);
  });
  it("classifica a mensagem do chat", () => {
    expect(specialtyForChat({ message: "corrige esse bug no React" })).toBe("code");
    expect(specialtyForChat({ message: "o que é isso?", hasImage: true })).toBe("vision");
    expect(specialtyForChat({ message: "pesquisa", tool: "web" })).toBe("research");
    expect(specialtyForChat({ message: "analise os prós e contras" })).toBe("reasoning");
    expect(specialtyForChat({ message: "bom dia" })).toBe("chat");
  });
});

describe("consumo", () => {
  it("soma por modelo e explica as falhas", () => {
    const u = summarizeUsage(
      [
        {
          ts: "",
          provider_slug: "groq",
          model: "llama",
          success: true,
          latency_ms: 100,
          est_tokens: 50,
        },
        {
          ts: "",
          provider_slug: "groq",
          model: "llama",
          success: false,
          latency_ms: null,
          est_tokens: 0,
          switch_reason: "rate_limit",
        },
        {
          ts: "",
          provider_slug: "huggingface",
          model: "spaces-clone",
          success: false,
          latency_ms: 1,
          est_tokens: 0,
          error: "exceeded your ZeroGPU quota",
        },
      ],
      [{ slug: "deepinfra", name: "DeepInfra", status: "no_credit", last_error: null }],
    );
    expect(u.total).toBe(3);
    expect(u.models[0]).toMatchObject({ provider_slug: "groq", requests: 2, ok: 1, avgMs: 100 });
    expect(u.reasons.map((r) => r.reason).sort()).toEqual([
      "Cota de GPU (Hugging Face)",
      "Limite de uso",
    ]);
    expect(u.credits[0].state).toBe("sem_credito");
    expect(creditState("active", null)).toBe("ok");
    expect(classifyError(null, "401 Invalid JWT")).toBe("Chave / autenticação");
  });
});
