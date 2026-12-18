// Referências de imagem, vídeo e 3D: impressão digital da imagem (dHash 64 bits) para a trava contra cópia.

/** dHash: compara cada pixel com o vizinho numa miniatura 9x8 em cinza. `gray` tem 72 valores (linhas de 9). */
export function dHash(gray: ArrayLike<number>) {
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += gray[y * 9 + x]! > gray[y * 9 + x + 1]! ? "1" : "0";
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

/** Quantos bits diferentes (0 = igual; até ~10 = a mesma imagem com pequenas mudanças). */
export function hamming(a: string, b: string) {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

export const COPY_LIMIT = 10;

/** Navegador: miniatura 9x8 em cinza de uma imagem/quadro já carregado. */
export function grayOf(src: CanvasImageSource) {
  const c = document.createElement("canvas");
  c.width = 9;
  c.height = 8;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, 9, 8);
  const d = ctx.getImageData(0, 0, 9, 8).data;
  const g: number[] = [];
  for (let i = 0; i < d.length; i += 4) g.push(0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!);
  return g;
}

/** Navegador: reduz a imagem para mandar ao estudo (JPEG, lado maior até 768 px). */
export function shrink(src: CanvasImageSource & { width: number; height: number }, max = 768) {
  const w = (src as any).videoWidth || src.width;
  const h = (src as any).videoHeight || src.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

export const MEDIA_STUDY_SYSTEM = (target: "image" | "video" | "3d") => `You are an art director studying reference ${target === "3d" ? "3D models / product renders" : target === "video" ? "video frames" : "images"} so a team can create ORIGINAL work at the same quality level, never copies.
Return ONLY JSON:
{"study":"Portuguese markdown (max 400 words): ${target === "video" ? "camera movement, pacing, cuts, transitions, " : ""}${target === "3d" ? "proportions, level of detail, topology feel, materials, texture quality, lighting of the render, " : ""}lighting, composition, framing, color palette, texture, mood, style; for each, the principle and how to apply it differently",
"style_prompt":"English, max 60 words, reusable style description WITHOUT the subject, brand names, people or text from the references",
"negative":"English, max 25 words, what to avoid"}`;
