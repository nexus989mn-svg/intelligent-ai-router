// Processo separado só para a IA de recorte (a biblioteca nativa dela não convive bem com o resto no mesmo processo).
import fs from "node:fs";
import path from "node:path";
import { removeBackground } from "@imgly/background-removal-node";
const [, , input, output] = process.argv;
try {
  const blob = await removeBackground(`file://${path.resolve(input)}`, { model: "small", output: { format: "image/png" } });
  fs.writeFileSync(output, Buffer.from(await blob.arrayBuffer()));
  process.exit(0);
} catch (e) {
  console.error(String(e?.message ?? e).slice(0, 200));
  process.exit(2);
}
