import { describe, expect, it } from "vitest";
import { hfQuotaMessage, hfQuotaWaitSeconds, formatWait } from "./hf-quota";
import {
  buildArgs,
  concatWav,
  parseWav,
  seedFor,
  splitForClone,
  trimWav,
} from "./media/voice-clone-hf.server";

function wav(seconds: number, rate = 24000) {
  const n = Math.floor(seconds * rate) * 2;
  const b = new Uint8Array(44 + n);
  const dv = new DataView(b.buffer);
  const w = (o: number, t: string) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  w(0, "RIFF");
  dv.setUint32(4, 36 + n, true);
  w(8, "WAVE");
  w(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  w(36, "data");
  dv.setUint32(40, n, true);
  return b;
}

describe("cota ZeroGPU", () => {
  const msg =
    "Chatterbox Multilingual: You have exceeded your ZeroGPU quota (90s requested vs. 46s left). Try again in 7:32:21.";
  it("lê o tempo de espera", () => {
    expect(hfQuotaWaitSeconds(msg)).toBe(7 * 3600 + 32 * 60 + 21);
    expect(formatWait(7 * 3600 + 32 * 60 + 21)).toBe("7h32");
  });
  it("gera aviso em português", () => {
    expect(hfQuotaMessage(msg)).toMatch(/Cota de GPU do Hugging Face.*cerca de 7h32/);
    expect(hfQuotaMessage("You have exceeded your ZeroGPU runs limit.")).toMatch(/renovar/);
    expect(hfQuotaMessage("endpoint de clonagem não encontrado")).toBeNull();
  });
});

describe("clonagem: texto, semente e amostra", () => {
  it("divide texto longo por frases em até 280 caracteres", () => {
    const frase = "Eu sou o Goku e vou treinar muito hoje para ficar mais forte. ";
    const parts = splitForClone(frase.repeat(12));
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 280)).toBe(true);
    expect(parts.join(" ").replace(/\s+/g, " ")).toBe(frase.repeat(12).trim().replace(/\s+/g, " "));
  });
  it("texto curto vai inteiro", () => {
    expect(splitForClone("Olá eu sou goku")).toEqual(["Olá eu sou goku"]);
  });
  it("semente fixa por voz", () => {
    expect(seedFor("a/voz.wav")).toBe(seedFor("a/voz.wav"));
    expect(seedFor("a/voz.wav")).not.toBe(seedFor("b/voz.wav"));
  });
  it("corta a amostra em 12 s e junta partes", () => {
    const t = trimWav(wav(30), 12);
    expect(parseWav(t)!.dataLen).toBe(12 * 24000 * 2);
    const j = concatWav([wav(1), wav(2)], 0.2);
    expect(parseWav(j)!.dataLen).toBe((1 + 2 + 0.2) * 24000 * 2);
  });
  it("manda emoção, cfg e semente pelos nomes do Chatterbox", () => {
    const args = buildArgs(
      [
        { parameter_name: "text_input", component: "Textbox" },
        { parameter_name: "language_id", component: "Dropdown" },
        { parameter_name: "audio_prompt_path_input", component: "Audio" },
        {
          parameter_name: "exaggeration_input",
          component: "Slider",
          parameter_has_default: true,
          parameter_default: 0.5,
        },
        {
          parameter_name: "temperature_input",
          component: "Slider",
          parameter_has_default: true,
          parameter_default: 0.8,
        },
        {
          parameter_name: "seed_num_input",
          component: "Number",
          parameter_has_default: true,
          parameter_default: 0,
        },
        {
          parameter_name: "cfgw_input",
          component: "Slider",
          parameter_has_default: true,
          parameter_default: 0.5,
        },
      ],
      { text: "Olá", audio: "A", language: "pt", exaggeration: 0.6, cfg: 0.3, seed: 42 },
    );
    expect(args).toEqual(["Olá", "pt", "A", 0.6, 0.8, 42, 0.3]);
  });
});
