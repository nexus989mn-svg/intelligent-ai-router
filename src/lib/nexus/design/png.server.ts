// Rasteriza a arte SVG em PNG dentro do servidor (sem serviço pago), para o n8n/WhatsApp receberem imagem comum.
import { initWasm, Resvg } from "@resvg/resvg-wasm";

const FONT_URLS = [
  "https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/apache/yellowtail/Yellowtail-Regular.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/abrilfatface/AbrilFatface-Regular.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/BarlowCondensed-SemiBold.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-Regular.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/barlow/Barlow-Bold.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf",
];

let ready: Promise<void> | null = null;
let fonts: Promise<Uint8Array[]> | null = null as Promise<Uint8Array[]> | null;

async function init(src: any) {
  try { await initWasm(src); } catch (e) { if (!String(e).includes("Already initialized")) throw e; }
}

async function loadWasm() {
  try {
    // Worker: unwasm entrega um WebAssembly.Module pré-compilado.
    const mod: any = await import(/* @vite-ignore */ ("@resvg/resvg-wasm/index_bg.wasm" + "?module") as string);
    await init(mod.default ?? mod);
    return;
  } catch {
    // Dev (Node): lê o binário do pacote.
    const { readFile } = await import("node:fs/promises");
    const { createRequire } = await import("node:module");
    const path = createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm");
    await init(await readFile(path));
  }
}

function loadFonts() {
  fonts ??= Promise.all(
    FONT_URLS.map(async (url) => {
      const r = await fetch(url, { signal: AbortSignal.timeout(8_000) }).catch(() => null);
      return r?.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    }),
  ).then((list) => {
    const ok = list.filter(Boolean) as Uint8Array[];
    if (ok.length < FONT_URLS.length) fonts = null;
    return ok;
  });
  return fonts as Promise<Uint8Array[]>;
}

// resvg não lê @font-face; mapeia as famílias embutidas para as fontes reais carregadas.
function normalizeFamilies(svg: string) {
  return svg
    .replace(/@font-face\{[^}]*\}/g, "")
    .replace(/NxDisplay/g, "Bebas Neue")
    .replace(/NxScript/g, "Yellowtail")
    .replace(/NxSerif/g, "Abril Fatface")
    .replace(/NxBody/g, "Barlow Condensed");
}

export async function svgToPng(svg: string, width: number): Promise<Uint8Array> {
  ready ??= loadWasm().catch((e) => { ready = null; throw e; });
  await ready;
  const fontBuffers: Uint8Array[] = (await loadFonts()) ?? [];
  const resvg = new Resvg(normalizeFamilies(svg), {
    fitTo: { mode: "width", value: width },
    font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: "Barlow", sansSerifFamily: "Barlow", serifFamily: "DM Serif Display" },
  });
  const png = resvg.render().asPng();
  resvg.free();
  return png;
}
