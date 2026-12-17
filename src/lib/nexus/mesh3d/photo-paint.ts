// Textura pela foto (sem GPU): projeta a foto do objeto sobre o modelo 3D.
// A frente fica fiel à foto; laterais e costas recebem as cores esticadas da frente.
// Funções puras (sem three.js) para poderem ser testadas.

export type Box2 = { x0: number; y0: number; w: number; h: number }; // normalizado 0..1, topo = 0
export type Box3 = { min: [number, number, number]; max: [number, number, number] };

/** Lado de onde a foto é projetada: 0 frente (+Z), 1 direita (+X), 2 costas (−Z), 3 esquerda (−X). */
export type PaintSide = 0 | 1 | 2 | 3;
export const SIDE_LABEL: Record<PaintSide, string> = {
  0: "frente",
  1: "lado direito",
  2: "costas",
  3: "lado esquerdo",
};

/**
 * Caixa do objeto dentro da foto: pixels que não são fundo.
 * Fundo = transparente ou parecido com a cor média dos 4 cantos.
 */
export function objectBoxInImage(rgba: Uint8ClampedArray, w: number, h: number, tol = 38): Box2 {
  const at = (x: number, y: number) => (y * w + x) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  const bg = [0, 1, 2].map((c) => corners.reduce((s, i) => s + rgba[i + c]!, 0) / 4);
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 400));
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      const i = at(x, y);
      if (rgba[i + 3]! < 20) continue;
      const d =
        Math.abs(rgba[i]! - bg[0]!) +
        Math.abs(rgba[i + 1]! - bg[1]!) +
        Math.abs(rgba[i + 2]! - bg[2]!);
      if (d < tol) continue;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  if (x1 < 0) return { x0: 0, y0: 0, w: 1, h: 1 }; // não achou: usa a foto inteira
  return { x0: x0 / w, y0: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h };
}

/** Eixo horizontal visto de cada lado: [índice do eixo, sinal]. */
const HORIZ: Record<PaintSide, [number, 1 | -1]> = { 0: [0, 1], 1: [2, -1], 2: [0, -1], 3: [2, 1] };

/** Proporção largura/altura do modelo visto de um lado. */
export function sideAspect(box: Box3, side: PaintSide) {
  const [ax] = HORIZ[side];
  const wd = box.max[ax]! - box.min[ax]!;
  const ht = box.max[1] - box.min[1];
  return ht > 0 ? wd / ht : 1;
}

/** Escolhe frente (0) ou lado (1) pelo formato mais parecido com o objeto na foto. */
export function guessSide(box: Box3, photoAspect: number): PaintSide {
  const d = (s: PaintSide) => Math.abs(Math.log(sideAspect(box, s) / Math.max(1e-3, photoAspect)));
  return d(1) + 0.05 < d(0) ? 1 : 0;
}

/**
 * UV de cada vértice (posições já no espaço do mundo), para textura com flipY = true.
 */
export function projectUV(
  world: Float32Array,
  box: Box3,
  side: PaintSide,
  img: Box2,
): Float32Array {
  const [ax, sign] = HORIZ[side];
  const minA = box.min[ax]!,
    spanA = Math.max(1e-6, box.max[ax]! - minA);
  const minY = box.min[1],
    spanY = Math.max(1e-6, box.max[1] - minY);
  const n = world.length / 3;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    let s = (world[i * 3 + ax]! - minA) / spanA;
    if (sign < 0) s = 1 - s;
    const t = (world[i * 3 + 1]! - minY) / spanY; // 0 embaixo, 1 em cima
    uv[i * 2] = img.x0 + s * img.w;
    uv[i * 2 + 1] = 1 - (img.y0 + (1 - t) * img.h);
  }
  return uv;
}
