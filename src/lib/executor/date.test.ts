import { describe, expect, it, vi } from "vitest";
vi.mock("./api.server", () => ({ applyCallback: vi.fn(), log: vi.fn(), saveScreenshotBytes: vi.fn() }));
import { calendarDateSelector, interpretDate, localToday } from "./date";
import { availabilityActions, bookingActions } from "./external-runner.server";

const NOW = new Date("2026-10-12T14:54:00Z"); // segunda-feira, 11:54 em São Paulo
const norm = (v: string) => interpretDate(v, { now: NOW }).normalizedDate;
const status = (v: string) => interpretDate(v, { now: NOW }).interpretationStatus;

describe("interpretDate", () => {
  it.each([
    ["12/10/2026", "2026-10-12"], ["10/12/2026", "2026-12-10"], ["2026-10-12", "2026-10-12"],
    ["12-10-2026", "2026-10-12"], ["12.10.2026", "2026-10-12"], ["12 de outubro de 2026", "2026-10-12"],
    ["12 outubro 2026", "2026-10-12"], ["29/02/2024", "2024-02-29"], ["Quero marcar para 12/10", "2026-10-12"],
    ["Pode ser no dia 12 de outubro?", "2026-10-12"], ["hoje", "2026-10-12"], ["depois de amanhã", "2026-10-14"],
    ["próxima segunda-feira", "2026-10-19"], ["na sexta, dia 16", "2026-10-16"], ["dia 12 do mês que vem", "2026-11-12"],
  ])("%s -> %s", (input, expected) => expect(norm(input)).toBe(expected));

  it("amanhã usa a data local", () => {
    const t = localToday(new Date(), "America/Sao_Paulo");
    const exp = new Date(Date.UTC(t.y, t.m - 1, t.d + 1)).toISOString().slice(0, 10);
    expect(interpretDate("amanhã").normalizedDate).toBe(exp);
    expect(interpretDate("Tem horário amanhã?").normalizedDate).toBe(exp);
  });
  it.each(["31/02/2026", "29/02/2026", "texto qualquer"])("%s é inválida", (v) => expect(status(v)).toBe("invalid"));
  it("dia da semana incompatível é ambíguo", () => expect(status("terça-feira, dia 12/10/2026")).toBe("ambiguous"));
  it("saída completa", () => expect(interpretDate("12/10/2026", { now: NOW })).toMatchObject({
    originalDateText: "12/10/2026", normalizedDate: "2026-10-12", displayDate: "12/10/2026", timezone: "America/Sao_Paulo", interpretationStatus: "valid",
  }));
});

describe("seletor do calendário", () => {
  it("12/10/2026 chega como 2026-10-12", () => {
    const date = interpretDate("12/10/2026", { now: NOW }).normalizedDate!;
    const task = { url: "https://x.test", service: "Corte", requested_date: date, plan: [] };
    for (const actions of [availabilityActions(task), bookingActions(task)]) {
      const sel = actions.filter((a: any) => a.action === "click").map((a: any) => a.selector);
      expect(sel).toContain('[data-date="2026-10-12"]');
      expect(sel).not.toContain('[data-date="2026-12-10"]');
    }
  });
  it("recusa data não canônica", () => expect(() => calendarDateSelector("12/10/2026")).toThrow(/date_invalid/));
});
