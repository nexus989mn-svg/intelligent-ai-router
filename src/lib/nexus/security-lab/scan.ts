// Security Lab — scanner estático (puro: roda no navegador e nos testes, sem servidor).
// Procura chaves expostas, configurações perigosas e lista dependências. Os achados
// daqui são CONFIRMADOS pelo próprio texto do arquivo; os da IA ficam como "não confirmado".

export type Severity = "critica" | "alta" | "media" | "baixa" | "info";
export const SEVERITY_ORDER: Severity[] = ["critica", "alta", "media", "baixa", "info"];
export const SEVERITY_LABEL: Record<Severity, string> = {
  critica: "Crítica",
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
  info: "Info",
};

export interface Finding {
  id: string;
  severity: Severity;
  category: "segredo" | "configuracao" | "dependencia" | "codigo";
  title: string;
  file: string;
  line: number | null;
  evidence: string;
  fix: string;
  source: "scanner" | "osv" | "ia";
  confirmed: boolean;
}

export interface ProjectFile {
  path: string;
  content: string;
}

export interface Dependency {
  ecosystem: "npm" | "PyPI";
  name: string;
  version: string;
  file: string;
}

const TEXT_EXT =
  /\.(m?[jt]sx?|cjs|json|ya?ml|toml|env(\..+)?|sql|py|rb|php|go|rs|java|kt|cs|html?|vue|svelte|astro|sh|txt|md|ini|cfg|conf|xml|gradle|properties|dockerfile)$/i;
const SKIP_DIR =
  /(^|\/)(node_modules|\.git|dist|build|\.next|\.output|\.wrangler|coverage|vendor|__pycache__|\.venv|venv)\//;

/** Arquivos de texto que valem a pena olhar (sem pastas geradas). */
export function isScannable(path: string, size: number): boolean {
  if (SKIP_DIR.test(path)) return false;
  if (size > 400_000) return false;
  const base = path.split("/").pop() ?? path;
  return TEXT_EXT.test(base) || /^(\.env.*|Dockerfile|\.npmrc|\.htaccess)$/i.test(base);
}

function mask(v: string): string {
  if (v.length <= 10) return `${v.slice(0, 2)}…`;
  return `${v.slice(0, 6)}…${v.slice(-3)} (${v.length} caracteres)`;
}

const SECRET_RULES: { name: string; re: RegExp; severity: Severity }[] = [
  {
    name: "Chave privada (PEM)",
    re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
    severity: "critica",
  },
  { name: "Chave de acesso AWS", re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, severity: "critica" },
  {
    name: "Token do GitHub",
    re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/g,
    severity: "critica",
  },
  { name: "Chave da OpenAI", re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/g, severity: "critica" },
  { name: "Chave da Anthropic", re: /\bsk-ant-[A-Za-z0-9_-]{30,}\b/g, severity: "critica" },
  { name: "Chave do Google/Gemini", re: /\bAIza[0-9A-Za-z_-]{35}\b/g, severity: "alta" },
  {
    name: "Chave do Stripe (produção)",
    re: /\b(sk|rk)_live_[0-9A-Za-z]{20,}\b/g,
    severity: "critica",
  },
  { name: "Token do Slack", re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, severity: "alta" },
  { name: "Token do Hugging Face", re: /\bhf_[A-Za-z0-9]{30,}\b/g, severity: "alta" },
  { name: "Chave do Groq", re: /\bgsk_[A-Za-z0-9]{40,}\b/g, severity: "alta" },
  { name: "Chave da NVIDIA", re: /\bnvapi-[A-Za-z0-9_-]{40,}\b/g, severity: "alta" },
  { name: "Chave do Pollinations", re: /\bsk_[A-Za-z0-9]{24,}\b/g, severity: "media" },
  { name: "Token do Telegram", re: /\b\d{8,10}:AA[0-9A-Za-z_-]{33}\b/g, severity: "alta" },
];

const SERVICE_ROLE_JWT =
  /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*?(c2VydmljZV9yb2xl|InNlcnZpY2Vfcm9sZS)[A-Za-z0-9_-]*\.[A-Za-z0-9_-]{10,}/g;

function lineOf(content: string, index: number): number {
  let n = 1;
  for (let i = 0; i < index && i < content.length; i++) if (content.charCodeAt(i) === 10) n++;
  return n;
}

function snippet(content: string, index: number): string {
  const start = content.lastIndexOf("\n", index) + 1;
  const end = content.indexOf("\n", index);
  return content
    .slice(start, end === -1 ? undefined : end)
    .trim()
    .slice(0, 160);
}

const isServerPath = (p: string) =>
  /\.server\.|(^|\/)(server|api|functions|supabase\/functions|routes\/api|backend|workers?)\//i.test(
    p,
  );

/** Procura segredos e configurações perigosas nos arquivos. */
export function scanFiles(files: ProjectFile[]): Finding[] {
  const out: Finding[] = [];
  let n = 0;
  const add = (f: Omit<Finding, "id" | "confirmed" | "source">) => {
    const key = `${f.title}|${f.file}|${f.line}`;
    if (out.some((x) => `${x.title}|${x.file}|${x.line}` === key)) return;
    out.push({ ...f, id: `s${++n}`, source: "scanner", confirmed: true });
  };

  for (const file of files) {
    const { path, content } = file;
    const base = path.split("/").pop() ?? path;
    const isEnv = /^\.env(\..+)?$/i.test(base) && !/example|sample|template/i.test(base);
    const isExample = /example|sample|template|\.md$/i.test(path);

    for (const rule of SECRET_RULES) {
      rule.re.lastIndex = 0;
      for (const m of content.matchAll(rule.re)) {
        if (isExample && rule.severity !== "critica") continue;
        add({
          severity: isExample ? "media" : rule.severity,
          category: "segredo",
          title: `${rule.name} exposta no código`,
          file: path,
          line: lineOf(content, m.index ?? 0),
          evidence: mask(m[0]),
          fix: "Revogue essa chave no painel do serviço, gere outra e guarde só em variável de ambiente/secret (nunca no repositório).",
        });
      }
    }

    SERVICE_ROLE_JWT.lastIndex = 0;
    for (const m of content.matchAll(SERVICE_ROLE_JWT)) {
      add({
        severity: isServerPath(path) || isEnv ? "alta" : "critica",
        category: "segredo",
        title: "Chave service_role do Supabase no código",
        file: path,
        line: lineOf(content, m.index ?? 0),
        evidence: mask(m[0]),
        fix: "A service_role ignora o RLS. Gere uma nova no Supabase e use só no servidor, por secret.",
      });
    }

    if (isEnv) {
      const secretLines = content
        .split("\n")
        .map((l, i) => ({ l, i }))
        .filter(({ l }) =>
          /^\s*[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PASS|PRIVATE|SERVICE_ROLE|API_KEY)[A-Z0-9_]*\s*=\s*\S{6,}/i.test(
            l,
          ),
        );
      if (secretLines.length)
        add({
          severity: "alta",
          category: "segredo",
          title: "Arquivo .env com segredos dentro do projeto",
          file: path,
          line: secretLines[0].i + 1,
          evidence: `${secretLines.length} variável(is): ${secretLines
            .slice(0, 4)
            .map(({ l }) => l.split("=")[0].trim())
            .join(", ")}`,
          fix: "Tire o .env do repositório (adicione ao .gitignore) e troque as chaves que já foram commitadas.",
        });
    }

    if (
      /\.(m?[jt]sx?|vue|svelte|astro|py|php|rb|go)$/i.test(base) &&
      !/\.test\.|\.spec\./.test(base)
    ) {
      const rules: {
        re: RegExp;
        severity: Severity;
        title: string;
        fix: string;
        cat?: Finding["category"];
      }[] = [
        {
          re: /\beval\s*\(|new Function\s*\(/g,
          severity: "alta",
          title: "Execução de código dinâmico (eval / new Function)",
          fix: "Evite eval. Se o texto vier do usuário, é execução remota de código.",
        },
        {
          re: /dangerouslySetInnerHTML\s*=\s*\{\{\s*__html\s*:\s*(?!DOMPurify|sanitize)/g,
          severity: "media",
          title: "HTML inserido sem sanitização (dangerouslySetInnerHTML)",
          fix: "Sanitize com DOMPurify antes de inserir ou renderize como texto.",
        },
        {
          re: /\.innerHTML\s*=\s*(?!["'`]\s*["'`])/g,
          severity: "media",
          title: "innerHTML recebendo valor dinâmico",
          fix: "Use textContent ou sanitize o HTML (risco de XSS).",
        },
        {
          re: /\b(exec|execSync|spawn)\s*\(\s*`[^`]*\$\{/g,
          severity: "alta",
          title: "Comando de sistema montado com variável",
          fix: "Use execFile/spawn com lista de argumentos e valide a entrada (risco de injeção de comando).",
        },
        {
          re: /(query|execute|raw|sql)\s*\(\s*[`"'](?:SELECT|INSERT|UPDATE|DELETE)[^`"']*(\$\{|["']\s*\+)/gi,
          severity: "alta",
          title: "SQL montado concatenando texto",
          fix: "Use parâmetros ($1, ?) ou o query builder; nunca junte texto do usuário no SQL.",
        },
        {
          re: /rejectUnauthorized\s*:\s*false|verify\s*=\s*False|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/g,
          severity: "media",
          title: "Verificação de certificado TLS desligada",
          fix: "Mantenha a verificação de certificado ligada em produção.",
        },
        {
          re: /Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*["'][\s\S]{0,200}Access-Control-Allow-Credentials["']?\s*[:,]\s*["']?true/g,
          severity: "alta",
          title: "CORS aberto para qualquer site com credenciais",
          fix: "Com credenciais, liste as origens permitidas em vez de *.",
        },
        {
          re: /\bMath\.random\(\)[\s\S]{0,40}(token|senha|password|secret|otp|codigo)/gi,
          severity: "media",
          title: "Token/senha gerado com Math.random",
          fix: "Use crypto.getRandomValues / crypto.randomUUID para valores secretos.",
        },
        {
          re: /jwt\.decode\s*\(/g,
          severity: "baixa",
          title: "JWT lido sem verificar assinatura (jwt.decode)",
          fix: "Para autenticar, use jwt.verify com a chave; decode não confere a assinatura.",
        },
      ];
      for (const r of rules) {
        r.re.lastIndex = 0;
        for (const m of content.matchAll(r.re)) {
          add({
            severity: r.severity,
            category: r.cat ?? "codigo",
            title: r.title,
            file: path,
            line: lineOf(content, m.index ?? 0),
            evidence: snippet(content, m.index ?? 0),
            fix: r.fix,
          });
        }
      }
      // service_role no front-end
      if (
        !isServerPath(path) &&
        /SUPABASE_SERVICE_ROLE|service_role/i.test(content) &&
        /createClient\s*\(/.test(content)
      ) {
        const i = content.search(/SUPABASE_SERVICE_ROLE|service_role/i);
        add({
          severity: "critica",
          category: "configuracao",
          title: "Cliente Supabase com service_role fora do servidor",
          file: path,
          line: lineOf(content, i),
          evidence: snippet(content, i),
          fix: "No navegador use só a chave publishable/anon; a service_role fica em código de servidor.",
        });
      }
    }

    // SQL: tabela criada sem RLS na mesma migração
    if (/\.sql$/i.test(base)) {
      for (const m of content.matchAll(
        /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z0-9_]+)"?/gi,
      )) {
        const table = m[1];
        const rls = new RegExp(
          `alter\\s+table\\s+(?:public\\.)?"?${table}"?\\s+enable\\s+row\\s+level\\s+security`,
          "i",
        );
        if (!rls.test(content) && !files.some((f) => /\.sql$/i.test(f.path) && rls.test(f.content)))
          add({
            severity: "alta",
            category: "configuracao",
            title: `Tabela ${table} sem RLS`,
            file: path,
            line: lineOf(content, m.index ?? 0),
            evidence: snippet(content, m.index ?? 0),
            fix: `Ative o RLS (ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY) e crie políticas de acesso.`,
          });
      }
      for (const m of content.matchAll(/create\s+policy[\s\S]{0,300}?using\s*\(\s*true\s*\)/gi))
        add({
          severity: "media",
          category: "configuracao",
          title: "Política RLS liberando tudo (USING true)",
          file: path,
          line: lineOf(content, m.index ?? 0),
          evidence: snippet(content, m.index ?? 0),
          fix: "Restrinja a política ao dono do registro (auth.uid()) ou a um papel.",
        });
    }
  }
  return out;
}

/** Lista as dependências com versão exata (lockfile tem prioridade sobre o package.json). */
export function extractDependencies(files: ProjectFile[]): Dependency[] {
  const deps = new Map<string, Dependency>();
  const put = (d: Dependency) => {
    const k = `${d.ecosystem}|${d.name}`;
    if (!deps.has(k) || /^\d/.test(d.version)) deps.set(k, d);
  };
  for (const f of files) {
    const base = f.path.split("/").pop() ?? "";
    if (SKIP_DIR.test(f.path)) continue;
    try {
      if (base === "package-lock.json") {
        const j = JSON.parse(f.content);
        for (const [k, v] of Object.entries<any>(j.packages ?? {})) {
          if (!k || !v?.version) continue;
          const name = k.replace(/^.*node_modules\//, "");
          if (k.split("node_modules/").length > 2) continue; // só diretas e de primeiro nível
          put({ ecosystem: "npm", name, version: v.version, file: f.path });
        }
      } else if (base === "package.json") {
        const j = JSON.parse(f.content);
        for (const [name, ver] of Object.entries<string>({
          ...j.dependencies,
          ...j.devDependencies,
        })) {
          const v = String(ver).replace(/^[\^~>=<\s]+/, "");
          if (/^\d+\.\d+/.test(v)) put({ ecosystem: "npm", name, version: v, file: f.path });
        }
      } else if (/^requirements.*\.txt$/i.test(base)) {
        for (const line of f.content.split("\n")) {
          const m = line.trim().match(/^([A-Za-z0-9_.-]+)\s*==\s*([0-9][^\s;#]*)/);
          if (m) put({ ecosystem: "PyPI", name: m[1], version: m[2], file: f.path });
        }
      }
    } catch {
      /* arquivo inválido: ignora */
    }
  }
  return [...deps.values()].slice(0, 800);
}

/** Arquivos mais sensíveis para a revisão por IA (login, API, banco, upload). */
export function pickFilesForAi(files: ProjectFile[], max = 8, budget = 48_000): ProjectFile[] {
  const score = (p: string, c: string) => {
    let s = 0;
    if (/auth|login|session|middleware|token|password|senha/i.test(p)) s += 5;
    if (/(^|\/)(api|routes\/api|server|functions)\/|\.server\./i.test(p)) s += 4;
    if (/upload|webhook|payment|admin|role|permission/i.test(p)) s += 4;
    if (/\.sql$/i.test(p)) s += 3;
    if (/fetch\(|createServerFn|req\.body|request\.json|formData/i.test(c)) s += 2;
    if (/\.test\.|\.spec\.|\.d\.ts$|\.md$|\.json$|\.css$/i.test(p)) s -= 10;
    return s;
  };
  const ranked = files
    .filter((f) => /\.(m?[jt]sx?|sql|py|php|go|rb)$/i.test(f.path) && !SKIP_DIR.test(f.path))
    .map((f) => ({ f, s: score(f.path, f.content) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  const out: ProjectFile[] = [];
  let used = 0;
  for (const { f } of ranked) {
    if (out.length >= max) break;
    const content = f.content.slice(0, 9_000);
    if (used + content.length > budget) continue;
    used += content.length;
    out.push({ path: f.path, content });
  }
  return out;
}

export function summarize(findings: Finding[]) {
  const counts: Record<Severity, number> = { critica: 0, alta: 0, media: 0, baixa: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

/** Compara com a auditoria anterior: o que foi corrigido e o que é novo. */
export function compareAudits(previous: Finding[], current: Finding[]) {
  const fp = (f: Finding) => `${f.category}|${f.title}|${f.file}`;
  const prev = new Set(previous.map(fp));
  const cur = new Set(current.map(fp));
  return {
    fixed: previous.filter((f) => !cur.has(fp(f))),
    added: current.filter((f) => !prev.has(fp(f))),
    remaining: current.filter((f) => prev.has(fp(f))),
  };
}
