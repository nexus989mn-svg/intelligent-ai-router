// V42 — máquina do GitHub de cada membro: o projeto do membro roda no repositório DELE, com a chave DELE.
// O repositório só recebe 1 arquivo (o workflow). O motor (tools/nexus-build) é baixado da Nexus a cada
// construção, autenticado pelo token daquele projeto, então está sempre atualizado.

export type GithubTarget = { token: string; repo: string };

export async function memberGithub(db: any, userId: string): Promise<GithubTarget | "admin" | "missing"> {
  const { data: roles } = await db.from("user_roles").select("role").eq("user_id", userId);
  if (((roles ?? []) as any[]).some((r) => r.role === "admin")) return "admin";
  const { data: m } = await db.from("nexus_members").select("github_repo, active").eq("user_id", userId).maybeSingle();
  if (!m?.active || !m.github_repo) return "missing";
  const { data: sec } = await db.from("nexus_user_secrets").select("cipher").eq("user_id", userId).eq("kind", "github").eq("slug", "motor").maybeSingle();
  if (!sec?.cipher) return "missing";
  const { open, bindOf } = await import("./vault.server");
  try {
    return { token: await open(sec.cipher, bindOf(userId, "github", "motor")), repo: m.github_repo };
  } catch {
    return "missing";
  }
}

export const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

/** Workflow que vai para o repositório do membro (sem segredo nenhum). */
export function memberWorkflow(nexusUrl: string) {
  const url = nexusUrl.replace(/\/$/, "");
  return `# Máquina da Nexus IA (Criar projeto). Instalado pela Nexus; não precisa mexer.
# Sem segredo no GitHub: a Nexus manda um token que só vale para cada projeto.
name: Nexus Projeto
on:
  workflow_dispatch:
    inputs:
      job_id:
        description: Projeto da Nexus
        required: true
      job_token:
        description: Token do pedido (só vale para este projeto)
        required: true
permissions:
  contents: read
concurrency:
  group: nexus-build-\${{ inputs.job_id }}
jobs:
  projeto:
    runs-on: ubuntu-latest
    timeout-minutes: 90
    steps:
      - name: Esconder o token nos logs
        run: echo "::add-mask::\${{ inputs.job_token }}"
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Baixar o motor da Nexus
        env:
          JOB_TOKEN: \${{ inputs.job_token }}
          JOB_ID: \${{ inputs.job_id }}
        run: |
          curl -sf "${url}/api/public/film/motor?id=$JOB_ID" -H "Authorization: Bearer $JOB_TOKEN" -o motor.json
          node -e "const fs=require('fs'),p=require('path');const m=JSON.parse(fs.readFileSync('motor.json','utf8'));for(const [f,c] of Object.entries(m.files)){const d=p.resolve(f);if(!d.startsWith(process.cwd()+p.sep))throw new Error('caminho inválido: '+f);fs.mkdirSync(p.dirname(d),{recursive:true});fs.writeFileSync(d,c)}console.log(Object.keys(m.files).length+' arquivos do motor')"
      - name: Ferramentas (navegador para os prints e tsx para a auditoria)
        working-directory: tools/nexus-build
        run: |
          npm install --no-audit --no-fund
          node node_modules/playwright-core/cli.js install --with-deps chromium-headless-shell
      - name: Construir
        env:
          JOB_TOKEN: \${{ inputs.job_token }}
          JOB_ID: \${{ inputs.job_id }}
          NEXUS_URL: ${url}
        run: node tools/nexus-build/build.mjs
      - name: Avisar a Nexus se algo falhou antes do fim
        if: failure()
        env:
          JOB_TOKEN: \${{ inputs.job_token }}
          JOB_ID: \${{ inputs.job_id }}
        run: |
          curl -s -X POST "${url}/api/public/film/job?id=$JOB_ID" \\
            -H "Authorization: Bearer $JOB_TOKEN" -H "Content-Type: application/json" \\
            -d "{\\"stage\\":\\"falhou\\",\\"error\\":\\"A máquina do GitHub falhou no preparo. Veja GitHub → Actions → Nexus Projeto (execução \${{ github.run_id }}).\\"}" || true
`;
}

const gh = (token: string, path: string, init: RequestInit = {}) =>
  fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "nexus-ia", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers ?? {}) },
  });

/** Confere a chave e o repositório e instala o workflow. Cada passo devolve o que falta, em português. */
export async function installMotor(token: string, repo: string, nexusUrl: string) {
  const steps: { ok: boolean; text: string }[] = [];
  const who = await gh(token, "/user");
  if (!who.ok) return { ok: false, steps: [{ ok: false, text: "A chave do GitHub não funcionou (confira se colou inteira e se não expirou)." }] };
  const login = ((await who.json()) as any).login as string;
  steps.push({ ok: true, text: `Chave aceita (conta ${login}).` });
  const r = await gh(token, `/repos/${repo}`);
  if (!r.ok) return { ok: false, steps: [...steps, { ok: false, text: `Não achei o repositório ${repo} com essa chave. Confira o nome e se a chave tem acesso a ele.` }] };
  const info = (await r.json()) as any;
  if (!info.private) steps.push({ ok: true, text: "Atenção: o repositório é público. Recomendo deixar privado (Settings → Danger Zone → Change visibility)." });
  else steps.push({ ok: true, text: "Repositório privado encontrado." });
  const path = ".github/workflows/nexus-build.yml";
  const cur = await gh(token, `/repos/${repo}/contents/${path}`);
  const sha = cur.ok ? ((await cur.json()) as any).sha : undefined;
  const content = btoa(unescape(encodeURIComponent(memberWorkflow(nexusUrl))));
  const put = await gh(token, `/repos/${repo}/contents/${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Nexus: máquina de construção", content, ...(sha ? { sha } : {}) }),
  });
  if (!put.ok) {
    const why = put.status === 403 || put.status === 404 ? "a chave precisa das permissões Contents (ler e escrever) e Workflows (ler e escrever) neste repositório" : `GitHub respondeu ${put.status}`;
    return { ok: false, steps: [...steps, { ok: false, text: `Não consegui instalar a máquina: ${why}.` }] };
  }
  steps.push({ ok: true, text: "Máquina da Nexus instalada no repositório." });
  const act = await gh(token, `/repos/${repo}/actions/workflows`);
  if (!act.ok) steps.push({ ok: false, text: "A chave precisa também da permissão Actions (ler e escrever) para a Nexus iniciar as construções." });
  else steps.push({ ok: true, text: "Permissão para iniciar construções confirmada." });
  return { ok: steps.every((s) => s.ok || s.text.startsWith("Atenção")), steps, login };
}

/** Arquivos do motor (empacotados no servidor da Nexus na hora do build). */
export async function motorFiles(): Promise<Record<string, string>> {
  const tools = import.meta.glob(
    [
      "/tools/nexus-build/**/*",
      "/tools/nexus-build/**/.gitignore",
      "/tools/nexus-build/**/.gitkeep",
      "/tools/nexus-build/**/.env.example",
      "!/tools/nexus-build/**/node_modules/**",
      "!/tools/nexus-build/**/dist/**",
      "!/tools/nexus-build/**/*.test.mjs",
      "!/tools/nexus-build/**/package-lock.json",
    ],
    { query: "?raw", import: "default" },
  );
  const sec = import.meta.glob(["/src/lib/nexus/security-lab/*.ts", "!/src/lib/nexus/security-lab/*.test.ts"], { query: "?raw", import: "default" });
  // o glob ignora arquivos que começam com ponto: estes vão um a um
  const dot: Record<string, () => Promise<unknown>> = {
    "/tools/nexus-build/templates/landing/.gitignore": () => import("/tools/nexus-build/templates/landing/.gitignore?raw").then((m) => m.default),
    "/tools/nexus-build/templates/sistema/.gitignore": () => import("/tools/nexus-build/templates/sistema/.gitignore?raw").then((m) => m.default),
    "/tools/nexus-build/templates/livre/.gitignore": () => import("/tools/nexus-build/templates/livre/.gitignore?raw").then((m) => m.default),
    "/tools/nexus-build/templates/sistema/.env.example": () => import("/tools/nexus-build/templates/sistema/.env.example?raw").then((m) => m.default),
    "/tools/nexus-build/templates/landing/public/.gitkeep": async () => "",
    "/tools/nexus-build/templates/sistema/public/.gitkeep": async () => "",
    "/tools/nexus-build/templates/livre/public/.gitkeep": async () => "",
    // a auditoria importa src/lib/nexus/security-lab como módulo: a raiz precisa dizer "type: module"
    "/package.json": async () => JSON.stringify({ name: "nexus-motor", private: true, type: "module" }, null, 2),
  };
  const out: Record<string, string> = {};
  for (const [k, load] of Object.entries({ ...tools, ...sec, ...dot })) out[k.replace(/^\//, "")] = String(await (load as () => Promise<unknown>)());
  return out;
}
