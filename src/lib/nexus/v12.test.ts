import { afterEach, describe, expect, it, vi } from "vitest";
import { callMedia } from "./media/providers";
import { MEDIA_MODELS } from "./media/catalog";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const PNG = btoa("PNGDATA");

describe("Cloudflare imagem", () => {
  it("FLUX.1 schnell vai em JSON só com prompt e passos", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "tok");
    let sent: any;
    vi.stubGlobal("fetch", async (_u: string, init: any) => {
      sent = init;
      return new Response(JSON.stringify({ success: true, result: { image: PNG } }), {
        headers: { "Content-Type": "application/json" },
      });
    });
    const m = MEDIA_MODELS.find((x) => x.model === "@cf/black-forest-labs/flux-1-schnell")!;
    const r: any = await callMedia({
        slug: "cloudflare",
        base_url: "",
        default_model: null,
        secret_name: "CLOUDFLARE_API_TOKEN",
      } as any, m,
      { kind: "image", prompt: "cadeira" } as any,
    );
    expect(r.ok).toBe(true);
    expect(JSON.parse(sent.body)).toEqual({ prompt: "cadeira", steps: 4 });
  });
  it("FLUX.2 vai em multipart", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "tok");
    let sent: any;
    vi.stubGlobal("fetch", async (_u: string, init: any) => {
      sent = init;
      return new Response(JSON.stringify({ success: true, result: { image: PNG } }), {
        headers: { "Content-Type": "application/json" },
      });
    });
    const m = MEDIA_MODELS.find((x) => x.model === "@cf/black-forest-labs/flux-2-klein-4b")!;
    const r: any = await callMedia({
        slug: "cloudflare",
        base_url: "",
        default_model: null,
        secret_name: "CLOUDFLARE_API_TOKEN",
      } as any, m,
      { kind: "image", prompt: "cadeira" } as any,
    );
    expect(r.ok).toBe(true);
    expect(sent.body).toBeInstanceOf(FormData);
    expect((sent.body as FormData).get("prompt")).toBe("cadeira");
    expect(sent.headers["Content-Type"]).toBeUndefined();
  });
  it("modelos que a Cloudflare aposentou saíram do catálogo", () => {
    const ids = MEDIA_MODELS.map((m) => m.model);
    expect(ids).not.toContain("@cf/stabilityai/stable-diffusion-xl-base-1.0");
    expect(ids).not.toContain("@cf/lightricks/ltx-video");
    expect(ids).not.toContain("@cf/myshell-ai/melotts");
  });
});
