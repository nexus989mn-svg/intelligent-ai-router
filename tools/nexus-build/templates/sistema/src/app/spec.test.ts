import { describe, expect, it } from "vitest";
import { normalize, show, validate } from "./spec";
import type { Entity } from "./types";

const e: Entity = {
  key: "pedidos", label: "Pedidos", singular: "Pedido", access: "own",
  fields: [
    { key: "cliente", label: "Cliente", type: "text", required: true },
    { key: "valor", label: "Valor", type: "money", required: true },
    { key: "status", label: "Status", type: "select", options: ["Aberto", "Pago"] },
    { key: "email", label: "E-mail", type: "email" },
    { key: "pago", label: "Pago", type: "boolean" },
  ],
};

describe("validação do formulário", () => {
  it("cobra obrigatório e confere tipo", () => {
    expect(validate(e, {})).toEqual({ cliente: "Obrigatório", valor: "Obrigatório" });
    expect(validate(e, { cliente: "Ana", valor: "abc", status: "Outro", email: "x" })).toEqual({ valor: "Número inválido", status: "Escolha uma opção", email: "E-mail inválido" });
    expect(validate(e, { cliente: "Ana", valor: "10.5", status: "Pago", email: "a@b.com" })).toEqual({});
  });
  it("converte para o banco e mostra em português", () => {
    expect(normalize(e, { cliente: " Ana ", valor: "10.5", status: "", pago: undefined })).toEqual({ cliente: "Ana", valor: 10.5, status: null, email: null, pago: false });
    expect(show(e.fields[1]!, 1234.5)).toMatch(/R\$\s?1\.234,50/);
    expect(show({ key: "t", label: "T", type: "phone" }, "5511936200449")).toBe("(11) 93620-0449");
  });
});
