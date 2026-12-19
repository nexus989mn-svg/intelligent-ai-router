import { describe, expect, it } from "vitest";
import { createFrameLoop } from "./decorative-animation";

function harness() {
  let time = 0;
  let id = 0;
  const pending = new Map<number, (now: number) => void>();
  const draws: number[] = [];
  const loop = createFrameLoop({
    draw: (delta) => draws.push(delta),
    now: () => time,
    request: (fn) => { pending.set(++id, fn); return id; },
    cancel: (key) => { pending.delete(key); },
  });
  return { loop, pending, draws, advance(ms: number) {
    time += ms;
    const callbacks = [...pending.values()];
    pending.clear();
    callbacks.forEach((fn) => fn(time));
  } };
}
describe("animações decorativas", () => {
  it("pausar para digitar cancela quadros e retomar mantém apenas um ciclo", () => {
    const h = harness();
    h.loop.setActive(true);
    h.advance(50);
    expect(h.draws).toHaveLength(1);
    h.loop.setActive(false);
    expect(h.pending.size).toBe(0);
    h.advance(1000);
    expect(h.draws).toHaveLength(1);
    h.loop.setActive(true);
    h.loop.setActive(true);
    expect(h.pending.size).toBe(1);
    h.advance(50);
    expect(h.draws).toHaveLength(2);
  });
  it("limita o desenho a 24fps e elimina saltos ao retomar", () => {
    const h = harness();
    h.loop.setActive(true);
    h.advance(16);
    h.advance(16);
    expect(h.draws).toHaveLength(0);
    h.advance(16);
    expect(h.draws).toHaveLength(1);
    h.advance(1000);
    expect(h.draws[1]).toBe(0.05);
  });
  it("sair da tela descarta os quadros e impede ciclos após desmontar", () => {
    const h = harness();
    h.loop.setActive(true);
    h.loop.dispose();
    h.loop.setActive(true);
    expect(h.pending.size).toBe(0);
    h.advance(1000);
    expect(h.draws).toHaveLength(0);
  });
});