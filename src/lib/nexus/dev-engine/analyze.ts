// Motor de desenvolvimento — análise local do projeto (pura: roda no navegador e nos testes).
// Nada aqui executa o código do projeto.
import type { ProjectFile } from "../security-lab/scan";

export type { ProjectFile };

const LANG: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript (React)",
  js: "JavaScript",
  jsx: "JavaScript (React)",
  mjs: "JavaScript",
  cjs: "JavaScript",
  py: "Python",
  sql: "SQL",
  css: "CSS",
  scss: "SCSS",
  html: "HTML",
  vue: "Vue",
  svelte: "Svelte",
  php: "PHP",
  go: "Go",
  rb: "Ruby",
  java: "Java",
  kt: "Kotlin",
  dart: "Dart",
  md: "Markdown",
};

const FRAMEWORKS: [RegExp, string][] = [
  [/^next$/, "Next.js"],
  [/^@tanstack\/react-start$/, "TanStack Start"],
  [/^@tanstack\/react-router$/, "TanStack Router"],
  [/^react$/, "React"],
  [/^vue$/, "Vue"],
  [/^svelte$|^@sveltejs\/kit$/, "Svelte/SvelteKit"],
  [/^astro$/, "Astro"],
  [/^vite$/, "Vite"],
  [/^express$/, "Express"],
  [/^fastify$/, "Fastify"],
  [/^@nestjs\/core$/, "NestJS"],
  [/^hono$/, "Hono"],
  [/^@supabase\/supabase-js$/, "Supabase"],
  [/^firebase$/, "Firebase"],
  [/^prisma$|^@prisma\/client$/, "Prisma"],
  [/^drizzle-orm$/, "Drizzle"],
  [/^tailwindcss$/, "Tailwind CSS"],
  [/^three$|^@react-three\/fiber$/, "Three.js"],
  [/^gsap$/, "GSAP"],
  [/^zod$/, "Zod"],
  [/^@tanstack\/react-query$/, "React Query"],
  [/^vitest$/, "Vitest"],
  [/^jest$/, "Jest"],
  [/^@playwright\/test$/, "Playwright"],
  [/^wrangler$|^@cloudflare\//, "Cloudflare"],
  [/^electron$/, "Electron"],
  [/^react-native$|^expo$/, "React Native/Expo"],
];

const ext = (p: string) => (p.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
const lines = (c: string) => (c ? c.split("\n").length : 0);

export interface ProjectMap {
  files: number;
  lines: number;
  languages: { name: string; files: number; lines: number }[];
  frameworks: string[];
  folders: { path: string; files: number }[];
  routes: string[];
  largest: { path: string; lines: number }[];
  tests: number;
  todos: { path: string; line: number; text: string }[];
  configs: string[];
  scripts: Record<string, string>;
  name: string | null;
  testFramework: "vitest" | "jest" | "pytest" | null;
}

export function mapProject(files: ProjectFile[]): ProjectMap {
  const langs = new Map<string, { files: number; lines: number }>();
  const folders = new Map<string, number>();
  const deps = new Set<string>();
  let scripts: Record<string, string> = {};
  let name: string | null = null;
  let total = 0;
  const todos: ProjectMap["todos"] = [];
  for (const f of files) {
    const n = lines(f.content);
    total += n;
    const l = LANG[ext(f.path)];
    if (l) {
      const cur = langs.get(l) ?? { files: 0, lines: 0 };
      cur.files++;
      cur.lines += n;
      langs.set(l, cur);
    }
    const parts = f.path.split("/");
    const top =
      parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts.length > 1 ? parts[0] : "(raiz)";
    folders.set(top, (folders.get(top) ?? 0) + 1);
    if (/(^|\/)package\.json$/.test(f.path) && !f.path.includes("node_modules")) {
      try {
        const j = JSON.parse(f.content);
        Object.keys({ ...j.dependencies, ...j.devDependencies }).forEach((d) => deps.add(d));
        if (f.path === "package.json" || !name) {
          scripts = { ...scripts, ...(j.scripts ?? {}) };
          name = j.name ?? name;
        }
      } catch {
        /* inválido */
      }
    }
    if (/requirements.*\.txt$/.test(f.path)) {
      for (const line of f.content.split("\n")) {
        const d = line.trim().split(/[=<>\s]/)[0];
        if (d) deps.add(d.toLowerCase());
      }
    }
    if (todos.length < 40 && /\.(m?[jt]sx?|py|sql|vue|svelte)$/.test(f.path)) {
      f.content.split("\n").forEach((t, i) => {
        if (todos.length < 40 && /\b(TODO|FIXME|HACK|XXX)\b/.test(t))
          todos.push({ path: f.path, line: i + 1, text: t.trim().slice(0, 140) });
      });
    }
  }
  const frameworks: string[] = [];
  for (const [re, label] of FRAMEWORKS)
    if ([...deps].some((d) => re.test(d)) && !frameworks.includes(label)) frameworks.push(label);
  if (deps.has("django")) frameworks.push("Django");
  if (deps.has("fastapi")) frameworks.push("FastAPI");
  if (deps.has("flask")) frameworks.push("Flask");

  const routes = files
    .map((f) => f.path)
    .filter((p) => /(^|\/)(routes|pages|app)\/.+\.(tsx?|jsx?|vue|svelte|astro)$/.test(p))
    .filter((p) => !/\.test\.|\.spec\.|routeTree\.gen/.test(p))
    .slice(0, 80);
  const tests = files.filter((f) =>
    /\.(test|spec)\.[jt]sx?$|(^|\/)test_.*\.py$|_test\.py$/.test(f.path),
  ).length;
  const configs = files
    .map((f) => f.path)
    .filter((p) =>
      /(^|\/)(tsconfig.*\.json|vite\.config\.[jt]s|next\.config\.[jm]?[jt]s|wrangler\.(toml|jsonc?)|Dockerfile|docker-compose\.ya?ml|\.github\/workflows\/.+\.ya?ml|eslint\.config\.[jm]?js|\.eslintrc.*|tailwind\.config\.[jt]s|vercel\.json|netlify\.toml|supabase\/config\.toml)$/.test(
        p,
      ),
    );
  const testFramework = deps.has("vitest")
    ? "vitest"
    : deps.has("jest")
      ? "jest"
      : deps.has("pytest") || files.some((f) => /(^|\/)test_.*\.py$/.test(f.path))
        ? "pytest"
        : null;
  return {
    files: files.length,
    lines: total,
    languages: [...langs.entries()]
      .map(([n, v]) => ({ name: n, ...v }))
      .sort((a, b) => b.lines - a.lines),
    frameworks,
    folders: [...folders.entries()]
      .map(([path, files]) => ({ path, files }))
      .sort((a, b) => b.files - a.files)
      .slice(0, 16),
    routes,
    largest: files
      .filter(
        (f) =>
          /\.(m?[jt]sx?|py|vue|svelte|sql)$/.test(f.path) &&
          !/routeTree\.gen|\.d\.ts$/.test(f.path),
      )
      .map((f) => ({ path: f.path, lines: lines(f.content) }))
      .sort((a, b) => b.lines - a.lines)
      .slice(0, 10),
    tests,
    todos,
    configs,
    scripts,
    name,
    testFramework,
  };
}

/** Texto curto do mapa para mandar à IA (sem código). */
export function mapToText(m: ProjectMap): string {
  return [
    `Projeto: ${m.name ?? "(sem nome)"} — ${m.files} arquivos, ${m.lines} linhas`,
    `Frameworks: ${m.frameworks.join(", ") || "não detectados"}`,
    `Linguagens: ${m.languages.map((l) => `${l.name} (${l.files})`).join(", ")}`,
    `Pastas: ${m.folders.map((f) => `${f.path} (${f.files})`).join(", ")}`,
    `Rotas/páginas: ${m.routes.slice(0, 40).join(", ") || "nenhuma"}`,
    `Maiores arquivos: ${m.largest.map((f) => `${f.path} (${f.lines})`).join(", ")}`,
    `Testes: ${m.tests} arquivo(s)${m.testFramework ? ` com ${m.testFramework}` : ""}`,
    `Configurações: ${m.configs.join(", ") || "nenhuma"}`,
    `Scripts: ${Object.entries(m.scripts)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ")
      .slice(0, 600)}`,
  ].join("\n");
}

const STOP = new Set([
  "para",
  "como",
  "quando",
  "esta",
  "está",
  "erro",
  "error",
  "that",
  "this",
  "from",
  "with",
  "depois",
  "antes",
  "nexus",
  "quero",
  "preciso",
  "fazer",
  "função",
  "funcao",
]);

/** Arquivos mais ligados ao problema descrito (caminhos citados no log valem mais). */
export function findRelevantFiles(
  files: ProjectFile[],
  query: string,
  max = 4,
  budget = 40_000,
): ProjectFile[] {
  const code = files.filter(
    (f) =>
      /\.(m?[jt]sx?|py|vue|svelte|sql|php|go|rb)$/.test(f.path) &&
      !/routeTree\.gen|\.d\.ts$/.test(f.path),
  );
  const words = [
    ...new Set(
      query
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z_][a-z0-9_]{3,}/g) ?? [],
    ),
  ].filter((w) => !STOP.has(w));
  const scored = code.map((f) => {
    let s = 0;
    const base = f.path
      .split("/")
      .pop()!
      .replace(/\.[^.]+$/, "")
      .toLowerCase();
    if (query.includes(f.path) || query.includes(f.path.split("/").pop()!)) s += 30;
    const lower = f.content.toLowerCase();
    for (const w of words) {
      if (base.includes(w)) s += 6;
      if (f.path.toLowerCase().includes(w)) s += 3;
      const hits = lower.split(w).length - 1;
      if (hits) s += Math.min(5, hits);
    }
    return { f, s };
  });
  const out: ProjectFile[] = [];
  let used = 0;
  for (const { f, s } of scored.sort((a, b) => b.s - a.s)) {
    if (s <= 0 || out.length >= max) break;
    if (used + f.content.length > budget) continue;
    used += f.content.length;
    out.push(f);
  }
  return out;
}

export type DiffLine = { t: " " | "+" | "-"; s: string };

/** Diferença linha a linha (LCS) para mostrar a correção proposta. */
export function lineDiff(a: string, b: string, context = 2): DiffLine[] {
  const A = a.split("\n");
  const B = b.split("\n");
  if (A.length * B.length > 4_000_000)
    return [{ t: " ", s: "(arquivo grande demais para comparar)" }];
  const n = A.length;
  const m = B.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const full: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      full.push({ t: " ", s: A[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) full.push({ t: "-", s: A[i++] });
    else full.push({ t: "+", s: B[j++] });
  }
  while (i < n) full.push({ t: "-", s: A[i++] });
  while (j < m) full.push({ t: "+", s: B[j++] });
  // só as linhas mudadas e um pouco de contexto
  const keep = new Set<number>();
  full.forEach((d, k) => {
    if (d.t !== " ") for (let x = k - context; x <= k + context; x++) keep.add(x);
  });
  const out: DiffLine[] = [];
  let gap = false;
  full.forEach((d, k) => {
    if (keep.has(k)) {
      out.push(d);
      gap = false;
    } else if (!gap) {
      out.push({ t: " ", s: "…" });
      gap = true;
    }
  });
  return out;
}

/** Caminho sugerido para o arquivo de teste. */
export function testPathFor(path: string, framework: ProjectMap["testFramework"]): string {
  if (framework === "pytest" || path.endsWith(".py")) {
    const parts = path.split("/");
    const file = parts.pop()!.replace(/\.py$/, "");
    return [...parts, `test_${file}.py`].join("/");
  }
  return path.replace(/\.(m?[jt]sx?)$/, (m) => `.test${m}`);
}
