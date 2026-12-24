// V59.9 — Textura de várias vistas SEM GPU (mesmo princípio dos texturizadores profissionais):
// cada ponto da superfície recebe a cor da foto que olha para ele de frente (frente = foto real; costas,
// laterais e topo = vistas geradas do mesmo objeto). Emendas misturadas pelo ângulo, partes escondidas
// descartadas pelo teste de profundidade e cantos que nenhuma vista viu preenchidos pela cor vizinha.
// Funções puras (sem three.js, sem DOM): rodam no navegador e no Node (testes / máquina do GitHub).

export type ViewSide = 0 | 1 | 2 | 3 | 4; // 0 frente (+Z), 1 direita (+X), 2 costas (−Z), 3 esquerda (−X), 4 topo (+Y)
export type View = { side: ViewSide; rgba: Uint8ClampedArray; w: number; h: number; box: { x0: number; y0: number; w: number; h: number }; weight?: number };
export type BakeInput = { positions: Float32Array; indices?: Uint32Array | null; views: View[]; cell?: number;
  /** V60.1 — UV própria por vértice (0..1, ex.: desdobrada pelo xatlas): cada peça ganha seu espaço e nada pinta por cima de nada (personagens) */
  uvs?: Float32Array | null; size?: number };
export type BakeOutput = { positions: Float32Array; normals: Float32Array; uvs: Float32Array; atlas: Uint8ClampedArray; aw: number; ah: number; coverage: number; perView: number[] };

// direção para onde cada vista OLHA o objeto (a câmera fica do lado +dir)
const DIR: Record<ViewSide, [number, number, number]> = { 0: [0, 0, 1], 1: [1, 0, 0], 2: [0, 0, -1], 3: [-1, 0, 0], 4: [0, 1, 0] };

/** coordenada (0..1) do ponto p na foto do lado `side`, igual ao enquadramento da foto (objeto ocupando a caixa) */
export function viewCoord(side: ViewSide, p: [number, number, number], min: number[], max: number[]): [number, number] {
  const span = (i: number) => Math.max(1e-6, max[i]! - min[i]!);
  const n = (i: number, v: number) => (v - min[i]!) / span(i);
  // horizontal da esquerda para a direita de quem olha; vertical de cima para baixo
  if (side === 0) return [n(0, p[0]), 1 - n(1, p[1])];
  if (side === 2) return [1 - n(0, p[0]), 1 - n(1, p[1])];
  if (side === 1) return [1 - n(2, p[2]), 1 - n(1, p[1])];
  if (side === 3) return [n(2, p[2]), 1 - n(1, p[1])];
  return [n(0, p[0]), n(2, p[2])]; // topo: frente embaixo
}

/** profundidade em relação à câmera da vista (maior = mais perto da câmera) */
const depthOf = (side: ViewSide, p: [number, number, number]) => { const d = DIR[side]; return p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; };

function triNormal(a: number[], b: number[], c: number[]): [number, number, number] {
  const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = c[0]! - a[0]!, vy = c[1]! - a[1]!, vz = c[2]! - a[2]!;
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** varre um triângulo em pixels (x,y) chamando fn com as coordenadas baricêntricas */
function raster(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, W: number, H: number, fn: (x: number, y: number, l0: number, l1: number, l2: number) => void) {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) return;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const px = x + 0.5, py = y + 0.5;
    const l0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
    const l1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
    const l2 = 1 - l0 - l1;
    if (l0 >= -1e-4 && l1 >= -1e-4 && l2 >= -1e-4) fn(x, y, l0, l1, l2);
  }
}

/** a cor da foto parece fundo (branco/cinza liso perto da borda do objeto)? */
const isBg = (r: number, g: number, b: number) => r > 238 && g > 238 && b > 238;

export function bakeMultiView({ positions, indices, views, cell = 512, uvs = null, size = 2048 }: BakeInput): BakeOutput {
  const vcount = positions.length / 3;
  const idx = indices ?? Uint32Array.from({ length: vcount }, (_, i) => i);
  const T = idx.length / 3;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vcount; i++) for (let k = 0; k < 3; k++) { const v = positions[i * 3 + k]!; if (v < min[k]!) min[k] = v; if (v > max[k]!) max[k] = v; }
  const P = (i: number): [number, number, number] => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];

  // 1) profundidade de cada vista (quem fica na frente de quem), para não pintar parte escondida
  const DS = 384;
  const depth = views.map((v) => {
    const buf = new Float32Array(DS * DS).fill(-Infinity);
    for (let t = 0; t < T; t++) {
      const a = P(idx[t * 3]!), b = P(idx[t * 3 + 1]!), c = P(idx[t * 3 + 2]!);
      const [au, av] = viewCoord(v.side, a, min, max), [bu, bv] = viewCoord(v.side, b, min, max), [cu, cv] = viewCoord(v.side, c, min, max);
      const da = depthOf(v.side, a), db = depthOf(v.side, b), dc = depthOf(v.side, c);
      raster(au * DS, av * DS, bu * DS, bv * DS, cu * DS, cv * DS, DS, DS, (x, y, l0, l1, l2) => {
        const d = l0 * da + l1 * db + l2 * dc;
        if (d > buf[y * DS + x]!) buf[y * DS + x] = d;
      });
    }
    return buf;
  });
  const extent = Math.max(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!) || 1;
  const eps = extent * 0.02;

  const sample = (v: View, u: number, w: number): [number, number, number] | null => {
    const x = (v.box.x0 + u * v.box.w) * v.w, y = (v.box.y0 + w * v.box.h) * v.h;
    const x0 = Math.floor(x - 0.5), y0 = Math.floor(y - 0.5), fx = x - 0.5 - x0, fy = y - 0.5 - y0;
    const px = (xx: number, yy: number) => { const cx = Math.min(v.w - 1, Math.max(0, xx)), cy = Math.min(v.h - 1, Math.max(0, yy)); const o = (cy * v.w + cx) * 4; return [v.rgba[o]!, v.rgba[o + 1]!, v.rgba[o + 2]!, v.rgba[o + 3]!]; };
    const a = px(x0, y0), b = px(x0 + 1, y0), c = px(x0, y0 + 1), d = px(x0 + 1, y0 + 1);
    const out = [0, 1, 2, 3].map((k) => (a[k]! * (1 - fx) + b[k]! * fx) * (1 - fy) + (c[k]! * (1 - fx) + d[k]! * fx) * fy);
    if (out[3]! < 128 || isBg(out[0]!, out[1]!, out[2]!)) return null;
    return [out[0]!, out[1]!, out[2]!];
  };

  // 2) atlas: 6 mapas (+X −X +Y −Y +Z −Z), cada triângulo no mapa da direção para onde ele aponta
  const aw = uvs ? size : cell * 3, ah = uvs ? size : cell * 2;
  const atlas = new Uint8ClampedArray(aw * ah * 4);
  const filled = new Uint8Array(aw * ah);
  const acc = new Float32Array(aw * ah * 3);
  const outP = new Float32Array(T * 9), outN = new Float32Array(T * 9), outUV = new Float32Array(T * 6);
  const pad = 4;
  const chartOf = (n: [number, number, number]) => { const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]); return ax >= ay && ax >= az ? (n[0] >= 0 ? 0 : 1) : ay >= az ? (n[1] >= 0 ? 2 : 3) : n[2] >= 0 ? 4 : 5; };
  // eixos do plano de cada mapa (os mesmos da vista correspondente, para o desenho não sair espelhado)
  const planeUV = (chart: number, p: [number, number, number]): [number, number] => {
    const side: ViewSide = chart === 0 ? 1 : chart === 1 ? 3 : chart === 2 ? 4 : chart === 3 ? 4 : chart === 4 ? 0 : 2;
    const [u, w] = viewCoord(side, p, min, max);
    return chart === 3 ? [u, 1 - w] : [u, w];
  };
  const perView = views.map(() => 0);
  let covered = 0, total = 0;
  for (let t = 0; t < T; t++) {
    const ia = idx[t * 3]!, ib = idx[t * 3 + 1]!, ic = idx[t * 3 + 2]!;
    const a = P(ia), b = P(ib), c = P(ic);
    const n = triNormal(a, b, c);
    const chart = chartOf(n);
    const ox = (chart % 3) * cell, oy = Math.floor(chart / 3) * cell;
    const inner = cell - pad * 2;
    let pxA: number[], pxB: number[], pxC: number[];
    if (uvs) {
      const U = (i: number) => [uvs[i * 2]! * aw, uvs[i * 2 + 1]! * ah];
      pxA = U(ia); pxB = U(ib); pxC = U(ic);
    } else {
      const uvA = planeUV(chart, a), uvB = planeUV(chart, b), uvC = planeUV(chart, c);
      pxA = [ox + pad + uvA[0] * inner, oy + pad + uvA[1] * inner]; pxB = [ox + pad + uvB[0] * inner, oy + pad + uvB[1] * inner]; pxC = [ox + pad + uvC[0] * inner, oy + pad + uvC[1] * inner];
    }
    for (const [k, q, px] of [[0, a, pxA], [1, b, pxB], [2, c, pxC]] as const) {
      outP.set(q, t * 9 + k * 3);
      outN.set(n, t * 9 + k * 3);
      outUV[t * 6 + k * 2] = px[0]! / aw;
      outUV[t * 6 + k * 2 + 1] = 1 - px[1]! / ah;
    }
    // 3) cada pixel do triângulo: mistura das vistas que o enxergam de frente
    raster(pxA[0]!, pxA[1]!, pxB[0]!, pxB[1]!, pxC[0]!, pxC[1]!, aw, ah, (x, y, l0, l1, l2) => {
      const q: [number, number, number] = [a[0] * l0 + b[0] * l1 + c[0] * l2, a[1] * l0 + b[1] * l1 + c[1] * l2, a[2] * l0 + b[2] * l1 + c[2] * l2];
      let r = 0, g = 0, bl = 0, wsum = 0, best = -1, bestW = 0;
      views.forEach((v, vi) => {
        const d = DIR[v.side];
        const facing = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
        if (facing <= 0.08) return;
        const [u, w] = viewCoord(v.side, q, min, max);
        const dx = Math.min(DS - 1, Math.max(0, Math.floor(u * DS))), dy = Math.min(DS - 1, Math.max(0, Math.floor(w * DS)));
        if (depthOf(v.side, q) < depth[vi]![dy * DS + dx]! - eps) return; // escondido atrás de outra parte
        const col = sample(v, u, w);
        if (!col) return;
        const wt = Math.pow(facing, 4) * (v.weight ?? 1);
        r += col[0] * wt; g += col[1] * wt; bl += col[2] * wt; wsum += wt;
        if (wt > bestW) { bestW = wt; best = vi; }
      });
      if (wsum === 0 && uvs) {
        // V60.1 — parte que nenhuma foto enxerga (dentro da saia, embaixo do cabelo): pega a cor da foto mais próxima, sem o teste de profundidade
        views.forEach((v) => {
          const d = DIR[v.side];
          const facing = Math.abs(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) + 0.05;
          const [u, w] = viewCoord(v.side, q, min, max);
          const col = sample(v, u, w);
          if (!col) return;
          const wt = Math.pow(facing, 4) * 0.5;
          r += col[0] * wt; g += col[1] * wt; bl += col[2] * wt; wsum += wt;
        });
      }
      const o = y * aw + x;
      total++;
      if (wsum > 0) {
        acc[o * 3] = r / wsum; acc[o * 3 + 1] = g / wsum; acc[o * 3 + 2] = bl / wsum;
        filled[o] = 2;
        covered++;
        if (best >= 0) perView[best]!++;
      } else if (!filled[o]) filled[o] = 1; // dentro do modelo, mas nenhuma vista viu
    });
  }
  // 4) preenche o que nenhuma vista viu e a margem entre peças com a cor vizinha (sem esticar a foto)
  for (let pass = 0; pass < 48; pass++) {
    let changed = 0;
    const next: number[] = [];
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
      const o = y * aw + x;
      if (filled[o] === 2) continue;
      if (pass >= 8 && filled[o] === 0) continue; // margem: só alguns pixels
      let r = 0, g = 0, b = 0, k = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx!, yy = y + dy!;
        if (xx < 0 || yy < 0 || xx >= aw || yy >= ah) continue;
        const q = yy * aw + xx;
        if (filled[q] === 2) { r += acc[q * 3]!; g += acc[q * 3 + 1]!; b += acc[q * 3 + 2]!; k++; }
      }
      if (k) { acc[o * 3] = r / k; acc[o * 3 + 1] = g / k; acc[o * 3 + 2] = b / k; next.push(o); changed++; }
    }
    for (const o of next) filled[o] = 2;
    if (!changed) break;
  }
  for (let o = 0; o < aw * ah; o++) {
    atlas[o * 4] = filled[o] === 2 ? acc[o * 3]! : 128;
    atlas[o * 4 + 1] = filled[o] === 2 ? acc[o * 3 + 1]! : 128;
    atlas[o * 4 + 2] = filled[o] === 2 ? acc[o * 3 + 2]! : 128;
    atlas[o * 4 + 3] = 255;
  }
  return { positions: outP, normals: outN, uvs: outUV, atlas, aw, ah, coverage: total ? covered / total : 0, perView };
}
