// API pública das funções que antes só existiam no painel: segurança, criar projeto, motor de
// desenvolvimento, 3D, filmes, transcrição, embeddings, biblioteca e consulta de trabalhos.
// Tarefa demorada responde 202 com id; o resultado sai em GET ou chega no callback_url, assinado.
import { apiAuth, apiError, apiJson, checkCallback, type ApiCaller, type ApiScope } from "./keys.server";

const MAX_ZIP = 25 * 1024 * 1024;

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
async function body(request: Request): Promise<Record<string, any>> {
  const b = await request.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? b : {};
}
const zodMsg = (e: any) =>
  e?.issues ? e.issues.map((i: any) => `${i.path.join(".") || "corpo"}: ${i.message}`).join("; ") : String(e?.message ?? e);

/** Roda o handler com autenticação, limite e erros padronizados. */
export async function withApi(request: Request, scope: ApiScope, fn: (caller: ApiCaller) => Promise<Response>) {
  if (request.method === "OPTIONS") return apiJson({}, 204);
  const caller = await apiAuth(request, scope);
  if (caller instanceof Response) return caller;
  try {
    return await fn(caller);
  } catch (e: any) {
    const msg = zodMsg(e);
    return apiError(msg.slice(0, 500), e?.issues ? 400 : /não encontrad/i.test(msg) ? 404 : 500);
  }
}

/** Pedidos de uma chave só são vistos por ela (o token geral vê tudo). */
const owns = (caller: ApiCaller, keyId: unknown) => caller.keyId === null || caller.keyId === keyId;

// ---------- arquivos de entrada ----------

/** URL pública e segura (nada de rede interna). */
async function publicUrl(raw: unknown) {
  const { safeCallbackUrl } = await import("../gh-jobs.server");
  const u = safeCallbackUrl(raw);
  if (!u || !u.startsWith("https://")) throw new Error("URL inválida: use https público");
  return u;
}
async function fetchBytes(url: string, max: number) {
  const r = await fetch(await publicUrl(url));
  if (!r.ok) throw new Error(`não consegui baixar o arquivo (${r.status})`);
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > max) throw new Error("arquivo grande demais");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > max) throw new Error("arquivo grande demais");
  return { bytes, mime: r.headers.get("content-type") ?? "application/octet-stream" };
}
const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/^data:[^,]+,/, "")), (c) => c.charCodeAt(0));

/** Projeto de entrada: zip_base64, zip_url ou github (dono/repo ou link). */
async function projectZip(b: Record<string, any>): Promise<{ bytes: Uint8Array; name: string }> {
  if (typeof b.zip_base64 === "string" && b.zip_base64.length > 100) {
    const bytes = b64ToBytes(b.zip_base64);
    if (bytes.length > MAX_ZIP) throw new Error("ZIP maior que 25 MB");
    const { assertFileKind } = await import("../file-validation");
    assertFileKind(bytes, ["zip"]);
    return { bytes, name: String(b.name ?? "projeto.zip").slice(0, 120) };
  }
  if (typeof b.zip_url === "string") {
    const { bytes } = await fetchBytes(b.zip_url, MAX_ZIP);
    const { assertFileKind } = await import("../file-validation");
    assertFileKind(bytes, ["zip"]);
    return { bytes, name: String(b.name ?? b.zip_url.split("/").pop() ?? "projeto.zip").slice(0, 120) };
  }
  if (typeof b.github === "string" && b.github.trim()) {
    const { secFetchGithubCore, secFetchGithubInput } = await import("../security-lab.functions");
    const url = /github\.com/i.test(b.github) ? b.github : `https://github.com/${b.github}`;
    const r = await secFetchGithubCore(secFetchGithubInput.parse({ url }));
    return { bytes: b64ToBytes(r.zipBase64), name: r.name };
  }
  throw new Error("Mande o projeto em zip_base64, zip_url ou github");
}

async function projectFiles(b: Record<string, any>) {
  if (Array.isArray(b.files) && b.files.length) {
    return b.files
      .filter((f: any) => typeof f?.path === "string" && typeof f?.content === "string")
      .slice(0, 400)
      .map((f: any) => ({ path: f.path.slice(0, 400), content: f.content.slice(0, 200_000) }));
  }
  const { bytes } = await projectZip(b);
  if (bytes.length > 15 * 1024 * 1024) throw new Error("Para o motor de desenvolvimento, ZIP até 15 MB (ou mande só os arquivos em files)");
  const { unzipToFiles } = await import("../project-zip");
  const { files } = await unzipToFiles(bytes);
  if (!files.length) throw new Error("Nenhum arquivo de código no ZIP");
  return files;
}

const cut = (f: { path: string; content: string }) => ({ path: f.path, content: f.content.slice(0, 60_000) });

// ---------- segurança ----------
export async function securityApi(request: Request, splat: string) {
  return withApi(request, "security", async (caller) => {
    const admin = await db();
    const parts = splat.split("/").filter(Boolean);
    if (parts[0] !== "audits") return apiError("Use /v1/security/audits", 404);
    if (request.method === "POST" && parts.length === 1) {
      const b = await body(request);
      const cb = await checkCallback(b.callback_url);
      if ("error" in cb) return apiError(cb.error!, 400);
      const site = b.site_url ? await publicUrl(b.site_url) : null;
      if (site && b.authorized !== true) return apiError("Para testar o site, mande authorized: true (o site é seu ou você tem autorização por escrito).", 400);
      const { bytes, name } = await projectZip(b);
      const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
      const sha = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
      const { data: audit, error } = await admin
        .from("nexus_security_audits")
        .insert({
          kind: "leve",
          source: b.github ? "github" : "zip",
          target: name,
          status: "rodando",
          findings: [],
          summary: { sha256: sha, client: b.client ? String(b.client).slice(0, 160) : null, api_key_id: caller.keyId, api: true, deep: { status: "rodando", url: site } },
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const zipPath = `security/${audit.id}-${Date.now()}.zip`;
      const up = await admin.storage.from("nexus-media").upload(zipPath, bytes, { contentType: "application/zip" });
      if (up.error) throw new Error(up.error.message);
      const { createGhJob } = await import("../gh-jobs.server");
      const job = await createGhJob(admin, {
        kind: "sec_deep",
        prompt: `API: ${name}`,
        model: "scanner+gitleaks+semgrep+osv+trivy+postgres",
        source: "api",
        workflow: "nexus-security.yml",
        createdBy: caller.ownerId,
        meta: {
          audit_id: audit.id,
          zip_path: zipPath,
          url: site,
          exposed: Boolean(site),
          ai_attack: Boolean(site && b.ai_attack === true),
          routes: [],
          scanner: true,
          api: { key_id: caller.keyId, callback_url: cb.url },
        },
      });
      await admin
        .from("nexus_security_audits")
        .update({ summary: { sha256: sha, client: b.client ?? null, api_key_id: caller.keyId, api: true, deep: { status: "rodando", job_id: job.id, url: site } } })
        .eq("id", audit.id);
      return apiJson({ id: audit.id, job_id: job.id, status: "rodando", result: `/api/public/v1/security/audits/${audit.id}` }, 202);
    }
    if (request.method === "GET" && parts.length === 2) {
      const { data: a } = await admin.from("nexus_security_audits").select("*").eq("id", parts[1]).maybeSingle();
      if (!a || !owns(caller, a.summary?.api_key_id ?? null)) return apiError("Auditoria não encontrada", 404);
      const findings = (a.findings ?? []) as any[];
      if (new URL(request.url).searchParams.get("format") === "pdf") {
        const { buildAuditPdf } = await import("../security-lab/pdf");
        const pdf = buildAuditPdf({
          target: a.target,
          client: a.summary?.client,
          createdAt: a.created_at,
          sha256: a.summary?.sha256,
          files: a.summary?.files,
          deps: a.summary?.deps,
          aiModel: a.summary?.aiModel,
          findings,
          surface: a.summary?.surface,
          defenses: a.summary?.defenses,
          deep: a.summary?.deep,
        });
        return new Response(pdf as BodyInit, {
          headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="auditoria-${a.id}.pdf"`, "Access-Control-Allow-Origin": "*" },
        });
      }
      const { groupFindings, securityScore } = await import("../security-lab/group");
      const running = a.status === "rodando" || a.summary?.deep?.status === "rodando";
      return apiJson({
        id: a.id,
        status: running ? "rodando" : "concluido",
        target: a.target,
        created_at: a.created_at,
        sha256: a.summary?.sha256 ?? null,
        score: running ? null : securityScore(findings as any),
        counts: { critica: a.summary?.critica ?? 0, alta: a.summary?.alta ?? 0, media: a.summary?.media ?? 0, baixa: a.summary?.baixa ?? 0 },
        problems: groupFindings(findings as any).map((g) => ({
          title: g.title,
          severity: g.severity,
          confirmed: g.confirmed || Boolean(g.verified),
          source: g.tool ?? g.source,
          fix: g.fix,
          locations: g.items.map((f) => ({ file: f.file, line: f.line, evidence: f.evidence })),
        })),
        attack_surface: a.summary?.surface ?? [],
        defenses: a.summary?.defenses ?? [],
        tools: a.summary?.deep?.tools ?? {},
        pdf: `/api/public/v1/security/audits/${a.id}?format=pdf`,
      });
    }
    return apiError("Rota não encontrada", 404);
  });
}

// ---------- criar projeto ----------
function projectView(j: any) {
  return {
    id: j.id,
    name: j.prompt,
    status: j.status === "succeeded" ? "pronto" : j.status === "failed" ? "falhou" : "construindo",
    stage: j.meta?.stage ?? null,
    error: j.error ?? null,
    type: j.meta?.type,
    zip_url: j.output_url ?? null,
    screenshots: j.meta?.shots ?? {},
    build_ok: j.meta?.build_ok ?? null,
    approved: j.meta?.approved === true,
    security: j.meta?.audit_summary ?? null,
    security_audit_id: j.meta?.audit_id ?? null,
    lessons: j.meta?.lessons ?? [],
    created_at: j.created_at,
    finished_at: j.finished_at,
  };
}

async function uploadApiAssets(admin: any, list: unknown) {
  if (!Array.isArray(list) || !list.length) return [];
  const folder = `builds/assets/${crypto.randomUUID()}`;
  const out: { name: string; path: string }[] = [];
  for (const a of list.slice(0, 10) as any[]) {
    const name = String(a?.name ?? "").replace(/[^\w.-]+/g, "-").slice(-80);
    if (!/\.(png|jpe?g|webp|svg|gif|mp4|webm)$/i.test(name)) throw new Error(`asset ${name || "?"}: use png, jpg, webp, svg, gif, mp4 ou webm`);
    const { bytes, mime } = a.url ? await fetchBytes(a.url, 15 * 1024 * 1024) : { bytes: b64ToBytes(String(a.base64 ?? "")), mime: "application/octet-stream" };
    if (bytes.length > 15 * 1024 * 1024) throw new Error(`asset ${name}: até 15 MB`);
    const path = `${folder}/${name}`;
    const up = await admin.storage.from("nexus-media").upload(path, bytes, { contentType: mime, upsert: true });
    if (up.error) throw new Error(up.error.message);
    out.push({ name, path });
  }
  return out;
}

export async function projectsApi(request: Request, splat: string) {
  return withApi(request, "projects", async (caller) => {
    const admin = await db();
    const parts = splat.split("/").filter(Boolean);
    const F = await import("../build.functions");
    if (request.method === "POST" && parts[0] === "plan" && parts.length === 1) {
      const b = await body(request);
      const r = await F.buildPlanCore(F.buildPlanInput.parse(b), caller.ownerId);
      return apiJson({ plan: r.plan, based_on_approved: r.model?.title ?? null, ai: r.ai });
    }
    if (request.method === "POST" && parts[0] === "build" && parts.length === 1) {
      const b = await body(request);
      const cb = await checkCallback(b.callback_url);
      if ("error" in cb) return apiError(cb.error!, 400);
      const assets = await uploadApiAssets(admin, b.assets);
      const r = await F.buildStartCore(F.buildStartInput.parse({ type: b.type, brief: b.brief, plan: b.plan, assets }), caller.ownerId);
      await tagApiJob(admin, r.id, caller, cb.url);
      return apiJson({ id: r.id, status: "construindo", result: `/api/public/v1/projects/${r.id}` }, 202);
    }
    const id = parts[0] ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError("Rota não encontrada", 404);
    const { data: j } = await admin.from("mq_jobs").select("*").eq("id", id).eq("kind", "build").maybeSingle();
    if (!j || !owns(caller, j.meta?.api?.key_id ?? null)) return apiError("Projeto não encontrado", 404);
    if (request.method === "GET" && parts.length === 1) return apiJson(projectView(j));
    if (request.method === "POST" && parts[1] === "approve") {
      const b = await body(request);
      await F.buildApproveCore(F.buildApproveInput.parse({ id, approved: b.approved !== false }), caller.ownerId);
      return apiJson({ id, approved: b.approved !== false });
    }
    if (request.method === "POST" && parts[1] === "adjust") {
      const b = await body(request);
      const cb = await checkCallback(b.callback_url);
      if ("error" in cb) return apiError(cb.error!, 400);
      const r = await F.buildStartCore(
        F.buildStartInput.parse({ type: j.meta?.type, brief: j.meta?.brief, plan: j.meta?.plan, adjustOf: id, changes: b.changes }),
        caller.ownerId,
      );
      await tagApiJob(admin, r.id, caller, cb.url);
      return apiJson({ id: r.id, status: "construindo", result: `/api/public/v1/projects/${r.id}` }, 202);
    }
    return apiError("Rota não encontrada", 404);
  });
}

async function tagApiJob(admin: any, id: string, caller: ApiCaller, callback: string | null) {
  const { data } = await admin.from("mq_jobs").select("meta").eq("id", id).single();
  await admin
    .from("mq_jobs")
    .update({ meta: { ...(data?.meta ?? {}), api: { key_id: caller.keyId, callback_url: callback } } })
    .eq("id", id);
}

// ---------- motor de desenvolvimento ----------
export async function devApi(request: Request, splat: string) {
  return withApi(request, "dev", async () => {
    if (request.method !== "POST") return apiError("Use POST", 405);
    const task = splat.replace(/\/$/, "");
    const D = await import("../dev-engine.functions");
    const A = await import("../dev-engine/analyze");
    const b = await body(request);
    if (task === "deps") {
      const files = await projectFiles(b);
      const { extractDependencies } = await import("../security-lab/scan");
      const deps = extractDependencies(files).filter((d) => d.ecosystem === "npm").slice(0, 150);
      const r = await D.devOutdatedCore(D.devOutdatedInput.parse({ deps: deps.map((d) => ({ name: d.name, version: d.version })) }));
      return apiJson(r);
    }
    const files = await projectFiles(b);
    const map = A.mapToText(A.mapProject(files)).slice(0, 8000);
    if (task === "explain") return apiJson(await D.devExplainCore(D.devExplainInput.parse({ map, files: A.findRelevantFiles(files, "app main index router layout", 4).map(cut) })));
    if (task === "docs") return apiJson(await D.devDocsCore(D.devDocsInput.parse({ map, files: A.findRelevantFiles(files, "package app main index readme", 4).map(cut) })));
    if (task === "review") {
      const focus = String(b.focus ?? "").slice(0, 400);
      const pick = Array.isArray(b.files) && b.files.length <= 6 ? files : A.findRelevantFiles(files, focus || "api auth form", 6);
      return apiJson(await D.devReviewCore(D.devReviewInput.parse({ files: pick.map(cut), focus })));
    }
    if (task === "fix") {
      const problem = String(b.problem ?? "");
      const pick = A.findRelevantFiles(files, `${problem} ${b.error ?? ""}`, 5);
      return apiJson(await D.devFixCore(D.devFixInput.parse({ problem, log: String(b.error ?? "").slice(0, 12_000), files: pick.map(cut) })));
    }
    if (task === "tests") {
      const target = files.find((f) => f.path === b.path);
      if (!target) return apiError("Mande path com o arquivo a testar (igual ao caminho no projeto)", 400);
      const fw = A.mapProject(files).testFramework;
      const framework = fw === "jest" || fw === "vitest" || fw === "pytest" ? fw : null;
      return apiJson(await D.devTestsCore(D.devTestsInput.parse({ file: cut(target), framework, testPath: A.testPathFor(target.path, fw) })));
    }
    return apiError("Tarefas: explain, review, fix, tests, docs, deps", 404);
  });
}

// ---------- 3D ----------
export async function mesh3dApi(request: Request, splat: string) {
  return withApi(request, "3d", async (caller) => {
    if (request.method !== "POST" || splat.replace(/\/$/, "") !== "generations") return apiError("Use POST /v1/3d/generations", 404);
    const b = await body(request);
    let base64 = typeof b.image_base64 === "string" ? b.image_base64.replace(/^data:[^,]+,/, "") : "";
    let mime = String(b.mime ?? "image/png");
    if (!base64 && b.image_url) {
      const r = await fetchBytes(b.image_url, 10 * 1024 * 1024);
      let bin = "";
      for (let i = 0; i < r.bytes.length; i += 0x8000) bin += String.fromCharCode(...r.bytes.subarray(i, i + 0x8000));
      base64 = btoa(bin);
      mime = r.mime.split(";")[0]!;
    }
    if (!base64) return apiError("Mande image_base64 ou image_url", 400);
    if (!caller.ownerId) return apiError("Nenhum admin encontrado para ser dono do modelo", 500);
    const M = await import("../mesh3d.functions");
    const prep = await M.mesh3dPrepareCore(M.mesh3dPrepareInput.parse({ imageBase64: base64, mime }), caller.ownerId);
    const r = await M.mesh3dGenerateCore(
      M.mesh3dGenerateInput.parse({
        mode: "shape",
        name: b.name ? String(b.name).slice(0, 120) : undefined,
        imagePath: (prep as any)?.imagePath,
        enginePath: (prep as any)?.enginePath,
        imageBase64: (prep as any)?.imagePath ? undefined : base64,
        mime,
      }),
      caller.ownerId,
    );
    return apiJson(r);
  });
}

// ---------- filmes ----------
export async function filmsApi(request: Request, splat: string) {
  return withApi(request, "films", async (caller) => {
    if (request.method !== "POST" || splat.replace(/\/$/, "") !== "generations") return apiError("Use POST /v1/films/generations", 404);
    const b = await body(request);
    const cb = await checkCallback(b.callback_url);
    if ("error" in cb) return apiError(cb.error!, 400);
    const F = await import("../film.functions");
    const r: any = await F.filmCreateCore(F.filmCreateInput.parse({ style: b.style, topic: b.topic, seconds: b.seconds }), caller.ownerId);
    const id = r?.id ?? r?.jobId;
    if (id) await tagApiJob(await db(), id, caller, cb.url);
    return apiJson({ id, status: "na fila", result: `/api/public/v1/jobs/${id}` }, 202);
  });
}

// ---------- transcrição (padrão OpenAI) ----------
export async function transcriptionsApi(request: Request) {
  return withApi(request, "audio", async () => {
    if (request.method !== "POST") return apiError("Use POST", 405);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") return apiError("Mande o áudio no campo file (multipart/form-data)", 400);
    if (file.size > 25 * 1024 * 1024) return apiError("Áudio até 25 MB", 413);
    const { sttTarget, transcribe } = await import("../media/voice-agents.server");
    const stt = await sttTarget(await db());
    if (!stt) return apiError("Nenhum provedor de transcrição ativo (IA → Especialidades → Transcrição)", 503);
    const lang = form?.get("language");
    const r = await transcribe(stt.key, new Uint8Array(await file.arrayBuffer()), file.type || "audio/mpeg", typeof lang === "string" ? lang : undefined, stt.model, stt.url);
    return apiJson({ text: r.text, language: r.language });
  });
}

// ---------- embeddings (padrão OpenAI) ----------
export async function embeddingsApi(request: Request) {
  return withApi(request, "embeddings", async () => {
    if (request.method !== "POST") return apiError("Use POST", 405);
    const b = await body(request);
    const input: string[] = Array.isArray(b.input) ? b.input.map(String) : typeof b.input === "string" ? [b.input] : [];
    if (!input.length || input.length > 100) return apiError("input: texto ou lista de até 100 textos", 400);
    const { embed } = await import("../study.server");
    const vecs = await embed(input);
    if (!vecs) return apiError("Embeddings indisponíveis (configure CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN)", 503);
    return apiJson({
      object: "list",
      model: "bge-m3",
      data: vecs.map((embedding, index) => ({ object: "embedding", index, embedding })),
      usage: { prompt_tokens: 0, total_tokens: 0 },
    });
  });
}

// ---------- biblioteca ----------
export async function knowledgeApi(request: Request, splat: string) {
  return withApi(request, "knowledge", async (caller) => {
    if (request.method !== "POST") return apiError("Use POST", 405);
    const op = splat.replace(/\/$/, "");
    const b = await body(request);
    if (op === "search") {
      const q = String(b.query ?? "").trim();
      if (q.length < 3) return apiError("query com pelo menos 3 letras", 400);
      const { recall } = await import("../study.server");
      const r = await recall(await db(), q.slice(0, 2000));
      return apiJson({ context: r.text, used: r.used });
    }
    if (op === "documents") {
      const K = await import("../knowledge.functions");
      let base64 = String(b.base64 ?? "");
      if (!base64 && typeof b.text === "string") base64 = btoa(unescape(encodeURIComponent(b.text)));
      if (!base64 && b.url) {
        const r = await fetchBytes(b.url, 10 * 1024 * 1024);
        let bin = "";
        for (let i = 0; i < r.bytes.length; i += 0x8000) bin += String.fromCharCode(...r.bytes.subarray(i, i + 0x8000));
        base64 = btoa(bin);
      }
      const name = String(b.name ?? (b.text ? "texto.md" : "documento")).slice(0, 200);
      return apiJson(await K.knowledgeAddCore(K.knowledgeAddInput.parse({ name, mime: String(b.mime ?? ""), base64 }), caller.ownerId));
    }
    return apiError("Use /v1/knowledge/search ou /v1/knowledge/documents", 404);
  });
}

// ---------- consulta de qualquer trabalho ----------
export async function jobsApi(request: Request, splat: string) {
  if (request.method === "OPTIONS") return apiJson({}, 204);
  const id = splat.replace(/\/$/, "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError("id inválido", 400);
  const admin = await db();
  const { data: j } = await admin.from("mq_jobs").select("id, kind, status, error, output_url, output_mime, meta, created_at, finished_at").eq("id", id).maybeSingle();
  const scope: ApiScope = j?.kind === "build" ? "projects" : j?.kind === "sec_deep" ? "security" : "films";
  const caller = await apiAuth(request, scope);
  if (caller instanceof Response) return caller;
  if (!j || !owns(caller, j.meta?.api?.key_id ?? null)) return apiError("Trabalho não encontrado", 404);
  if (j.kind === "build") return apiJson(projectView(j));
  return apiJson({
    id: j.id,
    kind: j.kind,
    status: j.status === "succeeded" ? "pronto" : j.status === "failed" ? "falhou" : "rodando",
    stage: j.meta?.stage ?? null,
    error: j.error ?? null,
    url: j.output_url ?? null,
    mime: j.output_mime ?? null,
    audit_id: j.meta?.audit_id ?? null,
    created_at: j.created_at,
    finished_at: j.finished_at,
  });
}
