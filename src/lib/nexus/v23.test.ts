import { describe, expect, it, vi } from "vitest";
import { mimeOf, previewFile, PREVIEW_HEADERS } from "./preview";
import { puterChat } from "./puter-media.server";

describe("V23", () => {
  it("prévia: rotas do app caem no index.html e nada sai da pasta", () => {
    expect(previewFile("")).toBe("index.html");
    expect(previewFile("assets/index-a1.js")).toBe("assets/index-a1.js");
    expect(previewFile("agenda/hoje")).toBe("index.html");
    expect(previewFile("../segredo.txt")).toBeNull();
    expect(previewFile("%2e%2e%2fsegredo.txt")).toBeNull();
    expect(previewFile("assets/app.wasm")).toBe("assets/app.wasm");
    expect(mimeOf("a/b.css")).toContain("text/css");
    expect(PREVIEW_HEADERS["Content-Security-Policy"]).toMatch(/^sandbox /);
  });

  it("prévia: bloqueia traversal codificado e mantém extensões de assets modernas", () => {
    expect(previewFile("%2e%2e%2fsecret.js")).toBeNull();
    expect(previewFile("assets/module.wasm")).toBe("assets/module.wasm");
    expect(mimeOf("assets/module.wasm")).toBe("application/wasm");
  });

  it("Puter pela conta usa o mesmo caminho do puter.js (drivers/call) e lê a resposta", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ success: true, result: { message: { content: [{ type: "text", text: "OK" }] }, usage: { input_tokens: 3, output_tokens: 1 } } })));
    vi.stubGlobal("fetch", f);
    const r = await puterChat("tok", { model: "claude-sonnet-5", messages: [{ role: "user", content: "oi" }] });
    expect(r).toMatchObject({ ok: true, text: "OK", usage: { total_tokens: 4 } });
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe("https://api.puter.com/drivers/call");
    expect(JSON.parse(init.body)).toMatchObject({ interface: "puter-chat-completion", driver: "ai-chat", method: "complete", auth_token: "tok" });
    f.mockImplementationOnce(async () => new Response(JSON.stringify({ success: false, error: { code: "insufficient_funds", message: "sem saldo" } }), { status: 402 }));
    expect(await puterChat("tok", { messages: [] })).toMatchObject({ ok: false, errorCode: "no_credit" });
    vi.unstubAllGlobals();
  });
});
