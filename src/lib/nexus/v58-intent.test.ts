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

describe("V59.1: conversa sobre o site", () => {
  it("pedidos de mudança e respostas", () => {
    expect(intentByRules("Troca as cores")).toBe("pedido");
    expect(intentByRules("Te pedi pra trocar as cores da caneta do site para de inventar coisa sem eu pedir")).toBe("pedido");
    expect(intentByRules("Eu também pedi pra não alterar nada além do que pedi e você alterou as cores")).not.toBe("conversa");
    expect(isYes("arruma")).toBe(true);
  });
});

describe("V59.4: copiar pelo link direto", () => {
  it("pega o link quando a pessoa pede cópia", async () => {
    const { remixRefFor } = await import("./build.server");
    expect(remixRefFor([], "copia esse sistema https://painel.exemplo.com/admin pra minha oficina")).toEqual({ id: null, name: "painel.exemplo.com", url: "https://painel.exemplo.com/admin", zip: false });
    expect(remixRefFor([], "faz um sistema inspirado em https://painel.exemplo.com")).toBeNull();
  });
});

describe("V59.8: pedido de app Android", () => {
  it("pede app de verdade, não pergunta nem pedido comum", async () => {
    const { wantsAndroid, packageId } = await import("./app-android.server");
    for (const t of ["gera o APK", "transforma em app", "quero na play store", "faz o app android desse site"]) expect(wantsAndroid(t)).toBe(true);
    for (const t of ["dá pra virar app?", "troca o botão do WhatsApp", "o app do sistema tem que mostrar o estoque"]) expect(wantsAndroid(t)).toBe(false);
    expect(packageId("Traço & Papel", "a1b2c3d4-0000")).toBe("com.nexus.tracopapela1b2c3");
  });
});
