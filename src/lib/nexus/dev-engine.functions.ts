// Motor de desenvolvimento: arquitetura, revisão, correção de bugs, testes, documentação,
// dependências e pull request. Usa só a fila GRATUITA (especialidades Programação/Raciocínio).
// Nenhum código do projeto é executado aqui.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const FileZ = z.object({ path: z.string().min(1).max(400), content: z.string().max(60_000) });

function numbered(files: { path: string; content: string }[]) {
  return files
    .map(
      (f) =>
        `=== ${f.path} ===\n${f.content
          .split("\n")
          .map((l, i) => `${i + 1}: ${l}`)
          .join("\n")}`,
    )
    .join("\n\n");
}

async function ask(
  system: string,
  user: string,
  specialty: "code" | "reasoning",
  maxTokens = 3000,
) {
  const admin = await db();
  const { runGateway } = await import("./gateway");
  const r = await runGateway(
    admin,
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user.slice(0, 90_000) },
      ],
      temperature: 0.15,
      max_tokens: maxTokens,
    },
    { specialty },
  );
  if (!r.ok) throw new Error(`Nenhum modelo respondeu agora: ${r.error}`);
  return { text: r.text, model: `${r.provider_slug} · ${r.model}` };
}

function jsonFrom(text: string): any {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  const raw = fenced ?? text.match(/\{[\s\S]*\}/)?.[0];
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Explica a arquitetura a partir do mapa (sem mandar o código todo). */
export const devExplainInput = z.object({ map: z.string().max(8000), files: z.array(FileZ).max(4) });

export async function devExplainCore(data: z.infer<typeof devExplainInput>, userId: string | null = null) {
  const r = await ask(
    `Você é arquiteto de software. Explique em português, em Markdown curto:
1) O que o projeto faz e como está organizado (camadas, pastas, fluxo de dados).
2) Pontos fortes.
3) Riscos e dívidas técnicas (com o arquivo quando souber).
4) 5 melhorias priorizadas, cada uma com o porquê.
Não invente arquivos que não aparecem no mapa.`,
    `${data.map}\n\nArquivos-chave:\n${numbered(data.files)}`,
    "reasoning",
    2200,
  );
  return { markdown: r.text, model: r.model };
}

export const devExplain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => devExplainInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return devExplainCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Revisão de código: bugs, qualidade, performance e segurança. */
export const devReviewInput = z
      .object({ files: z.array(FileZ).min(1).max(6), focus: z.string().max(400).default("") });

export async function devReviewCore(data: z.infer<typeof devReviewInput>, userId: string | null = null) {
  const r = await ask(
    `Você é revisor de código sênior. Revise SÓ os arquivos recebidos.
Procure bugs reais, problemas de tipos, código morto, duplicação, performance (renderizações,
loops, consultas N+1), acessibilidade e segurança. Cite arquivo e linha existentes.
Responda APENAS JSON: {"findings":[{"severity":"alta|media|baixa","type":"bug|qualidade|performance|seguranca|acessibilidade","title":"...","file":"...","line":1,"fix":"..."}],"summary":"2 frases"}`,
    `${data.focus ? `Foco pedido: ${data.focus}\n\n` : ""}${numbered(data.files)}`,
    "code",
    2500,
  );
  const j = jsonFrom(r.text);
  const known = new Set(data.files.map((f) => f.path));
  const findings = (Array.isArray(j?.findings) ? j.findings : [])
    .filter((f: any) => known.has(String(f?.file)))
    .slice(0, 40)
    .map((f: any) => ({
      severity: ["alta", "media", "baixa"].includes(f.severity) ? f.severity : "baixa",
      type: String(f.type ?? "qualidade").slice(0, 20),
      title: String(f.title ?? "").slice(0, 200),
      file: String(f.file),
      line: Number.isFinite(Number(f.line)) ? Number(f.line) : null,
      fix: String(f.fix ?? "").slice(0, 500),
    }));
  return {
    findings,
    summary: String(j?.summary ?? "").slice(0, 400),
    model: r.model,
    raw: j ? null : r.text.slice(0, 3000),
  };
}

export const devReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => devReviewInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return devReviewCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Correção de bug: devolve os arquivos corrigidos inteiros (só os que mudam). */
export const devFixInput = z
      .object({
        problem: z.string().min(5).max(4000),
        log: z.string().max(12_000).default(""),
        files: z.array(FileZ).min(1).max(5),
      });

export async function devFixCore(data: z.infer<typeof devFixInput>, userId: string | null = null) {
  const r = await ask(
    `Você corrige bugs com a menor mudança possível, sem reescrever o que funciona e sem
remover funcionalidades. Use só os arquivos recebidos. Se faltar informação, diga o que falta.
Responda APENAS JSON:
{"diagnosis":"causa provável em 2-4 frases","changes":[{"path":"caminho exato recebido","content":"arquivo COMPLETO já corrigido","why":"o que mudou"}],"howToTest":"como conferir"}
Se não tiver certeza, devolva "changes": [] e explique no diagnosis.`,
    `Problema: ${data.problem}\n\n${data.log ? `Log/erro:\n${data.log}\n\n` : ""}${numbered(data.files)}`,
    "code",
    7000,
  );
  const j = jsonFrom(r.text);
  if (!j) return { diagnosis: r.text.slice(0, 2000), changes: [], howToTest: "", model: r.model };
  const byPath = new Map(data.files.map((f) => [f.path, f.content]));
  const changes = (Array.isArray(j.changes) ? j.changes : [])
    .filter((c: any) => byPath.has(String(c?.path)) && typeof c?.content === "string")
    // descarta "correções" que apagam quase o arquivo todo (resposta cortada da IA)
    .filter((c: any) => c.content.length > byPath.get(c.path)!.length * 0.5)
    .filter((c: any) => c.content !== byPath.get(c.path))
    .map((c: any) => ({
      path: String(c.path),
      content: String(c.content),
      why: String(c.why ?? "").slice(0, 400),
    }));
  return {
    diagnosis: String(j.diagnosis ?? "").slice(0, 2000),
    changes,
    howToTest: String(j.howToTest ?? "").slice(0, 800),
    model: r.model,
  };
}

export const devFix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => devFixInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return devFixCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Gera um arquivo de testes para um arquivo do projeto. */
export const devTestsInput = z
      .object({
        file: FileZ,
        framework: z.enum(["vitest", "jest", "pytest"]).nullable(),
        testPath: z.string().max(400),
      });

export async function devTestsCore(data: z.infer<typeof devTestsInput>, userId: string | null = null) {
  const fw = data.framework ?? (data.file.path.endsWith(".py") ? "pytest" : "vitest");
  const r = await ask(
    `Escreva testes automatizados ${fw} para o arquivo recebido. Teste comportamento real
(casos normais, limites e erros), sem chamar rede nem banco de verdade (use mocks).
Importe pelo caminho relativo correto a partir de ${data.testPath}.
Responda SÓ com o código do arquivo de teste, sem explicação.`,
    numbered([data.file]),
    "code",
    4000,
  );
  const code = /```[a-z]*\n([\s\S]*?)```/i.exec(r.text)?.[1] ?? r.text;
  return { path: data.testPath, content: code.trim() + "\n", model: r.model, framework: fw };
}

export const devTests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => devTestsInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return devTestsCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Gera o README a partir do mapa e dos arquivos principais. */
export const devDocsInput = z.object({ map: z.string().max(8000), files: z.array(FileZ).max(4) });

export async function devDocsCore(data: z.infer<typeof devDocsInput>, userId: string | null = null) {
  const r = await ask(
    `Escreva um README.md em português para o projeto: o que é, tecnologias, como instalar e
rodar (use os scripts reais), variáveis de ambiente que aparecem no código (só os nomes, nunca
valores), estrutura de pastas e como contribuir. Não invente comandos nem funcionalidades.
Responda só com o Markdown.`,
    `${data.map}\n\n${numbered(data.files)}`,
    "code",
    3000,
  );
  const md = /```(?:markdown|md)?\n([\s\S]*?)```$/i.exec(r.text.trim())?.[1] ?? r.text;
  return { markdown: md.trim() + "\n", model: r.model };
}

export const devDocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => devDocsInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return devDocsCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Dependências desatualizadas (registro público do npm). */
export const devOutdatedInput = z
      .object({
        deps: z
          .array(z.object({ name: z.string().max(214), version: z.string().max(64) }))
          .max(150),
      });

export async function devOutdatedCore(data: z.infer<typeof devOutdatedInput>, userId: string | null = null) {
  const { compareVersions } = await import("./dev-engine/versions");
  const out: {
    name: string;
    current: string;
    latest: string;
    jump: "major" | "minor" | "patch";
  }[] = [];
  const queue = [...data.deps];
  const worker = async () => {
    for (let d = queue.shift(); d; d = queue.shift()) {
      try {
        const r = await fetch(
          `https://registry.npmjs.org/${encodeURIComponent(d.name).replace("%40", "@")}/latest`,
        );
        if (!r.ok) continue;
        const j: any = await r.json();
        const jump = compareVersions(d.version, String(j.version ?? ""));
        if (jump) out.push({ name: d.name, current: d.version, latest: j.version, jump });
      } catch {
        /* ignora */
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const rank = { major: 0, minor: 1, patch: 2 };
  return {
    outdated: out.sort((a, b) => rank[a.jump] - rank[b.jump] || a.name.localeCompare(b.name)),
  };
}

export const devOutdated = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => devOutdatedInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return devOutdatedCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Abre um pull request com as correções (precisa de GITHUB_TOKEN com permissão de escrita). */
export const devOpenPr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
        title: z.string().min(3).max(200),
        body: z.string().max(8000),
        changes: z.array(FileZ).min(1).max(10),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const token = process.env.GITHUB_TOKEN?.trim();
    if (!token)
      throw new Error("Cadastre o secret GITHUB_TOKEN (com permissão de escrita no repositório).");
    const gh = async (path: string, init?: RequestInit) => {
      const r = await fetch(`https://api.github.com/repos/${data.repo}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "nexus-dev-engine",
          "Content-Type": "application/json",
        },
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`GitHub ${r.status}: ${j?.message ?? "erro"}`);
      return j;
    };
    const repo = await gh("");
    const base = repo.default_branch as string;
    const ref = await gh(`/git/ref/heads/${base}`);
    const baseSha = ref.object.sha as string;
    const baseCommit = await gh(`/git/commits/${baseSha}`);
    const tree = await gh("/git/trees", {
      method: "POST",
      body: JSON.stringify({
        base_tree: baseCommit.tree.sha,
        tree: data.changes.map((c) => ({
          path: c.path,
          mode: "100644",
          type: "blob",
          content: c.content,
        })),
      }),
    });
    const commit = await gh("/git/commits", {
      method: "POST",
      body: JSON.stringify({ message: data.title, tree: tree.sha, parents: [baseSha] }),
    });
    const branch = `nexus/correcao-${Date.now().toString(36)}`;
    await gh("/git/refs", {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
    });
    const pr = await gh("/pulls", {
      method: "POST",
      body: JSON.stringify({ title: data.title, head: branch, base, body: data.body }),
    });
    return { url: pr.html_url as string, branch };
  });
