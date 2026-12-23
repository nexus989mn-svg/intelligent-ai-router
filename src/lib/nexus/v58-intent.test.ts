import { describe, it, expect } from "vitest";
import { isChangeRequest, isYes } from "@/lib/nexus/build-chat.server";
describe("intenção", () => {
  it("elogio não é correção", () => {
    for (const t of ["Tá ótimo só faltou as imagens mas tá de parabéns pela criação", "Gostei muito", "Ficou lindo", "Que site top"]) expect(isChangeRequest(t)).toBe(false);
  });
  it("pedido é correção", () => {
    for (const t of ["coloca as imagens", "Corrige as imagens", "arruma o menu", "pode trocar a cor", "Ficou bom, mas troca o título", "quero que você mude o fundo", "tira o botão", "Nexus, aumenta a fonte", "faz o fundo azul"]) expect(isChangeRequest(t), t).toBe(true);
  });
  it("sim", () => { expect(isYes("sim")).toBe(true); expect(isYes("pode")).toBe(true); expect(isYes("não")).toBe(false); });
});
import { intentByRules } from "@/lib/nexus/build-chat.server";
describe("atendente (regras de reserva)", () => {
  it("lê o que o dono quer", () => {
    expect(intentByRules("dá pra trocar a cor?")).toBe("pergunta");
    expect(intentByRules("por que ficou sem foto?")).toBe("pergunta");
    expect(intentByRules("Tá ótimo só faltou as imagens mas tá de parabéns pela criação")).toBe("comentario");
    expect(intentByRules("coloca as imagens")).toBe("pedido");
    expect(intentByRules("Gostei muito, parabéns")).toBe("conversa");
  });
});
