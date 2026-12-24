import { describe, it, expect } from "vitest";
import { unwrapCharts } from "./unwrap";
import { bakeMultiView } from "./multiview-bake";

// duas camadas sobrepostas de frente (como cabelo na frente do rosto): no desdobramento antigo dividiam a textura
const quad = (z: number, x0: number) => [x0, 0, z, x0 + 1, 0, z, x0 + 1, 1, z, x0, 0, z, x0 + 1, 1, z, x0, 1, z];
const positions = new Float32Array([...quad(0, 0), ...quad(0.2, 0)]);

describe("unwrapCharts (V61)", () => {
  it("separa camadas sobrepostas em pedaços que não se cruzam na textura", () => {
    const u = unwrapCharts(positions, null, { size: 256, padding: 4 });
    expect(u.charts).toBe(2);
    const box = (t0: number) => { const xs: number[] = [], ys: number[] = []; for (let t = t0; t < t0 + 2; t++) for (let k = 0; k < 3; k++) { xs.push(u.uvs[t * 6 + k * 2]!); ys.push(u.uvs[t * 6 + k * 2 + 1]!); } return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    const a = box(0), b = box(2);
    const overlap = a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;
    expect(overlap).toBe(false);
    for (const v of u.uvs) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it("a camada da frente pega a cor da foto e a de trás não fica cinza", () => {
    const u = unwrapCharts(positions, null, { size: 128, padding: 2 });
    const W = 16, rgba = new Uint8ClampedArray(W * W * 4);
    for (let i = 0; i < W * W; i++) rgba.set([200, 40, 40, 255], i * 4);
    const o = bakeMultiView({ positions: u.positions, indices: u.indices, uvs: u.uvs, size: 128, views: [{ side: 0, rgba, w: W, h: W, box: { x0: 0, y0: 0, w: 1, h: 1 } }] });
    expect(o.coverage).toBe(1);
    let gray = 0; for (let i = 0; i < o.aw * o.ah; i++) if (o.atlas[i * 4] === 128 && o.atlas[i * 4 + 1] === 128) gray++;
    expect(gray / (o.aw * o.ah)).toBeLessThan(0.99);
  });
});
