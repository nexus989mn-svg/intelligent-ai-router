// V61 — Desdobra a malha em pedaços que não se sobrepõem (UV própria), em TypeScript puro (navegador e Node).
// Cada triângulo vai para a direção para onde aponta (±X ±Y ±Z); dentro de cada direção, os triângulos ligados
// viram um pedaço (cabelo, rosto, saia, braço ficam em pedaços separados); cada pedaço é projetado no plano e
// os pedaços são encaixados lado a lado no quadrado da textura, com margem. Assim nada pinta por cima de nada.

export type UnwrapOutput = { positions: Float32Array; indices: Uint32Array; uvs: Float32Array; charts: number; fill: number };

function chartOf(nx: number, ny: number, nz: number): number {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  return ax >= ay && ax >= az ? (nx >= 0 ? 0 : 1) : ay >= az ? (ny >= 0 ? 2 : 3) : nz >= 0 ? 4 : 5;
}

/** coordenadas no plano do eixo (mesma orientação das fotos, para não espelhar) */
function planar(dir: number, x: number, y: number, z: number): [number, number] {
  switch (dir) {
    case 0: return [-z, -y]; // +X
    case 1: return [z, -y]; // −X
    case 2: return [x, z]; // +Y (topo)
    case 3: return [x, -z]; // −Y
    case 4: return [x, -y]; // +Z (frente)
    default: return [-x, -y]; // −Z
  }
}

export function unwrapCharts(positionsIn: Float32Array, indicesIn: Uint32Array | null, opts: { size?: number; padding?: number } = {}): UnwrapOutput {
  const size = opts.size ?? 2048, padPx = opts.padding ?? 4;
  const vcount = positionsIn.length / 3;
  const idx = indicesIn ?? Uint32Array.from({ length: vcount }, (_, i) => i);
  const T = idx.length / 3;
  // solda vértices pela posição (malhas vindas sem índice também se ligam)
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < positionsIn.length; i++) { const v = positionsIn[i]!; if (v < mn) mn = v; if (v > mx) mx = v; }
  const q = ((mx - mn) || 1) * 1e-5;
  const weld = new Map<string, number>();
  const wid = new Uint32Array(vcount);
  for (let i = 0; i < vcount; i++) {
    const k = `${Math.round(positionsIn[i * 3]! / q)},${Math.round(positionsIn[i * 3 + 1]! / q)},${Math.round(positionsIn[i * 3 + 2]! / q)}`;
    let w = weld.get(k); if (w === undefined) { w = weld.size; weld.set(k, w); } wid[i] = w;
  }
  // direção de cada triângulo
  const dir = new Uint8Array(T);
  const area = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3]! * 3, b = idx[t * 3 + 1]! * 3, c = idx[t * 3 + 2]! * 3;
    const ux = positionsIn[b]! - positionsIn[a]!, uy = positionsIn[b + 1]! - positionsIn[a + 1]!, uz = positionsIn[b + 2]! - positionsIn[a + 2]!;
    const vx = positionsIn[c]! - positionsIn[a]!, vy = positionsIn[c + 1]! - positionsIn[a + 1]!, vz = positionsIn[c + 2]! - positionsIn[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    area[t] = Math.hypot(nx, ny, nz) / 2;
    dir[t] = chartOf(nx, ny, nz);
  }
  // pedaços: triângulos da mesma direção ligados por vértice (união-busca)
  const parent = Int32Array.from({ length: T }, (_, i) => i);
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]!; } return x; };
  const owner = new Map<number, number>(); // (vértice soldado, direção) → triângulo
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const key = wid[idx[t * 3 + k]!]! * 6 + dir[t]!;
    const o = owner.get(key);
    if (o === undefined) owner.set(key, t); else { const ra = find(o), rb = find(t); if (ra !== rb) parent[ra] = rb; }
  }
  const chartId = new Int32Array(T);
  const roots = new Map<number, number>();
  for (let t = 0; t < T; t++) { const r = find(t); let c = roots.get(r); if (c === undefined) { c = roots.size; roots.set(r, c); } chartId[t] = c; }
  const C = roots.size;
  // projeção de cada canto e caixa de cada pedaço (em unidades do mundo)
  const uv = new Float32Array(T * 6);
  const box = new Float32Array(C * 4).fill(NaN);
  for (let t = 0; t < T; t++) {
    const c = chartId[t]!;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k]! * 3;
      const [u, w] = planar(dir[t]!, positionsIn[v]!, positionsIn[v + 1]!, positionsIn[v + 2]!);
      uv[t * 6 + k * 2] = u; uv[t * 6 + k * 2 + 1] = w;
      const b = c * 4;
      if (Number.isNaN(box[b]!)) { box[b] = u; box[b + 1] = w; box[b + 2] = u; box[b + 3] = w; }
      else { if (u < box[b]!) box[b] = u; if (w < box[b + 1]!) box[b + 1] = w; if (u > box[b + 2]!) box[b + 2] = u; if (w > box[b + 3]!) box[b + 3] = w; }
    }
  }
  // encaixe em prateleiras: mais altos primeiro; escala única achada por busca binária
  const order = Array.from({ length: C }, (_, i) => i).sort((a, b) => (box[b * 4 + 3]! - box[b * 4 + 1]!) - (box[a * 4 + 3]! - box[a * 4 + 1]!));
  const place = new Float32Array(C * 2);
  const tryPack = (s: number): boolean => {
    let x = padPx, y = padPx, shelf = 0;
    for (const c of order) {
      const w = (box[c * 4 + 2]! - box[c * 4]!) * s + padPx, h = (box[c * 4 + 3]! - box[c * 4 + 1]!) * s + padPx;
      if (w > size - padPx) return false;
      if (x + w > size - padPx) { x = padPx; y += shelf; shelf = 0; }
      if (y + h > size - padPx) return false;
      place[c * 2] = x; place[c * 2 + 1] = y;
      x += w; if (h > shelf) shelf = h;
    }
    return true;
  };
  let lo = 0, hi = size / Math.max(1e-9, Math.max(mx - mn, 1e-6));
  while (!tryPack(hi)) hi /= 2;
  lo = hi; hi = hi * 2;
  while (tryPack(hi)) { lo = hi; hi *= 2; }
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (tryPack(m)) lo = m; else hi = m; }
  tryPack(lo);
  const positions = new Float32Array(T * 9), uvs = new Float32Array(T * 6);
  let used = 0;
  for (let t = 0; t < T; t++) {
    const c = chartId[t]!;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k]! * 3;
      positions[t * 9 + k * 3] = positionsIn[v]!; positions[t * 9 + k * 3 + 1] = positionsIn[v + 1]!; positions[t * 9 + k * 3 + 2] = positionsIn[v + 2]!;
      uvs[t * 6 + k * 2] = (place[c * 2]! + (uv[t * 6 + k * 2]! - box[c * 4]!) * lo) / size;
      uvs[t * 6 + k * 2 + 1] = (place[c * 2 + 1]! + (uv[t * 6 + k * 2 + 1]! - box[c * 4 + 1]!) * lo) / size;
    }
    used += area[t]! * lo * lo;
  }
  return { positions, indices: Uint32Array.from({ length: T * 3 }, (_, i) => i), uvs, charts: C, fill: used / (size * size) };
}
