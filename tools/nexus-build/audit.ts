// Auditoria do projeto pronto com o mesmo scanner do Security Lab (sem rede). Imprime JSON.
import fs from "node:fs";
import path from "node:path";
import { pickFilesForAi, scanFiles, summarize } from "../../src/lib/nexus/security-lab/scan";
import { defenseChecklist, routeFindings, routeInventory } from "../../src/lib/nexus/security-lab/surface";

const root = process.argv[2]!;
const files: { path: string; content: string }[] = [];
(function walk(dir: string) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git", "shots"].includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (/\.(tsx?|jsx?|mjs|cjs|json|sql|html|env|example|ya?ml|toml)$/i.test(e.name) || e.name.startsWith(".env") || [".gitignore", "_headers"].includes(e.name)) {
      const st = fs.statSync(full);
      if (st.size < 400_000) files.push({ path: path.relative(root, full).replace(/\\/g, "/"), content: fs.readFileSync(full, "utf8") });
    }
  }
})(root);
const routes = routeInventory(files);
const findings = [...scanFiles(files), ...routeFindings(routes)].map((f, i) => ({ ...f, id: `f${i + 1}` }));
const defenses = defenseChecklist(files, routes);
console.log(
  JSON.stringify({
    findings,
    summary: summarize(findings),
    files: files.length,
    surface: routes.map((r) => ({ methods: r.methods, path: r.path, file: r.file, line: r.line, auth: r.auth, validation: r.validation, rateLimit: r.rateLimit, kind: r.kind })),
    defenses,
    aiFiles: process.argv.includes("--ai") ? pickFilesForAi(files).map((f) => ({ path: f.path, content: f.content.slice(0, 10_000) })) : undefined,
  }),
);
