import { describe, expect, it, vi, afterEach } from "vitest";
import { apiInfo } from "@/lib/nexus/media/voice-clone-hf.server";
const html = "<!doctype html><html></html>";
afterEach(() => vi.unstubAllGlobals());
describe("apiInfo", () => {
  it("pula a página HTML do /info e lê o /gradio_api/info", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      calls.push(u);
      return new Response(
        u.endsWith("/gradio_api/info") ? '{"named_endpoints":{"/generate_tts_audio":{}}}' : html,
        { status: 200 },
      );
    });
    const info = await apiInfo({ prefix: "" } as any, "https://x.hf.space", "hf_x");
    expect(info.named_endpoints["/generate_tts_audio"]).toBeDefined();
    expect(calls[0]).toBe("https://x.hf.space/info");
  });
  it("usa o prefixo da configuração primeiro", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      calls.push(u);
      return new Response('{"named_endpoints":{}}');
    });
    await apiInfo({ prefix: "/gradio_api" } as any, "https://x.hf.space", null);
    expect(calls).toEqual(["https://x.hf.space/gradio_api/info"]);
  });
  it("explica quando nada responde com dados", async () => {
    vi.stubGlobal("fetch", async () => new Response(html));
    await expect(apiInfo({ prefix: "" } as any, "https://x.hf.space", null)).rejects.toThrow(
      /devolveu página/,
    );
  });
});
