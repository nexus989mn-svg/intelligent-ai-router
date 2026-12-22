import { describe, expect, it } from "vitest";
import { detectProjectIntent, detectType } from "./build-chat.server";

describe("V41: modo livre como terceiro caminho (site e sistema continuam iguais)", () => {
  it("jogo, ferramenta e editor vão para o modo livre", () => {
    expect(detectType("quero um jogo da memória com placar")).toBe("livre");
    expect(detectType("uma calculadora de frete para minha loja")).toBe("livre");
    expect(detectType("editor de cardápio para imprimir")).toBe("livre");
    expect(detectType("pomodoro com sons")).toBe("livre");
  });
  it("site e sistema não mudam", () => {
    expect(detectType("sistema de agendamento com login")).toBe("sistema");
    expect(detectType("landing cinematográfica da confeitaria")).toBe("landing");
    expect(detectType("site da barbearia com galeria")).toBe("landing");
    expect(detectType("site com quiz para captar clientes")).toBe("landing");
  });
  it("pedido de criar jogo ou ferramenta no chat abre o modo projeto", () => {
    expect(detectProjectIntent("cria um jogo da cobrinha")).toBe(true);
    expect(detectProjectIntent("faz uma calculadora de juros")).toBe(true);
    expect(detectProjectIntent("como funciona um jogo da cobrinha?")).toBe(false);
  });
});
