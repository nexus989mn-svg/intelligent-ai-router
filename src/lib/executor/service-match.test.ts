import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matchService } from "./external-runner.server";

const SITE = existsSync("/tmp/site.txt") ? readFileSync("/tmp/site.txt", "utf8") : `ESCOLHA O SERVIÇO
CORTE + BARBA
Corte completo com barba desenhada e hidratada.
POMPADOUR
Topo volumoso com laterais em degradê e finalização.
DEGRADÊ NAVALHADO
Fade preciso com transição suave e acabamento na navalha.
PLATINADO / COLORAÇÃO
Descoloração e tonalização com produtos premium.
BARBA TERAPIA
Toalha quente, desenho e hidratação da barba.
CORTE CLÁSSICO
Corte social na tesoura e máquina com acabamento na navalha.`;

describe("jeito de falar do cliente → serviço real do site", () => {
  const cases: [string, string][] = [
    ["corte", "CORTE CLÁSSICO"],
    ["corte de cabelo", "CORTE CLÁSSICO"],
    ["quero cortar o cabelo", "CORTE CLÁSSICO"],
    ["haircut", "CORTE CLÁSSICO"],
    ["corte de pelo", "CORTE CLÁSSICO"],
    ["Corte Clássico", "CORTE CLÁSSICO"],
    ["corte e barba", "CORTE + BARBA"],
    ["barba", "BARBA TERAPIA"],
    ["fazer a barba", "BARBA TERAPIA"],
    ["pintar o cabelo", "PLATINADO / COLORAÇÃO"],
    ["degradê", "DEGRADÊ NAVALHADO"],
  ];
  for (const [ask, want] of cases) it(`"${ask}" → ${want}`, () => expect(matchService(ask, SITE).match).toBe(want));
  it("não inventa serviço inexistente", () => expect(matchService("manicure", SITE).match).toBeNull());
});

describe("pedidos em espanhol e inglês", () => {
  const cases: [string, string][] = [
    ["quiero un corte de pelo", "CORTE CLÁSSICO"],
    ["arreglar la barba", "BARBA TERAPIA"],
    ["tinte de pelo", "PLATINADO / COLORAÇÃO"],
    ["beard", "BARBA TERAPIA"],
  ];
  for (const [ask, want] of cases) it(`"${ask}" → ${want}`, () => expect(matchService(ask, SITE).match).toBe(want));
});
