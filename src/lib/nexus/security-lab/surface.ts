// Security Lab — mapa da superfície de ataque (puro, roda no navegador e nos testes).
// Acha toda rota/endpoint do projeto (várias linguagens), vê se tem login, validação e limite de
// tentativas, e lista as barreiras de defesa que existem ou faltam. Rotas suspeitas saem como
// "a confirmar": a varredura profunda testa o site publicado e confirma ou derruba cada uma.
import type { Finding, ProjectFile, Severity } from "./scan";

export interface RouteInfo {
  methods: string[];
  path: string;
  file: string;
  line: number;
  framework: string;
  auth: boolean;
  validation: boolean;
  rateLimit: boolean;
  /** confere assinatura/segredo (webhooks) */
  signed: boolean;
  /** lê dados enviados (corpo, formulário) */
  readsBody: boolean;
  /** rota recebe dados de fora sem login (webhook, formulário público) */
  kind: "api" | "webhook" | "auth" | "upload" | "admin" | "page";
}

const SKIP = /(^|\/)(node_modules|\.git|dist|build|\.next|\.output|vendor|coverage|__pycache__|\.venv|venv)\//;
const TEST = /\.(test|spec)\.|(^|\/)(tests?|__tests__|e2e)\//i;

const AUTH_RE =
  /\b401\b|HttpError\(\s*40[13]|status\s*:\s*40[13]|Unauthorized|Forbidden|cookies\(\)\.get|getToken|requireAuth|requireAdmin|requireUser|requireSupabaseAuth|getUser\(|getSession|auth\(\)|currentUser|getServerSession|withAuth|isAuthenticated|verify(Token|Jwt|Session|Signature)?\s*\(|jwt\.verify|jose|authorization|Bearer|x-api-key|apiKey|api_key|timingSafeEqual|login_required|@login_required|Depends\(\s*(get_current|auth|verify)|IsAuthenticated|permission_classes|->middleware\(\s*['"]auth|authenticate\s*\(|@PreAuthorize|@Secured|ensureAdmin|session\.user|req\.user|request\.user|ctx\.state\.user|middleware\s*:\s*\[/i;
const VALID_RE =
  /z\.object|z\.string|zod|yup|joi\b|valibot|superstruct|class-validator|safeParse|\.parse\(|pydantic|BaseModel|Schema\(|validate\(|validator|\$request->validate|@Valid|binding:"required"|express-validator/i;
const RATE_RE = /rateLimit|ratelimit|rate_limit|throttle|limiter|slowDown|Ratelimit|@limiter|RateLimiter|Throttle\b|429/i;
const WEBHOOK_RE = /webhook|hook|callback|stripe|evolution|whatsapp|mercadopago|pix|asaas|pagarme|github-event/i;
const SIGNATURE_RE =
  /signature|hmac|createHmac|x-hub-signature|stripe-signature|constructEvent|verify(Webhook|Signature)|timingSafeEqual|webhook_secret|WEBHOOK_SECRET|secret\s*[!=]==?|token\s*[!=]==?|apikey/i;

const lineOf = (c: string, i: number) => c.slice(0, i).split("\n").length;

function kindOf(path: string, body: string): RouteInfo["kind"] {
  if (WEBHOOK_RE.test(path)) return "webhook";
  if (/login|signin|signup|register|\/auth\b|password|senha|recover|reset-?password|otp/i.test(path)) return "auth";
  if (/admin|dashboard|painel|manage/i.test(path)) return "admin";
  if (/upload/i.test(path) || /formData\(|multer|UploadFile|request\.files|\$request->file|FileHeader/.test(body)) return "upload";
  return "api";
}

/** Corpo de uma função exportada (até fechar as chaves), para seguir helpers como me()/requireUser(). */
function functionBody(content: string, name: string): string | null {
  const re = new RegExp(
    `(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\s*\\(|(?:export\\s+)?const\\s+${name}\\s*=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[a-zA-Z_]\\w*)\\s*(?::[^=]*)?=>|def\\s+${name}\\s*\\(`,
  );
  const m = re.exec(content);
  if (!m) return null;
  const start = m.index;
  const open = content.indexOf("{", start + m[0].length - 1);
  if (open === -1 || open - start > 400) return content.slice(start, start + 3000); // python / arrow sem chaves
  let depth = 0;
  for (let i = open; i < content.length && i - start < 8000; i++) {
    if (content[i] === "{") depth++;
    else if (content[i] === "}" && --depth === 0) return content.slice(start, i + 1);
  }
  return content.slice(start, start + 8000);
}

/** Resolve o arquivo de um import (alias @/ → src/, caminhos relativos). */
function resolveImport(from: string, spec: string, byPath: Map<string, ProjectFile>): ProjectFile | null {
  let base: string;
  if (spec.startsWith("@/") || spec.startsWith("~/")) base = `src/${spec.slice(2)}`;
  else if (spec.startsWith(".")) {
    const parts = from.split("/").slice(0, -1);
    for (const seg of spec.split("/")) {
      if (seg === "..") parts.pop();
      else if (seg !== ".") parts.push(seg);
    }
    base = parts.join("/");
  } else return null;
  for (const ext of ["", ".ts", ".tsx", ".js", ".mjs", ".jsx", "/index.ts", "/index.js", ".py"]) {
    const hit = byPath.get(base + ext) ?? [...byPath.values()].find((f) => f.path.endsWith(`/${base}${ext}`) || f.path === `${base}${ext}`);
    if (hit) return hit;
  }
  return null;
}

/** Junta ao trecho da rota o corpo das funções do projeto que ela chama (2 níveis). */
function expandCalls(file: ProjectFile, body: string, byPath: Map<string, ProjectFile>, depth = 2): string {
  if (depth <= 0) return body;
  const imports = new Map<string, ProjectFile>();
  for (const m of file.content.matchAll(
    /(?:import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'])|(?:const\s*\{([^}]+)\}\s*=\s*await\s+import\(\s*["']([^"']+)["']\s*\))/g,
  )) {
    m[1] ??= m[3];
    m[2] ??= m[4];
    const target = resolveImport(file.path, m[2]!, byPath);
    if (!target) continue;
    for (const n of m[1]!.split(",")) {
      const name = n.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, "");
      if (name && /^\w+$/.test(name)) imports.set(name, target);
    }
  }
  let extra = "";
  const called = new Set([...body.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)].map((m) => m[1]!));
  for (const name of called) {
    const target = imports.get(name) ?? (functionBody(file.content, name) ? file : null);
    if (!target) continue;
    const fb = functionBody(target.content, name);
    if (fb && !body.includes(fb)) extra += `\n${expandCalls(target, fb, byPath, depth - 1)}`;
    if (extra.length > 30_000) break;
  }
  return body + extra;
}

/** Todas as rotas que recebem pedidos de fora. */
export function routeInventory(files: ProjectFile[]): RouteInfo[] {
  const out: RouteInfo[] = [];
  const byPath = new Map(files.map((f) => [f.path, f]));
  let current: ProjectFile | null = null;
  const push = (r: Omit<RouteInfo, "auth" | "validation" | "rateLimit" | "kind" | "signed" | "readsBody">, raw: string, global: GlobalSignals) => {
    const body = current ? expandCalls(current, raw, byPath) : raw;
    out.push({
      ...r,
      readsBody: /request\.json\(|req\.body|\bbody\(|formData\(|request\.form|request\.get_json|\$request->(all|input)|c\.Bind|ShouldBind|@RequestBody|params\.permit|await\s+r\.json\(/.test(body),
      signed: SIGNATURE_RE.test(body),
      auth: AUTH_RE.test(body) || global.authMiddleware,
      validation: VALID_RE.test(body),
      rateLimit: RATE_RE.test(body) || global.rateLimit,
      kind: kindOf(r.path, body),
    });
  };
  const global = globalSignals(files);
  for (const f of files) {
    if (SKIP.test(f.path) || TEST.test(f.path)) continue;
    current = f;
    const c = f.content;
    const p = f.path;
    // Next.js app router: app/**/route.ts
    let m = /(^|\/)app\/(.*)\/route\.(m?[jt]sx?)$/.exec(p);
    if (m) {
      const methods = [...c.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((x) => x[1]!);
      if (methods.length)
        push({ methods, path: `/${m[2]!.replace(/\([^)]*\)\//g, "")}`, file: p, line: 1, framework: "Next.js" }, c, global);
      continue;
    }
    // Next.js pages/api
    m = /(^|\/)pages\/api\/(.*)\.(m?[jt]sx?)$/.exec(p);
    if (m) {
      push({ methods: ["ANY"], path: `/api/${m[2]!.replace(/\/index$/, "")}`, file: p, line: 1, framework: "Next.js" }, c, global);
      continue;
    }
    // Supabase edge functions
    m = /(^|\/)supabase\/functions\/([^/]+)\/index\.[jt]s$/.exec(p);
    if (m) {
      push({ methods: ["ANY"], path: `/functions/v1/${m[2]}`, file: p, line: 1, framework: "Supabase Edge" }, c, global);
      continue;
    }
    if (!/\.(m?[jt]sx?|py|php|go|rb|java|kt|cs)$/i.test(p)) continue;
    // TanStack Start / server routes
    for (const x of c.matchAll(/createFileRoute\(\s*["'`](\/[^"'`]*)["'`]\s*\)/g)) {
      const methods = [...c.matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\s*:\s*async/g)].map((y) => y[1]!);
      if (methods.length) push({ methods, path: x[1]!, file: p, line: lineOf(c, x.index ?? 0), framework: "TanStack" }, c, global);
    }
    // Express / Hono / Fastify / Koa / Elysia
    for (const x of c.matchAll(/\b(?:app|router|server|api|route|r|hono)\.(get|post|put|patch|delete|all)\(\s*["'`](\/[^"'`]*)["'`]/gi))
      push({ methods: [x[1]!.toUpperCase()], path: x[2]!, file: p, line: lineOf(c, x.index ?? 0), framework: "Node" }, handlerBody(c, x.index ?? 0), global);
    // FastAPI / Flask
    for (const x of c.matchAll(/@(?:app|router|bp|blueprint|api)\.(get|post|put|patch|delete|route)\(\s*["'](\/[^"']*)["']/gi))
      push({ methods: [x[1]!.toLowerCase() === "route" ? "ANY" : x[1]!.toUpperCase()], path: x[2]!, file: p, line: lineOf(c, x.index ?? 0), framework: "Python" }, handlerBody(c, x.index ?? 0), global);
    // Django urls.py
    if (/urls\.py$/.test(p))
      for (const x of c.matchAll(/\b(?:re_)?path\(\s*r?["']([^"']*)["']/g))
        push({ methods: ["ANY"], path: `/${x[1]}`, file: p, line: lineOf(c, x.index ?? 0), framework: "Django" }, c, global);
    // Laravel
    for (const x of c.matchAll(/Route::(get|post|put|patch|delete|any)\(\s*["']([^"']*)["']/gi))
      push({ methods: [x[1]!.toUpperCase()], path: `/${x[2]!.replace(/^\//, "")}`, file: p, line: lineOf(c, x.index ?? 0), framework: "Laravel" }, handlerBody(c, x.index ?? 0), global);
    // Go net/http, gin, echo, chi
    for (const x of c.matchAll(/\b(?:http\.HandleFunc|\w+\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete|HandleFunc))\(\s*"(\/[^"]*)"/g))
      push({ methods: [x[1] ? x[1].toUpperCase() : "ANY"], path: x[2]!, file: p, line: lineOf(c, x.index ?? 0), framework: "Go" }, handlerBody(c, x.index ?? 0), global);
    // Spring
    for (const x of c.matchAll(/@(Get|Post|Put|Patch|Delete|Request)Mapping\(\s*(?:value\s*=\s*)?"(\/[^"]*)"/g))
      push({ methods: [x[1] === "Request" ? "ANY" : x[1]!.toUpperCase()], path: x[2]!, file: p, line: lineOf(c, x.index ?? 0), framework: "Spring" }, c, global);
    // Rails routes.rb
    if (/routes\.rb$/.test(p))
      for (const x of c.matchAll(/^\s*(get|post|put|patch|delete)\s+["'](\/?[^"']*)["']/gim))
        push({ methods: [x[1]!.toUpperCase()], path: `/${x[2]!.replace(/^\//, "")}`, file: p, line: lineOf(c, x.index ?? 0), framework: "Rails" }, c, global);
  }
  const seen = new Set<string>();
  return out.filter((r) => {
    const k = `${r.methods.join(",")} ${r.path} ${r.file}`;
    return !seen.has(k) && seen.add(k);
  });
}

/** Trecho do handler (até a próxima rota ou 2.500 caracteres). */
function handlerBody(c: string, i: number) {
  return c.slice(i, i + 2500);
}

interface GlobalSignals {
  authMiddleware: boolean;
  rateLimit: boolean;
}
/** Middleware global que protege tudo (ex.: middleware.ts do Next, app.use(auth)). */
function globalSignals(files: ProjectFile[]): GlobalSignals {
  let authMiddleware = false;
  let rateLimit = false;
  for (const f of files) {
    if (SKIP.test(f.path) || TEST.test(f.path)) continue;
    if (/(^|\/)middleware\.[jt]s$/.test(f.path) && AUTH_RE.test(f.content) && !/matcher/.test(f.content)) authMiddleware = true;
    if (/app\.use\(\s*(auth|requireAuth|passport\.authenticate|jwt)/.test(f.content)) authMiddleware = true;
    if (/app\.use\(\s*(rateLimit|limiter)/.test(f.content)) rateLimit = true;
  }
  return { authMiddleware, rateLimit };
}

/** Achados vindos do mapa de rotas. Todos "a confirmar": o teste no site publicado confirma. */
export function routeFindings(routes: RouteInfo[]): Finding[] {
  const out: Finding[] = [];
  let n = 0;
  const add = (r: RouteInfo, severity: Severity, rule: string, title: string, fix: string) =>
    out.push({
      id: `r${++n}`,
      severity,
      category: "configuracao",
      rule,
      title,
      file: r.file,
      line: r.line,
      evidence: `${r.methods.join(",")} ${r.path} (${r.framework})`,
      fix,
      source: "scanner",
      confirmed: false,
    });
  for (const r of routes) {
    const writes = r.methods.some((m) => ["POST", "PUT", "PATCH", "DELETE", "ANY"].includes(m));
    if (r.kind === "webhook") {
      if (!r.signed && !r.auth)
        add(r, "alta", "webhook-unsigned", "Webhook sem verificação de quem está chamando", "Confira a assinatura (HMAC) ou um segredo no cabeçalho antes de processar; sem isso qualquer um forja eventos (pagamento, mensagem).");
      continue;
    }
    if (r.kind === "admin" && !r.auth)
      add(r, "critica", "admin-open", "Rota de administração sem login", "Exija login e papel de administrador no servidor (não só esconder o botão na tela).");
    else if (writes && !r.auth && r.kind !== "auth")
      add(r, "alta", "route-no-auth", "Rota que altera dados sem login", "Exija sessão/token no servidor e confira se o usuário é dono do registro (evita acesso a dados de outro cliente).");
    if (r.kind === "auth" && !r.rateLimit)
      add(r, "media", "auth-no-ratelimit", "Login/cadastro sem limite de tentativas", "Limite tentativas por IP e por conta (ex.: 5 por minuto) e bloqueie temporariamente; evita adivinhar senha.");
    if (writes && r.readsBody && !r.validation)
      add(r, "media", "route-no-validation", "Rota recebe dados sem validação", "Valide o formato de tudo que chega (zod/pydantic/validate) e rejeite campos extras.");
    if (r.kind === "upload" && !r.validation)
      add(r, "media", "upload-unchecked", "Upload sem checar tipo e tamanho", "Limite tamanho, aceite só os tipos esperados e guarde fora da pasta pública com nome gerado.");
  }
  return out;
}

/** Barreiras de defesa: o que existe e o que falta. */
export interface Defense {
  id: string;
  label: string;
  ok: boolean | null; // null = não se aplica
  how: string;
}
export function defenseChecklist(files: ProjectFile[], routes: RouteInfo[]): Defense[] {
  const code = files.filter((f) => !SKIP.test(f.path) && !TEST.test(f.path));
  const any = (re: RegExp) => code.some((f) => re.test(f.content));
  // só quando o próprio projeto guarda senha (login pronto de Supabase/Clerk/Auth0 já faz o hash)
  const hasPasswords = any(/password_hash|passwordHash|hashPassword|hash_password|password\s*:\s*await\s+\w*hash|bcrypt|argon2|scrypt|createHash\([^)]*\)[\s\S]{0,80}(password|senha)/i);
  const usesCookies = any(/set-cookie|cookies\(\)|res\.cookie\(|setCookie\(|set_cookie|httpOnly/i);
  const forms = routes.some((r) => r.kind === "auth") || any(/<form|onSubmit/);
  const hasWebhooks = routes.some((r) => r.kind === "webhook");
  const sql = code.some((f) => /\.sql$/i.test(f.path));
  return [
    { id: "headers", label: "Cabeçalhos de segurança (CSP, HSTS, anti-iframe, nosniff)", ok: any(/Content-Security-Policy/i) && any(/Strict-Transport-Security/i), how: "Envie CSP, Strict-Transport-Security, X-Frame-Options/frame-ancestors e X-Content-Type-Options: nosniff em todas as respostas." },
    { id: "ratelimit", label: "Limite de tentativas (login e API)", ok: any(RATE_RE), how: "Limite pedidos por IP/conta nas rotas de login, cadastro, recuperação de senha e APIs públicas." },
    { id: "bots", label: "Proteção contra robôs nos formulários públicos", ok: forms ? any(/turnstile|recaptcha|hcaptcha|captcha/i) : null, how: "Use Cloudflare Turnstile (grátis) em login, cadastro e formulários de contato." },
    { id: "validation", label: "Validação de tudo que chega", ok: routes.some((r) => r.readsBody) ? routes.filter((r) => r.readsBody && r.validation).length / routes.filter((r) => r.readsBody).length >= 0.9 : null, how: "Valide corpo, parâmetros e consulta de cada rota com um esquema (zod/pydantic)." },
    { id: "passwords", label: "Senhas com hash forte (bcrypt/argon2/scrypt)", ok: hasPasswords ? any(/bcrypt|argon2|scrypt|pbkdf2/i) && !any(/createHash\(\s*['"](md5|sha1)['"]\)/i) : null, how: "Guarde senha só com bcrypt/argon2 (nunca md5/sha1 ou texto puro)." },
    { id: "cookies", label: "Cookies seguros (HttpOnly, Secure, SameSite)", ok: usesCookies ? any(/httpOnly\s*:\s*true|HttpOnly/i) && any(/sameSite|SameSite/i) : null, how: "Cookie de sessão com HttpOnly, Secure e SameSite=Lax/Strict." },
    { id: "webhooks", label: "Webhooks com assinatura conferida", ok: hasWebhooks ? !routeFindings(routes).some((f) => f.rule === "webhook-unsigned") : null, how: "Confira HMAC/segredo de todo webhook antes de agir." },
    { id: "rls", label: "Isolamento dos dados por cliente no banco (RLS/tenant)", ok: sql ? any(/enable\s+row\s+level\s+security/i) : null, how: "Ative RLS com políticas por dono/empresa em todas as tabelas com dados de cliente." },
    { id: "audit", label: "Registro de auditoria (quem fez o quê)", ok: any(/audit_log|auditLog|audit_logs|activity_log/i), how: "Grave login, alterações de permissão, exclusões e pagamentos numa tabela só de acréscimo." },
    { id: "secrets", label: "Segredos fora do código (.env no .gitignore)", ok: files.some((f) => /(^|\/)\.gitignore$/.test(f.path) && /\.env/.test(f.content)), how: "Coloque .env no .gitignore e use os secrets da hospedagem." },
    { id: "lockfile", label: "Dependências travadas (lockfile)", ok: files.some((f) => /(package-lock\.json|bun\.lockb?|pnpm-lock\.yaml|yarn\.lock|poetry\.lock|requirements\.txt|go\.sum|composer\.lock|Gemfile\.lock)$/.test(f.path)), how: "Commite o lockfile e rode atualização de segurança das dependências todo mês." },
    { id: "mfa", label: "Verificação em 2 etapas para administradores", ok: any(/mfa|2fa|totp|two.?factor|otp/i), how: "Exija 2FA (app autenticador) para contas de administrador." },
    { id: "csrf", label: "Proteção contra CSRF (sessão por cookie)", ok: usesCookies ? any(/csrf|xsrf|sameSite\s*:\s*['"](strict|lax)/i) : null, how: "Com sessão em cookie, use SameSite=Lax/Strict ou token CSRF nos formulários." },
  ];
}
