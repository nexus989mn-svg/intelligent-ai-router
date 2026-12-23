// Abre o ZIP de um projeto no navegador (Security Lab e Motor de desenvolvimento).
import { isScannable, type ProjectFile } from "./security-lab/scan";

// ZIP do GitHub vem com uma pasta "dono-repo-hash/" por cima: tira para os caminhos ficarem limpos.
export function stripRoot(name: string) {
  return name.replace(/^[^/]+-[0-9a-f]{7,40}\//i, "");
}

export async function unzipToFiles(
  bytes: Uint8Array,
): Promise<{ files: ProjectFile[]; total: number }> {
  const { unzipSync } = await import("fflate");
  const entries = unzipSync(bytes, {
    filter: (f) => !f.name.endsWith("/") && isScannable(stripRoot(f.name), f.originalSize),
  });
  const dec = new TextDecoder("utf-8", { fatal: false });
  const files: ProjectFile[] = [];
  for (const [name, data] of Object.entries(entries)) {
    files.push({ path: stripRoot(name), content: dec.decode(data) });
  }
  return { files, total: Object.keys(entries).length };
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Baixa arquivos de texto num ZIP (correções, testes, README). */
export async function downloadZip(name: string, files: { path: string; content: string }[]) {
  const { zipSync, strToU8 } = await import("fflate");
  const data = zipSync(Object.fromEntries(files.map((f) => [f.path, strToU8(f.content)])));
  const url = URL.createObjectURL(
    new Blob([data as Uint8Array<ArrayBuffer>], { type: "application/zip" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function downloadText(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** V58.3: o ZIP baixa com o nome do projeto ("Traço e Papel 2026-12-23 10h31.zip"), não com o número do trabalho. */
export function zipFileName(name: string | null | undefined, when?: string | null) {
  const base = String(name ?? "projeto")
    .replace(/&/g, " e ")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60) || "projeto";
  const d = when ? new Date(when) : null;
  const stamp = d && !Number.isNaN(d.getTime())
    ? ` ${d.toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", " ").replace(":", "h")}`
    : "";
  return `${base}${stamp}.zip`;
}
export function namedZipUrl(url: string | null | undefined, name: string | null | undefined, when?: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url);
    u.searchParams.delete("download");
    // espaço como %20 (com "+" o arquivo sairia "Traço+e+Papel.zip")
    return `${u.toString()}${u.search ? "&" : "?"}download=${encodeURIComponent(zipFileName(name, when))}`;
  } catch {
    return url;
  }
}
