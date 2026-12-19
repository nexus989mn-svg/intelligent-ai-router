import { describe, expect, it } from "vitest";
import { isQuestion } from "./build-chat.server";
import { isWeakModel, STRONG_FALLBACK } from "./build-quality";

describe("V35 criar projeto", () => {
  it("pergunta durante a construção vai para o chat; pedido vira ajuste anotado", () => {
    expect(isQuestion("Como tá indo?")).toBe(true);
    expect(isQuestion("o que falta")).toBe(true);
    expect(isQuestion("Falta menu com dashboard e o ícone do Instagram")).toBe(false);
    expect(isQuestion("Tudo bem continua")).toBe(false);
  });
  it("separa modelo forte de fraco", () => {
    expect(isWeakModel("gemini-2.5-flash")).toBe(true);
    expect(isWeakModel("openai/gpt-4o-mini")).toBe(true);
    expect(isWeakModel("claude-sonnet-5")).toBe(false);
    expect(isWeakModel("openai/gpt-5.3-codex")).toBe(false);
    expect(isWeakModel("nvidia/nemotron-3-ultra-550b-a55b:free")).toBe(false);
    expect(STRONG_FALLBACK.every((t) => !isWeakModel(t.model_id))).toBe(true);
  });
});
