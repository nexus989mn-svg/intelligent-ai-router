import { describe, it, expect } from "vitest";
import { bakeMultiView, type View, type ViewSide } from "./multiview-bake";

// cubo de -1 a 1 (12 triângulos, normais para fora)
function cube() {
  const v = [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]];
  const f = [[0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6], [1, 5, 6], [1, 6, 2], [4, 0, 3], [4, 3, 7], [3, 2, 6], [3, 6, 7], [4, 5, 1], [4, 1, 0]];
  return { positions: Float32Array.from(v.flat()), indices: Uint32Array.from(f.flat()) };
}
// vista: metade de cima de uma cor, metade de baixo de outra (para conferir que não sai de cabeça para baixo)
function view(side: ViewSide, top: number[], bottom: number[]): View {
  const w = 64, h = 64, rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = y < h / 2 ? top : bottom; rgba.set([...c, 255], (y * w + x) * 4); }
  return { side, rgba, w, h, box: { x0: 0, y0: 0, w: 1, h: 1 } };
}
const at = (o: ReturnType<typeof bakeMultiView>, u: number, v: number) => { const x = Math.floor(u * o.aw), y = Math.floor((1 - v) * o.ah); const i = (y * o.aw + x) * 4; return [o.atlas[i], o.atlas[i + 1], o.atlas[i + 2]]; };
// cor no centro do triângulo t (pela UV dele)
const centerColor = (o: ReturnType<typeof bakeMultiView>, t: number) => at(o, (o.uvs[t * 6]! + o.uvs[t * 6 + 2]! + o.uvs[t * 6 + 4]!) / 3, (o.uvs[t * 6 + 1]! + o.uvs[t * 6 + 3]! + o.uvs[t * 6 + 5]!) / 3);

describe("V59.9: textura de várias vistas sem GPU", () => {
  const { positions, indices } = cube();
  const R = [220, 30, 30], G = [30, 200, 60], B = [30, 60, 220], Y = [230, 200, 20], K = [40, 40, 40];
  const views = [view(0, R, K), view(1, G, K), view(2, B, K), view(3, Y, K)];
  const out = bakeMultiView({ positions, indices, views, cell: 128 });

  it("cada lado recebe a cor da vista que olha para ele (nada esticado da frente)", () => {
    const near = (c: number[], ref: number[]) => c.every((v, i) => Math.abs(v - ref[i]!) < 60);
    // o 2º triângulo de cada face fica na metade de cima: frente 1, costas 3, direita 5, esquerda 7
    expect(near(centerColor(out, 1), R)).toBe(true);
    expect(near(centerColor(out, 3), B)).toBe(true);
    expect(near(centerColor(out, 5), G)).toBe(true);
    expect(near(centerColor(out, 7), Y)).toBe(true);
  });
  it("não sai de cabeça para baixo: parte de cima da frente é vermelha, de baixo escura", () => {
    // triângulo 1 da frente = (0,2,3): canto de cima à esquerda
    const u = out.uvs, t = 1;
    const topV = Math.max(u[t * 6 + 1]!, u[t * 6 + 3]!, u[t * 6 + 5]!), uMid = (u[t * 6]! + u[t * 6 + 2]! + u[t * 6 + 4]!) / 3;
    const upper = at(out, uMid, topV - 0.02), lower = at(out, (out.uvs[0]! + out.uvs[2]!) / 2, Math.min(out.uvs[1]!, out.uvs[3]!) + 0.02);
    expect(upper[0]!).toBeGreaterThan(150);
    expect(lower[0]!).toBeLessThan(100);
  });
  it("cobre quase tudo e topo/baixo (que nenhuma vista viu de frente) ganham a cor vizinha, não cinza", () => {
    expect(out.coverage).toBeGreaterThan(0.6);
    const top = centerColor(out, 8);
    expect(top.join(",")).not.toBe("128,128,128");
  });
});
