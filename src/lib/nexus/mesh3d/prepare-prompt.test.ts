import { describe, it, expect } from "vitest";
import { cleanPrompt } from "./prepare.server";

const base = { label: "demon swordsman", description: "spiky black hair, horns, black armor with red glowing lines", needs_cleanup: true, reason: "aura" };
describe("cópia fiel — pedido de preparo (V61.2)", () => {
  it("personagem vira corpo inteiro em pose T, mesmo estilo, com o que não pode faltar", () => {
    const p = cleanPrompt({ ...base, kind: "character", style: "anime cel-shaded", must_have: ["two curved horns", "red glowing lines"] });
    expect(p).toMatch(/T-pose/);
    expect(p).toMatch(/head to feet/);
    expect(p).toMatch(/anime cel-shaded/);
    expect(p).toMatch(/two curved horns, red glowing lines/);
    expect(p).not.toMatch(/product photo/i);
  });
  it("monstro não vira pose T nem produto", () => {
    const p = cleanPrompt({ ...base, label: "dragon", kind: "creature", style: "realistic", must_have: [] });
    expect(p).toMatch(/neutral pose/);
    expect(p).not.toMatch(/T-pose|product photo/);
  });
  it("objeto continua como foto de produto", () => {
    const p = cleanPrompt({ ...base, label: "sneaker", kind: "object", style: "", must_have: ["white sole"] });
    expect(p).toMatch(/product photo/);
    expect(p).toMatch(/white sole/);
  });
});

describe("pedido neutro quando o filtro recusa (V61.3)", () => {
  it("personagem continua em pose T, sem nomes nem descrição", () => {
    const p = cleanPrompt({ ...base, kind: "character", style: "anime", must_have: ["horns"] }, { neutral: true });
    expect(p).toMatch(/T-pose/);
    expect(p).not.toMatch(/demon|horns|armor/i);
  });
  it("objeto: só isolar, mesma pose", () => {
    const p = cleanPrompt({ ...base, kind: "object", style: "", must_have: [] }, { neutral: true });
    expect(p).toMatch(/same pose/);
    expect(p).not.toMatch(/demon/i);
  });
});
