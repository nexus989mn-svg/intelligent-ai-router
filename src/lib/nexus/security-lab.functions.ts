// Security Lab: auditoria dos PRÓPRIOS projetos do admin. Tudo gratuito:
//  - scanner estático (roda no navegador, ver security-lab/scan.ts);
//  - vulnerabilidades conhecidas das dependências pela base pública OSV (osv.dev);
//  - revisão dos arquivos sensíveis pela fila gratuita de IA (especialidade "Segurança");
//  - pentest com Strix numa máquina do admin (runner), só com autorização explícita.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { Finding, Severity } from "./security-lab/scan";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
const missingTable = (e: any) =>
  Boolean(e) && /schema cache|does not exist|PGRST205|42P01/i.test(`${e.code} ${e.message}`);
const TABLE_MSG = "Falta criar a tabela do Security Lab (rode o SQL da atualização).";

const Dep = z.object({
  ecosystem: z.enum(["npm", "PyPI"]),
  name: z.string().min(1).max(214),
  version: z.string().min(1).max(64),
  file: z.string().max(400),
});

function osvSeverity(v: any): Severity {
  const s = String(v?.database_specific?.severity ?? "").toUpperCase();
  if (s === "CRITICAL") return "critica";
  if (s === "HIGH") return "alta";
  if (s === "MODERATE" || s === "MEDIUM") return "media";
  if (s === "LOW") return "baixa";
  const score = Number(String(v?.severity?.[0]?.score ?? "").match(/(\d+(\.\d+)?)$/)?.[1] ?? NaN);
  if (score >= 9) return "critica";
  if (score >= 7) return "alta";
  if (score >= 4) return "media";
  return "baixa";
}

/** Vulnerabilidades conhecidas das dependências (OSV, gratuito e público). */
export const secCheckDeps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ deps: z.array(Dep).max(800) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    if (!data.deps.length) return { findings: [] as Finding[], checked: 0 };
    const vulnIds = new Map<string, { dep: z.infer<typeof Dep>; ids: string[] }>();
    for (let i = 0; i < data.deps.length; i += 200) {
      const batch = data.deps.slice(i, i + 200);
      const r = await fetch("https://api.osv.dev/v1/querybatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queries: batch.map((d) => ({
            package: { name: d.name, ecosystem: d.ecosystem },
            version: d.version,
          })),
        }),
      });
      if (!r.ok) throw new Error(`OSV respondeu ${r.status}`);
      const j: any = await r.json();
      (j.results ?? []).forEach((res: any, k: number) => {
        const ids = (res?.vulns ?? []).map((v: any) => v.id).filter(Boolean);
        if (ids.length)
          vulnIds.set(`${batch[k].ecosystem}|${batch[k].name}`, { dep: batch[k], ids });
      });
    }
    const findings: Finding[] = [];
    let n = 0;
    let detailBudget = 60;
    for (const { dep, ids } of vulnIds.values()) {
      for (const id of ids.slice(0, 4)) {
        let v: any = null;
        if (detailBudget-- > 0) {
          const r = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`);
          if (r.ok) v = await r.json();
        }
        const fixed = (v?.affected ?? [])
          .flatMap((a: any) => a.ranges ?? [])
          .flatMap((rg: any) => rg.events ?? [])
          .map((e: any) => e.fixed)
          .filter(Boolean)[0];
        findings.push({
          id: `d${++n}`,
          severity: v ? osvSeverity(v) : "media",
          category: "dependencia",
          title: `${dep.name}@${dep.version}: ${String(v?.summary ?? id).slice(0, 140)}`,
          file: dep.file,
          line: null,
          evidence: `${id}${v?.aliases?.length ? ` (${v.aliases.slice(0, 2).join(", ")})` : ""}`,
          fix: fixed
            ? `Atualize ${dep.name} para ${fixed} ou mais novo.`
            : `Veja https://osv.dev/vulnerability/${id} e atualize ${dep.name}.`,
          source: "osv",
          confirmed: true,
        });
      }
    }
    return { findings, checked: data.deps.length };
  });

const SECURITY_SYSTEM = `Você é auditor de segurança de aplicações (estilo revisão de código "unit review").
Revise SOMENTE os arquivos recebidos, procurando falhas reais e exploráveis:
autenticação/autorização ausente ou fraca, IDOR, injeção (SQL, comando, template), XSS,
SSRF, upload inseguro, segredos expostos, CORS, validação de entrada, uso de service_role,
RLS desligado, webhooks sem assinatura, rate limit ausente em rota pública, vazamento de dados.
Regras:
- Pense como um invasor: para cada rota e função que recebe dados de fora, diga como seria o ataque.
- Siga as funções auxiliares: se a rota chama algo como me()/requireUser()/session() que confere login, ela TEM login.
- Não invente: cite arquivo e linha que existem no texto recebido e copie o trecho exato em "evidence".
- Se não tiver certeza, use severidade "baixa" e diga o que precisa ser confirmado.
- Nada de recomendações genéricas sem ligação com o código.
Responda APENAS com JSON: {"findings":[{"severity":"critica|alta|media|baixa","title":"...","file":"...","line":123,"evidence":"trecho curto","fix":"como corrigir"}]}
Sem achados: {"findings":[]}`;

const VERIFY_SYSTEM = `Você é um segundo auditor de segurança, cético. Recebe achados de outra IA e os arquivos.
Para cada achado, confira no código se a falha existe DE VERDADE e é explorável.
Derrube (real=false) o que for: falso positivo, já protegido por outra função, recomendação genérica, ou trecho que não existe.
Ajuste a severidade quando a outra IA exagerou ou subestimou.
Responda APENAS com JSON: {"verdicts":[{"id":"a1","real":true,"severity":"critica|alta|media|baixa","reason":"curto"}]}`;

/** Revisão pela IA gratuita (especialidade "Segurança"). Achados ficam como "não confirmado". */
export const secAiReviewInput = z
      .object({
        files: z
          .array(z.object({ path: z.string().max(400), content: z.string().max(10_000) }))
          .max(10),
      });

export async function secAiReviewCore(data: z.infer<typeof secAiReviewInput>, userId: string | null = null) {
  if (!data.files.length) return { findings: [] as Finding[], model: null, error: null };
  const admin = await db();
  const { runGateway } = await import("./gateway");
  const numbered = data.files
    .map(
      (f) =>
        `=== ${f.path} ===\n${f.content
          .split("\n")
          .map((l, i) => `${i + 1}: ${l}`)
          .join("\n")}`,
    )
    .join("\n\n");
  const r = await runGateway(
    admin,
    {
      messages: [
        { role: "system", content: SECURITY_SYSTEM },
        { role: "user", content: numbered.slice(0, 60_000) },
      ],
      temperature: 0.1,
      max_tokens: 2500,
    },
    { specialty: "security" },
  );
  if (!r.ok) return { findings: [] as Finding[], model: null, error: r.error };
  const { parseAiFindings, applyVerdicts } = await import("./security-lab/ai-findings");
  const found = parseAiFindings(r.text, new Set(data.files.map((f) => f.path)));
  // evidência tem que existir de verdade no arquivo (senão é invenção)
  const real = found.filter((f) => {
    const file = data.files.find((x) => x.path === f.file);
    const ev = f.evidence.replace(/^\d+:\s*/, "").trim().slice(0, 60);
    return !!file && (!ev || file.content.includes(ev));
  });
  if (!real.length) return { findings: [] as Finding[], model: `${r.provider_slug} · ${r.model}`, error: null };
  // segunda IA confere cada achado; o que ela derruba sai do relatório
  const v = await runGateway(
    admin,
    {
      messages: [
        { role: "system", content: VERIFY_SYSTEM },
        {
          role: "user",
          content: `${JSON.stringify(real.map((f) => ({ id: f.id, severity: f.severity, title: f.title, file: f.file, line: f.line, evidence: f.evidence })))}\n\n${numbered.slice(0, 50_000)}`,
        },
      ],
      temperature: 0,
      max_tokens: 1500,
    },
    {
      specialty: "reasoning",
      // segunda opinião de outra família de IA (Gemini no Puter), se houver
      targets: await (await import("./puter-team.server")).puterTargets(admin, "review"),
    },
  );
  const findings = applyVerdicts(real, v.ok ? v.text : "");
  return {
    findings,
    model: `${r.provider_slug} · ${r.model}${v.ok ? ` + conferido por ${v.provider_slug} · ${v.model}` : ""}`,
    error: null,
  };
}

export const secAiReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => secAiReviewInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return secAiReviewCore(data, ((context as any)?.userId as string) ?? null);
  });

/** Baixa o ZIP de um repositório do GitHub (público; privado precisa de GITHUB_TOKEN). */
export const secFetchGithubInput = z.object({ url: z.string().min(5).max(300) });

export async function secFetchGithubCore(data: z.infer<typeof secFetchGithubInput>, userId: string | null = null) {
  const m = data.url.match(
    /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([\w./-]+))?\/?$/i,
  );
  if (!m) throw new Error("Use um link do tipo https://github.com/dono/repositorio");
  const [, owner, repo, ref] = m;
  const token = process.env.GITHUB_TOKEN?.trim();
  const url = `https://api.github.com/repos/${owner}/${repo}/zipball${ref ? `/${ref}` : ""}`;
  const r = await fetch(url, {
    headers: {
      "User-Agent": "nexus-security-lab",
      Accept: "application/vnd.github+json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (r.status === 404)
    throw new Error(
      token
        ? "Repositório não encontrado (confira o link e o acesso do GITHUB_TOKEN)."
        : "Repositório não encontrado ou privado. Para privado, cadastre o secret GITHUB_TOKEN.",
    );
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > 15 * 1024 * 1024)
    throw new Error("Repositório grande demais (mais de 15 MB). Envie um ZIP só com o código.");
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000)
    bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { name: `${owner}/${repo}`, zipBase64: btoa(bin) };
}

export const secFetchGithub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => secFetchGithubInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return secFetchGithubCore(data, ((context as any)?.userId as string) ?? null);
  });

const FindingZ = z.object({
  id: z.string(),
  severity: z.enum(["critica", "alta", "media", "baixa", "info"]),
  category: z.enum(["segredo", "configuracao", "dependencia", "codigo"]),
  title: z.string().max(300),
  file: z.string().max(400),
  line: z.number().nullable(),
  evidence: z.string().max(400),
  fix: z.string().max(600),
  source: z.enum(["scanner", "osv", "ia", "deep"]),
  confirmed: z.boolean(),
  rule: z.string().max(120).optional(),
  tool: z.string().max(60).optional(),
  verified: z.boolean().optional(),
});

export const secSaveAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        target: z.string().max(300),
        source: z.enum(["zip", "github"]),
        findings: z.array(FindingZ).max(1500),
        filesScanned: z.number().int().min(0),
        depsChecked: z.number().int().min(0),
        aiModel: z.string().max(200).nullable(),
        previousId: z.string().uuid().nullable(),
        sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable().default(null),
        client: z.string().max(160).default(""),
        surface: z.array(z.any()).max(600).default([]),
        defenses: z.array(z.any()).max(40).default([]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { summarize } = await import("./security-lab/scan");
    const { data: row, error } = await admin
      .from("nexus_security_audits")
      .insert({
        kind: "leve",
        source: data.source,
        target: data.target,
        status: "concluido",
        findings: data.findings,
        summary: {
          ...summarize(data.findings as Finding[]),
          files: data.filesScanned,
          deps: data.depsChecked,
          aiModel: data.aiModel,
          sha256: data.sha256,
          client: data.client || null,
          surface: data.surface,
          defenses: data.defenses,
        },
        previous_id: data.previousId,
        created_by: (context as any).userId ?? null,
        finished_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) throw new Error(missingTable(error) ? TABLE_MSG : error.message);
    return { id: row.id as string };
  });

export const secListAudits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data, error } = await admin
      .from("nexus_security_audits")
      .select(
        "id, kind, source, target, status, summary, previous_id, strix_status, strix_mode, created_at, finished_at",
      )
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) return { rows: [], error: missingTable(error) ? "tables" : error.message };
    return { rows: data ?? [], error: null };
  });

export const secGetAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: row, error } = await admin
      .from("nexus_security_audits")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error) throw new Error(error.message);
    let previous: any = null;
    if (row.previous_id) {
      const { data: p } = await admin
        .from("nexus_security_audits")
        .select("id, findings, created_at")
        .eq("id", row.previous_id)
        .maybeSingle();
      previous = p;
    }
    return { audit: row, previous };
  });

/** Pentest com Strix: entra na fila; o runner na máquina do admin executa. */
export const secQueueStrix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        target: z.string().min(3).max(400),
        mode: z.enum(["quick", "standard", "deep"]).default("quick"),
        authorized: z.literal(true),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { strixTargetProblem } = await import("./security-lab/strix");
    const problem = strixTargetProblem(data.target);
    if (problem) throw new Error(problem);
    const admin = await db();
    const { data: row, error } = await admin
      .from("nexus_security_audits")
      .insert({
        kind: "strix",
        source: /github\.com/i.test(data.target) ? "github" : "url",
        target: data.target,
        status: "na_fila",
        strix_status: "na_fila",
        strix_mode: data.mode,
        findings: [],
        summary: {},
        created_by: (context as any).userId ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(missingTable(error) ? TABLE_MSG : error.message);
    return { id: row.id as string, runnerToken: Boolean(process.env.NEXUS_RUNNER_TOKEN) };
  });

/** Varredura profunda, passo 1: lugar para enviar o ZIP (vai direto do aparelho para o armazenamento). */
export const secDeepPrepare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ auditId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    if (!process.env.GITHUB_FILM_TOKEN) throw new Error("Falta o GITHUB_FILM_TOKEN para usar a máquina do GitHub.");
    const admin = await db();
    const path = `security/${data.auditId}-${Date.now()}.zip`;
    const { data: up, error } = await admin.storage.from("nexus-media").createSignedUploadUrl(path);
    if (error || !up) throw new Error(error?.message ?? "não consegui preparar o envio");
    return { path, uploadUrl: up.signedUrl as string };
  });

/** Varredura profunda, passo 2: dispara a máquina do GitHub. Site e ataque com IA só com autorização. */
export const secDeepStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        auditId: z.string().uuid(),
        zipPath: z.string().regex(/^security\/[0-9a-f-]{36}-\d+\.zip$/),
        url: z.string().url().max(300).nullable(),
        aiAttack: z.boolean().default(false),
        authorized: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    if (data.url && !data.authorized) throw new Error("Confirme que o site é seu (ou que tem autorização por escrito) para testá-lo.");
    if (data.url) {
      const { safeCallbackUrl } = await import("./gh-jobs.server");
      if (!safeCallbackUrl(data.url) || !/^https?:/.test(data.url)) throw new Error("Endereço do site inválido.");
    }
    const admin = await db();
    const { data: audit, error } = await admin.from("nexus_security_audits").select("id, target, findings, summary").eq("id", data.auditId).single();
    if (error || !audit) throw new Error("Auditoria não encontrada.");
    const routes = ((audit.findings ?? []) as Finding[])
      .filter((f) => f.rule === "route-no-auth" || f.rule === "admin-open")
      .map((f) => {
        const m = /^([A-Z,]+)\s+(\S+)/.exec(f.evidence);
        return m ? { methods: m[1]!.split(","), path: m[2]!, needs_auth: true } : null;
      })
      .filter(Boolean)
      .slice(0, 80);
    const { createGhJob } = await import("./gh-jobs.server");
    const job = await createGhJob(admin, {
      kind: "sec_deep",
      prompt: `Varredura profunda: ${audit.target}`,
      model: "gitleaks+semgrep+osv+trivy+postgres",
      source: "security",
      workflow: "nexus-security.yml",
      createdBy: (context as any).userId ?? null,
      meta: { audit_id: audit.id, zip_path: data.zipPath, url: data.url, exposed: Boolean(data.url), ai_attack: Boolean(data.url && data.aiAttack), routes },
    });
    await admin
      .from("nexus_security_audits")
      .update({ summary: { ...(audit.summary ?? {}), deep: { job_id: job.id, status: "rodando", url: data.url } } })
      .eq("id", audit.id);
    return { jobId: job.id };
  });

/**
 * V48: ataque só pelo link (sem enviar o código). A máquina do GitHub testa o site publicado
 * (arquivos expostos, rotas, cabeçalhos) e, se pedido, a IA atacante (Strix) tenta explorar de verdade.
 */
export const secLinkStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        url: z.string().url().max(300),
        aiAttack: z.boolean().default(true),
        authorized: z.literal(true),
        client: z.string().max(160).default(""),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { safeCallbackUrl, createGhJob } = await import("./gh-jobs.server");
    if (!/^https?:\/\//.test(data.url) || !safeCallbackUrl(data.url)) throw new Error("Endereço do site inválido (precisa ser público, com http/https).");
    const admin = await db();
    const { data: row, error } = await admin
      .from("nexus_security_audits")
      .insert({
        kind: "leve",
        source: "link",
        target: data.url,
        status: "rodando",
        findings: [],
        summary: { client: data.client || null, link: true, url: data.url },
        created_by: (context as any).userId ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(missingTable(error) ? TABLE_MSG : error.message);
    const job = await createGhJob(admin, {
      kind: "sec_deep",
      prompt: `Ataque pelo link: ${data.url}`,
      model: data.aiAttack ? "sonda+strix" : "sonda",
      source: "security",
      workflow: "nexus-security.yml",
      createdBy: (context as any).userId ?? null,
      meta: { audit_id: row.id, zip_path: null, url: data.url, exposed: true, ai_attack: data.aiAttack, routes: [], link_only: true },
    });
    await admin.from("nexus_security_audits").update({ summary: { client: data.client || null, link: true, url: data.url, deep: { job_id: job.id, status: "rodando", url: data.url } } }).eq("id", row.id);
    return { auditId: row.id as string, jobId: job.id };
  });

/** Andamento da varredura profunda. */
export const secDeepStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: j } = await admin.from("mq_jobs").select("status, error, meta, created_at, finished_at").eq("id", data.jobId).maybeSingle();
    return j
      ? {
          status: j.status as string,
          stage: (j.meta as any)?.stage ?? null,
          error: j.error as string | null,
          startedAt: j.created_at as string,
          log: (((j.meta as any)?.log ?? []) as { at: string; text: string }[]).slice(-15),
        }
      : null;
  });
