// V45 — fotos do celular entram enormes (PNG de vários MB) e pesam nas cenas animadas.
// No navegador, antes de enviar: reduz para no máximo 1920px no lado maior e converte para WebP
// (mantém transparência, então a logo continua recortada). SVG e GIF passam como estão.

const SKIP = /image\/(svg\+xml|gif)/;

export function shrinkTarget(w: number, h: number, max = 1920) {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export async function shrinkImage(file: File, max = 1920, quality = 0.86): Promise<File> {
  if (!file.type.startsWith("image/") || SKIP.test(file.type) || typeof document === "undefined") return file;
  try {
    const bmp = await createImageBitmap(file);
    const { width, height } = shrinkTarget(bmp.width, bmp.height, max);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) return file;
    g.drawImage(bmp, 0, 0, width, height);
    bmp.close?.();
    const blob: Blob | null = await new Promise((ok) => canvas.toBlob(ok, "image/webp", quality));
    // navegador sem WebP, ou já era menor: fica o original
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}
