import { describe, expect, it } from "vitest";
import { blockedFromLogs, classifyHfError, isBlocked, retryAfterMs } from "./mesh3d/free-limits";
import { guessSide, objectBoxInImage, projectUV } from "./mesh3d/photo-paint";
import { diagnose, statusOf, usageByKey } from "./ai/resources";

const NOW = Date.parse("2026-12-17T20:00:00Z");

describe("3D: limites do ZeroGPU grátis", () => {
  it("classifica os erros reais dos logs", () => {
    expect(
      classifyHfError("The requested GPU duration (360s) is larger than the maximum allowed."),
    ).toBe("too_long");
    expect(
      classifyHfError(
        "You have exceeded your free ZeroGPU quota (270s requested vs. 264s left). Try again in 23:54:06.",
      ),
    ).toBe("quota");
    expect(classifyHfError("You have exceeded your ZeroGPU runs limit.")).toBe("runs_limit");
    expect(retryAfterMs("Try again in 01:02:03")).toBe(3723_000);
  });
  it("bloqueia o motor inteiro quando até a conta com chave passa do máximo", () => {
    const b = blockedFromLogs(
      [
        {
          ts: "2026-12-17T19:00:00Z",
          provider_slug: "huggingface:huggingface",
          model: "trellis-2",
          error: "duration (360s) is larger than the maximum allowed",
        },
        {
          ts: "2026-12-17T19:00:00Z",
          provider_slug: "huggingface:anonimo",
          model: "hunyuan3d-2.1",
          error: "(270s) is larger than the maximum allowed",
        },
        {
          ts: "2026-12-17T19:00:00Z",
          provider_slug: "huggingface:huggingface",
          model: "hunyuan3d-2.1",
          error: "exceeded your free ZeroGPU quota. Try again in 00:30:00.",
        },
      ],
      NOW,
    );
    expect(isBlocked(b, "trellis-2", "anonimo")).toBe(true);
    expect(isBlocked(b, "hunyuan3d-2.1", "anonimo")).toBe(true);
    expect(isBlocked(b, "hunyuan3d-2.1", "huggingface")).toBe(false); // cota já voltou
    expect(isBlocked(b, "hunyuan3d-2.0", "huggingface")).toBe(false);
  });
  it("cota ainda não renovada continua bloqueada", () => {
    const b = blockedFromLogs(
      [
        {
          ts: "2026-12-17T19:30:00Z",
          provider_slug: "huggingface:huggingface",
          model: "hunyuan3d-2.1",
          error: "exceeded your free ZeroGPU quota. Try again in 05:00:00.",
        },
      ],
      NOW,
    );
    expect(isBlocked(b, "hunyuan3d-2.1", "huggingface")).toBe(true);
  });
});

describe("3D: textura pela foto", () => {
  it("acha o objeto na foto com fundo branco", () => {
    const w = 10,
      h = 10,
      px = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 2; y <= 6; y++)
      for (let x = 3; x <= 5; x++) {
        const i = (y * w + x) * 4;
        px[i] = 200;
        px[i + 1] = 20;
        px[i + 2] = 20;
      }
    const b = objectBoxInImage(px, w, h);
    expect(b).toEqual({ x0: 0.3, y0: 0.2, w: 0.3, h: 0.5 });
  });
  it("projeta a frente: topo do modelo no topo da foto, esquerda na esquerda", () => {
    const box = {
      min: [0, 0, 0] as [number, number, number],
      max: [2, 4, 1] as [number, number, number],
    };
    const img = { x0: 0.25, y0: 0.1, w: 0.5, h: 0.8 };
    const uv = projectUV(new Float32Array([0, 4, 0, 2, 0, 0]), box, 0, img);
    expect(uv[0]).toBeCloseTo(0.25); // esquerda
    expect(uv[1]).toBeCloseTo(0.9); // topo (flipY)
    expect(uv[2]).toBeCloseTo(0.75); // direita
    expect(uv[3]).toBeCloseTo(0.1); // base
  });
  it("escolhe o lado pelo formato", () => {
    const box = {
      min: [0, 0, 0] as [number, number, number],
      max: [1, 2, 3] as [number, number, number],
    };
    expect(guessSide(box, 1.5)).toBe(1); // largo como a lateral (3/2)
    expect(guessSide(box, 0.5)).toBe(0); // estreito como a frente (1/2)
  });
});

describe("painel de recursos", () => {
  it("traduz os erros que estão travando hoje", () => {
    expect(
      diagnose("This request needs $0.0020 available. Complete a Quest", "pollinations")?.reason,
    ).toMatch(/cobrar saldo/);
    expect(diagnose('{"code":404,"message":"models/x is not found"}', "gemini")?.reason).toMatch(
      /saiu do ar/,
    );
    expect(
      diagnose('{"errors":[{"code":10000,"message":"Authentication error"}]}', "cloudflare")
        ?.action,
    ).toMatch(/Workers AI/);
    expect(
      diagnose(
        "The requested GPU duration (270s) is larger than the maximum allowed",
        "huggingface",
      )?.action,
    ).toMatch(/Textura pela foto/);
    expect(diagnose("You exceeded your current quota (429)", "gemini")?.reason).toMatch(
      /Limite grátis/,
    );
  });
  it("status pelo último uso", () => {
    const u = usageByKey(
      [
        {
          provider_slug: "gemini",
          model: "tts",
          success: false,
          ts: "2026-12-12T00:00:00Z",
          error: "x",
        },
        {
          provider_slug: "gemini",
          model: "tts",
          success: true,
          ts: "2026-12-13T00:00:00Z",
          error: null,
        },
      ],
      (r) => `${r.provider_slug}|${r.model}`,
    ).get("gemini|tts");
    expect(u).toMatchObject({ ok: 1, fail: 1, lastOk: true });
    expect(statusOf(u, {})).toBe("ok");
    expect(statusOf(undefined, {})).toBe("sem_uso");
    expect(statusOf(u, { paid: true })).toBe("bloqueado");
    expect(statusOf({ ...u!, lastOk: false }, {})).toBe("travado");
  });
});
