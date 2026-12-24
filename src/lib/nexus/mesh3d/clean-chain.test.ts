import { describe, it, expect, vi, beforeEach } from "vitest";

// Kontext simulado: cada chamada lê o pedido e decide (recusa pelo filtro ou devolve imagem)
const kontext = { behavior: [] as ("filter" | "ok" | "busy")[], prompts: [] as string[] };
vi.mock("./gradio.server", () => ({
  GradioSession: class {
    constructor(public base: string, public tok: string | null) {}
    async init() {}
    async upload() { return { path: "in.jpg" }; }
    async run(_fn: string, args: any[]) {
      kontext.prompts.push(String(args[1]));
      const b = kontext.behavior.shift() ?? "ok";
      if (b === "filter") throw new Error("This request was blocked by our content filter.");
      if (b === "busy") throw new Error("GPU busy");
      return [{ path: "out.webp" }];
    }
    fileUrl(p: string) { return `https://kontext/${p}`; }
  },
  pickFiles: (out: any) => out,
}));

const { cleanPhoto } = await import("./prepare.server");
const a = { label: "demon swordsman", description: "black armor with red lines", needs_cleanup: true, reason: "aura", kind: "character" as const, style: "anime", must_have: ["horns"] };
const img = { bytes: new Uint8Array([1, 2, 3]), mime: "image/jpeg" };
const tokens = [{ label: "env", tok: "x" }, { label: "chave2", tok: "y" }, { label: "anonimo", tok: null }];
const admin = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { status: "active", secret_name: "AIzaTEST", default_model: "gemini-2.5-flash" } }) }) }) }) };
let geminiCalls = 0;

beforeEach(() => {
  kontext.behavior = []; kontext.prompts = []; geminiCalls = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).includes("generativelanguage")) {
      geminiCalls++;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inline_data: { mime_type: "image/png", data: btoa("PNG") } }] } }] }), { status: 200 });
    }
    return new Response(new Uint8Array([9, 9]), { status: 200, headers: { "content-type": "image/webp" } });
  });
});

describe("preparo: reservas quando a IA de imagem recusa (V61.3)", () => {
  it("foto aceita: usa o Kontext com o pedido completo em pose T", async () => {
    kontext.behavior = ["ok"];
    const r = await cleanPhoto(img, a, tokens, { admin });
    expect(r.key).toBe("env");
    expect(kontext.prompts[0]).toMatch(/T-pose/);
    expect(kontext.prompts[0]).toMatch(/demon swordsman/);
  });
  it("filtro recusa: não insiste nas outras chaves e tenta o pedido neutro", async () => {
    kontext.behavior = ["filter", "ok"];
    const r = await cleanPhoto(img, a, tokens, { admin });
    expect(kontext.prompts.length).toBe(2); // 1 recusa + 1 neutro (não gastou as outras 2 chaves)
    expect(kontext.prompts[1]).not.toMatch(/demon/i);
    expect(kontext.prompts[1]).toMatch(/T-pose/);
    expect(r.key).toBe("env");
    expect(geminiCalls).toBe(0);
  });
  it("filtro recusa as duas: vai para a imagem do Gemini", async () => {
    kontext.behavior = ["filter", "filter"];
    const r = await cleanPhoto(img, a, tokens, { admin });
    expect(r.key).toBe("gemini-imagem");
    expect(geminiCalls).toBe(1);
  });
  it("GPU ocupada (não é filtro): tenta as outras chaves como antes", async () => {
    kontext.behavior = ["busy", "ok"];
    const r = await cleanPhoto(img, a, tokens, { admin });
    expect(r.key).toBe("chave2");
  });
});
