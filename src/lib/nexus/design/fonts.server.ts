// Fontes abertas (OFL/Apache) embutidas na arte para o letreiro sair igual em qualquer tela.
import type { PriceTableFonts } from "./price-table-art";

const SOURCES: Record<keyof PriceTableFonts, string> = {
  display: "https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf",
  script: "https://raw.githubusercontent.com/google/fonts/main/apache/yellowtail/Yellowtail-Regular.ttf",
  serif: "https://raw.githubusercontent.com/google/fonts/main/ofl/abrilfatface/AbrilFatface-Regular.ttf",
  body: "https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/BarlowCondensed-SemiBold.ttf",
};
let cache: Promise<PriceTableFonts> | null = null;

async function base64(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) return undefined;
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

/** Missing fonts fall back to system stacks with wider metrics; never blocks delivery. */
export function loadPriceTableFonts(): Promise<PriceTableFonts> {
  cache ??= Promise.all(Object.entries(SOURCES).map(async ([key, url]) => [key, await base64(url).catch(() => undefined)] as const))
    .then((entries) => {
      const fonts = Object.fromEntries(entries.filter(([, value]) => value)) as PriceTableFonts;
      if (Object.keys(fonts).length < 4) cache = null;
      return fonts;
    });
  return cache;
}
