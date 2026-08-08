// Smart Routing — classificador de tarefas (puro, sem dependências).
import type { TaskKind, TaskSize } from "./free-models";

const RULES: { kind: TaskKind; patterns: RegExp[] }[] = [
  { kind: "nextjs", patterns: [/\bnext\.?js\b/i, /\bapp router\b/i, /\bserver component/i] },
  {
    kind: "react",
    patterns: [
      /\breact\b/i,
      /\bjsx\b/i,
      /\btsx\b/i,
      /\bcomponente?s?\b/i,
      /\bhooks?\b/i,
      /\bvite\b/i,
    ],
  },
  { kind: "flutter", patterns: [/\bflutter\b/i, /\bdart\b/i] },
  {
    kind: "mobile",
    patterns: [/\bandroid\b/i, /\bios\b/i, /\breact native\b/i, /\bapp mobile\b/i],
  },
  { kind: "fastapi", patterns: [/\bfastapi\b/i, /\bpydantic\b/i, /\buvicorn\b/i] },
  {
    kind: "python",
    patterns: [/\bpython\b/i, /\bdjango\b/i, /\bflask\b/i, /\bpandas\b/i, /\.py\b/i],
  },
  {
    kind: "node",
    patterns: [/\bnode(\.js)?\b/i, /\bexpress\b/i, /\bnest(js)?\b/i, /\bnpm\b/i, /\bbun\b/i],
  },
  { kind: "html_css", patterns: [/\bhtml\b/i, /\bcss\b/i, /\btailwind\b/i, /\blanding page\b/i] },
  {
    kind: "database",
    patterns: [
      /\bsql\b/i,
      /\bpostgres\b/i,
      /\bmysql\b/i,
      /\bmongo\b/i,
      /\bmigra[çc][ãa]o\b/i,
      /\bschema\b/i,
      /\btabelas?\b/i,
    ],
  },
  { kind: "crud", patterns: [/\bcrud\b/i, /\bcadastro\b/i, /\bcreate.?read.?update/i] },
  {
    kind: "tests",
    patterns: [/\btestes?\b/i, /\bunit ?tests?\b/i, /\bvitest\b/i, /\bjest\b/i, /\bpytest\b/i],
  },
  {
    kind: "docs",
    patterns: [/\bdocumenta[çc][ãa]o\b/i, /\breadme\b/i, /\bdocs?\b/i, /\bmanual\b/i],
  },
  {
    kind: "debug",
    patterns: [
      /\bbug\b/i,
      /\berro\b/i,
      /\bdebug/i,
      /\bcorrig(ir|e)\b/i,
      /\bstack ?trace\b/i,
      /\bfix\b/i,
      /\bexception\b/i,
    ],
  },
  {
    kind: "refactor",
    patterns: [/\brefator/i, /\brefactor/i, /\blimpar c[óo]digo\b/i, /\botimiz(ar|e)\b/i],
  },
  {
    kind: "architecture",
    patterns: [
      /\barquitetura\b/i,
      /\bdesign pattern/i,
      /\bdiagrama\b/i,
      /\bmicroservi[çc]os?\b/i,
      /\bescalabilidade\b/i,
    ],
  },
  {
    kind: "agents",
    patterns: [/\bagente?s?\b/i, /\bmulti-?agent/i, /\bllm\b/i, /\btool calling\b/i],
  },
  {
    kind: "automation",
    patterns: [/\bautoma[çc][ãa]o\b/i, /\bn8n\b/i, /\bwebhook\b/i, /\bcron\b/i, /\bscraping\b/i],
  },
  {
    kind: "backend",
    patterns: [
      /\bapi\b/i,
      /\brest\b/i,
      /\bgraphql\b/i,
      /\bendpoints?\b/i,
      /\bbackend\b/i,
      /\bauth(entica[çc][ãa]o)?\b/i,
    ],
  },
  { kind: "frontend", patterns: [/\bfrontend\b/i, /\bui\b/i, /\binterface\b/i, /\bdashboard\b/i] },
  {
    kind: "fullsystem",
    patterns: [
      /\bsistema completo\b/i,
      /\bprojeto completo\b/i,
      /\bapp completo\b/i,
      /\bsaas\b/i,
      /\bfull.?stack\b/i,
      /\bmarketplace\b/i,
      /\be-?commerce\b/i,
    ],
  },
  {
    kind: "reasoning",
    patterns: [
      /\braciocin/i,
      /\bpasso a passo\b/i,
      /\balgoritmo\b/i,
      /\bcomplexidade\b/i,
      /\bprove\b/i,
      /\botimiza[çc][ãa]o matem[áa]tica\b/i,
    ],
  },
];

export function classifyTask(prompt: string): TaskKind {
  const scores = new Map<TaskKind, number>();
  for (const r of RULES) {
    let s = 0;
    for (const p of r.patterns) if (p.test(prompt)) s++;
    if (s > 0) scores.set(r.kind, s);
  }
  if (scores.size === 0) return "general";
  // regras mais específicas ganham empate (ordem de RULES)
  let best: TaskKind = "general";
  let bestScore = -1;
  for (const r of RULES) {
    const s = scores.get(r.kind) ?? 0;
    if (s > bestScore) {
      bestScore = s;
      best = r.kind;
    }
  }
  return best;
}

export function classifySize(prompt: string): TaskSize {
  const len = prompt.length;
  const heavy =
    /(sistema completo|projeto completo|full.?stack|saas|monorepo|v[áa]rios arquivos|multiple files|arquitetura)/i.test(
      prompt,
    );
  if (heavy || len > 4000) return "large";
  if (len > 900) return "medium";
  return "small";
}

export function cacheKey(prompt: string, kind: string, size: string) {
  const norm = prompt.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 400);
  let h = 5381;
  for (let i = 0; i < norm.length; i++) h = ((h << 5) + h + norm.charCodeAt(i)) | 0;
  return `${kind}:${size}:${(h >>> 0).toString(36)}`;
}
