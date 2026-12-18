// Ponte com o GitHub Actions que faz os filmes em código (tools/nexus-film/agent.mjs).
//   GET  /api/public/film/job?id=  → o pedido (estilo, tema, duração)
//   POST /api/public/film/job?id=  → etapa ({ stage, attempt?, error? })
//   POST /api/public/film/job?id=  com { op: "ai", messages } → resposta da IA da Nexus
//   PUT  /api/public/film/job?id=  → o MP4 pronto
// Autenticação: Authorization: Bearer <token do pedido> (criado pela Nexus, só vale para aquele filme)
// ou o NEXUS_GATEWAY_TOKEN. Assim o GitHub não precisa de segredo nenhum.
import { createFileRoute } from "@tanstack/react-router";

const BUCKET = "nexus-media";
const MAX_BYTES = 90 * 1024 * 1024;
const SIGNED_TTL = 60 * 60 * 24 * 365;

export function filmAuthorized(header: string | null, token: string | undefined) {
  if (!token || token.length < 16) return false;
  const want = `Bearer ${token}`;
  const got = header ?? "";
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Token do pedido: só vale para esse filme e enquanto ele não terminou. */
export async function jobTokenOk(header: string | null, job: any) {
  const m = /^Bearer (\S{32,})$/.exec(header ?? "");
  if (!m || !job?.meta?.token_hash || ["succeeded", "failed"].includes(job.status)) return false;
  return filmAuthorized(`Bearer ${await sha256Hex(m[1]!)}`, job.meta.token_hash);
}

async function load(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: json({ error: "id inválido" }, 400) };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: job } = await db.from("mq_jobs").select("*").eq("id", id).in("kind", ["film", "voice_gh", "voice_prep", "sec_deep", "build"]).maybeSingle();
  const header = request.headers.get("authorization");
  const ok = filmAuthorized(header, process.env.NEXUS_GATEWAY_TOKEN) || (job && (await jobTokenOk(header, job)));
  if (!ok) return { error: json({ error: "unauthorized" }, 401) };
  if (!job) return { error: json({ error: "pedido não encontrado" }, 404) };
  return { db, job };
}

export const Route = createFileRoute("/api/public/film/job")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        // Criar projeto: projeto aprovado que serve de ponto de partida, e imagens do cliente
        const asset = new URL(request.url).searchParams.get("asset");
        if (r.job.kind === "build" && (asset === "base" || asset === "file")) {
          let path: string | null = null;
          if (asset === "base") {
            const baseId = r.job.meta?.base_job_id;
            if (baseId) {
              const { data: b } = await r.db.from("mq_jobs").select("kind, meta").eq("id", baseId).maybeSingle();
              path = b?.kind === "build" ? (b.meta?.zip_path ?? null) : null;
            }
          } else {
            const name = new URL(request.url).searchParams.get("name") ?? "";
            path = ((r.job.meta?.assets ?? []) as { name: string; path: string }[]).find((a) => a.name === name)?.path ?? null;
          }
          if (!path) return json({ error: "arquivo não encontrado" }, 404);
          const dl = await r.db.storage.from(BUCKET).download(path);
          if (dl.error || !dl.data) return json({ error: "arquivo indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/octet-stream" } });
        }
        // ZIP do projeto auditado (varredura profunda)
        if (new URL(request.url).searchParams.get("asset") === "zip") {
          if (r.job.kind !== "sec_deep" || !r.job.meta?.zip_path) return json({ error: "sem ZIP" }, 404);
          const dl = await r.db.storage.from(BUCKET).download(r.job.meta.zip_path);
          if (dl.error || !dl.data) return json({ error: "ZIP indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/zip" } });
        }
        // amostra de voz passa pela Nexus: o armazenamento recusa downloads diretos da máquina do GitHub (403)
        if (new URL(request.url).searchParams.get("asset") === "ref") {
          const url = r.job.meta?.ref_url;
          if (!["voice_gh", "voice_prep"].includes(r.job.kind) || !url) return json({ error: "sem amostra" }, 404);
          const a = await fetch(url);
          if (!a.ok) return json({ error: `amostra indisponível (${a.status})` }, 502);
          return new Response(a.body, { headers: { "Content-Type": a.headers.get("content-type") ?? "application/octet-stream" } });
        }
        await r.db
          .from("mq_jobs")
          .update({ status: "running", started_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "começando" } })
          .eq("id", r.job.id);
        if (r.job.kind === "voice_prep") return json({ id: r.job.id, mode: "prep" });
        if (r.job.kind === "build") {
          const { lessonsFor, buildSkills, allStudies } = await import("@/lib/nexus/build.server");
          const type = r.job.meta?.type;
          const all = await allStudies(r.db, type);
          const ids: string[] = r.job.meta?.study_ids ?? [];
          const fp = new Set<string>();
          for (const st of all) for (const h of st.fingerprint) if (fp.size < 20_000) fp.add(h);
          return json({
            skills: await buildSkills(r.db, "build", type),
            studies: all.filter((st) => ids.includes(st.id)).map((st) => ({ name: st.name, study: st.study.slice(0, 5000) })),
            fingerprint: [...fp],
            id: r.job.id,
            mode: "build",
            type: r.job.meta?.type,
            brief: r.job.meta?.brief ?? r.job.prompt,
            plan: r.job.meta?.plan ?? null,
            changes: r.job.meta?.changes ?? null,
            base: Boolean(r.job.meta?.base_job_id),
            strong: Boolean(r.job.meta?.strong),
            assets: ((r.job.meta?.assets ?? []) as { name: string }[]).map((a) => a.name),
            lessons: await lessonsFor(r.db, r.job.meta?.type),
          });
        }
        if (r.job.kind === "sec_deep")
          return json({
            id: r.job.id,
            mode: "security",
            url: r.job.meta?.url ?? null,
            exposed: Boolean(r.job.meta?.exposed),
            ai_attack: Boolean(r.job.meta?.ai_attack),
            routes: r.job.meta?.routes ?? [],
            scanner: Boolean(r.job.meta?.scanner),
          });
        if (r.job.kind === "voice_gh")
          return json({
            id: r.job.id,
            text: r.job.prompt,
            language: r.job.meta?.language ?? "pt",
            engine: r.job.meta?.engine ?? "base",
            ref_text: r.job.meta?.ref_text ?? "",
            clean: r.job.meta?.clean ?? true,
          });
        return json({ id: r.job.id, topic: r.job.prompt, style: r.job.meta?.style, seconds: r.job.meta?.seconds });
      },
      POST: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        const b = (await request.json().catch(() => ({}))) as {
          stage?: string;
          attempt?: number;
          error?: string;
          op?: string;
          messages?: any[];
        };
        if (b.op === "ai") {
          // a IA da Nexus escreve o filme (fila normal, especialidade código)
          if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 20)
            return json({ error: "mensagens inválidas" }, 400);
          const { runGateway } = await import("@/lib/nexus/gateway");
          // "strong": a etapa precisa do Claude (projeto de tipo novo ou correção que as outras IAs não resolveram)
          // "claude" (visual, plano, texto) ou "codex" (lógica, dados, correção de build); true = claude
          // time do Puter: "claude" = design, "codex" = lógica, "review" = Gemini revisando
          const want = (b as any).strong === true ? "claude" : (b as any).strong;
          const role = { claude: "design", codex: "logic", review: "review" }[String(want)] as "design" | "logic" | "review" | undefined;
          const { puterTargets } = await import("@/lib/nexus/puter-team.server");
          const teamTargets = r.job.kind === "build" && role ? await puterTargets(r.db, role) : [];
          const res = await runGateway(
            r.db,
            { messages: b.messages, max_tokens: 12000, temperature: r.job.kind === "build" ? 0.2 : 0.4 },
            {
              specialty: "code" as any,
              targets: teamTargets,
            },
          );
          return res.ok ? json({ content: res.text, model: `${res.provider_slug} · ${res.model}` }) : json({ error: res.error ?? "IA indisponível" }, 502);
        }
        // pedido pela API: a revisão por IA (com segunda conferência) roda aqui, com os arquivos que o runner escolheu
        if (r.job.kind === "sec_deep" && b.op === "sec_ai") {
          const { secAiReviewCore, secAiReviewInput } = await import("@/lib/nexus/security-lab.functions");
          const parsed = secAiReviewInput.safeParse({ files: (b as any).files });
          if (!parsed.success) return json({ error: "arquivos inválidos" }, 400);
          const res = await secAiReviewCore(parsed.data);
          return json(res);
        }
        if (r.job.kind === "build" && (b.op === "lessons" || b.op === "audit")) {
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          const meta = { ...(fresh?.meta ?? r.job.meta) };
          if (b.op === "lessons") {
            const { mergeLessons } = await import("@/lib/nexus/build.server");
            meta.lessons = mergeLessons([Array.isArray((b as any).lessons) ? (b as any).lessons : []], 4);
          } else {
            // auditoria do projeto pronto entra no Security Lab (com PDF)
            const a = b as any;
            const findings = Array.isArray(a.findings) ? a.findings.slice(0, 1500) : [];
            const { summarize } = await import("@/lib/nexus/security-lab/scan");
            const { data: row } = await r.db
              .from("nexus_security_audits")
              .insert({
                kind: "leve",
                source: "zip",
                target: `Projeto: ${meta.plan?.name ?? r.job.prompt}`.slice(0, 300),
                status: "concluido",
                findings,
                summary: {
                  ...summarize(findings),
                  files: Number(a.files) || 0,
                  deps: 0,
                  aiModel: null,
                  surface: Array.isArray(a.surface) ? a.surface.slice(0, 600) : [],
                  defenses: Array.isArray(a.defenses) ? a.defenses.slice(0, 40) : [],
                },
                finished_at: new Date().toISOString(),
              })
              .select("id")
              .single()
              .then((x: any) => x, () => ({ data: null }));
            meta.audit_id = row?.id ?? null;
            meta.audit_summary = summarize(findings);
            if (a.copy && typeof a.copy === "object") meta.copy = { same: Number(a.copy.same) || 0, total: Number(a.copy.total) || 0, ratio: Number(a.copy.ratio) || 0 };
          }
          await r.db.from("mq_jobs").update({ meta }).eq("id", r.job.id);
          return json({ ok: true });
        }
        const stage = String(b.stage ?? "").slice(0, 40);
        const failed = stage === "falhou";
        // limpeza: amostra já estava limpa, nada a trocar
        if (stage === "sem-ruido" && r.job.kind === "voice_prep") {
          await r.db
            .from("mq_jobs")
            .update({ status: "succeeded", finished_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "já estava limpa", cleaned: false } })
            .eq("id", r.job.id);
          return json({ ok: true });
        }
        if (failed && r.job.meta?.api?.callback_url) {
          const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
          await notifyApiJob(r.job, { status: "falhou", error: String(b.error ?? "falhou").slice(0, 300) });
        }
        if (failed && r.job.kind === "sec_deep" && r.job.meta?.audit_id && r.job.meta?.api)
          await r.db.from("nexus_security_audits").update({ status: "falhou" }).eq("id", r.job.meta.audit_id);
        if (failed && r.job.kind === "sec_deep" && r.job.meta?.zip_path)
          await r.db.storage.from(BUCKET).remove([r.job.meta.zip_path]); // não guarda o código do cliente
        if (failed && r.job.meta?.callback_url) {
          const { deliverCallback } = await import("@/lib/nexus/gh-jobs.server");
          await deliverCallback(r.job.meta.callback_url, { id: r.job.id, status: "failed", error: String(b.error ?? "falhou").slice(0, 300) });
        }
        await r.db
          .from("mq_jobs")
          .update({
            ...(failed
              ? { status: "failed", error: String(b.error ?? "falhou").slice(0, 500), finished_at: new Date().toISOString() }
              : {}),
            meta: {
              ...r.job.meta,
              stage,
              attempt: Number(b.attempt) || r.job.meta?.attempt || null,
              ...((b as any).seconds ? { seconds: Number((b as any).seconds) || null } : {}),
            },
          })
          .eq("id", r.job.id);
        return json({ ok: true });
      },
      PUT: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        // resultado da varredura profunda (JSON) entra no relatório da auditoria
        if (r.job.kind === "sec_deep") {
          const res = (await request.json().catch(() => null)) as any;
          if (!res || !Array.isArray(res.findings)) return json({ error: "resultado inválido" }, 400);
          const { mergeDeepResults } = await import("@/lib/nexus/security-lab/deep");
          const { data: audit } = await r.db.from("nexus_security_audits").select("id, findings, summary").eq("id", r.job.meta?.audit_id).maybeSingle();
          if (audit) {
            const merged = mergeDeepResults(audit.findings ?? [], res);
            const { summarize } = await import("@/lib/nexus/security-lab/scan");
            await r.db
              .from("nexus_security_audits")
              .update({
                status: "concluido",
                finished_at: new Date().toISOString(),
                findings: merged.findings,
                summary: { ...(audit.summary ?? {}), ...summarize(merged.findings), ...merged.extra, deep: merged.deep },
              })
              .eq("id", audit.id);
            const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
            const { securityScore } = await import("@/lib/nexus/security-lab/group");
            await notifyApiJob(r.job, {
              status: "pronto",
              audit_id: audit.id,
              score: securityScore(merged.findings as any),
              counts: summarize(merged.findings),
              result: `/api/public/v1/security/audits/${audit.id}`,
              pdf: `/api/public/v1/security/audits/${audit.id}?format=pdf`,
            });
          }
          if (r.job.meta?.zip_path) await r.db.storage.from(BUCKET).remove([r.job.meta.zip_path]); // não guarda o código do cliente
          await r.db
            .from("mq_jobs")
            .update({ status: "succeeded", finished_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "pronto" } })
            .eq("id", r.job.id);
          return json({ ok: true });
        }
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (bytes.length < 1000) return json({ error: "arquivo vazio" }, 400);
        if (bytes.length > MAX_BYTES) return json({ error: "arquivo grande demais" }, 413);
        if (r.job.kind === "build") {
          const part = new URL(request.url).searchParams.get("part");
          const { data: fresh } = await r.db.from("mq_jobs").select("meta, started_at").eq("id", r.job.id).single();
          const meta = { ...(fresh?.meta ?? r.job.meta) };
          if (part && /^shot-(desktop|celular)$/.test(part)) {
            const shotPath = `builds/${r.job.id}/${part}.png`;
            const up = await r.db.storage.from(BUCKET).upload(shotPath, bytes, { contentType: "image/png", upsert: true });
            if (up.error) return json({ error: up.error.message }, 500);
            const signed = await r.db.storage.from(BUCKET).createSignedUrl(shotPath, SIGNED_TTL);
            meta.shots = { ...(meta.shots ?? {}), [part.slice(5)]: signed.data?.signedUrl ?? null };
            await r.db.from("mq_jobs").update({ meta }).eq("id", r.job.id);
            return json({ ok: true });
          }
          if (part) return json({ error: "parte inválida" }, 400);
          const zipPath = `builds/${r.job.id}.zip`;
          const up = await r.db.storage.from(BUCKET).upload(zipPath, bytes, { contentType: "application/zip", upsert: true });
          if (up.error) return json({ error: up.error.message }, 500);
          const signed = await r.db.storage.from(BUCKET).createSignedUrl(zipPath, SIGNED_TTL);
          const started = fresh?.started_at ? new Date(fresh.started_at).getTime() : Date.now();
          await r.db
            .from("mq_jobs")
            .update({
              status: "succeeded",
              output_url: signed.data?.signedUrl ?? null,
              output_mime: "application/zip",
              finished_at: new Date().toISOString(),
              latency_ms: Math.min(2_000_000_000, Date.now() - started),
              meta: { ...meta, stage: "pronto", zip_path: zipPath, build_ok: request.headers.get("x-build-ok") === "1" },
            })
            .eq("id", r.job.id);
          const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
          await notifyApiJob({ ...r.job, meta }, {
            status: "pronto",
            zip_url: signed.data?.signedUrl ?? null,
            build_ok: request.headers.get("x-build-ok") === "1",
            screenshots: meta.shots ?? {},
            security: meta.audit_summary ?? null,
            result: `/api/public/v1/projects/${r.job.id}`,
          });
          return json({ ok: true });
        }
        const prep = r.job.kind === "voice_prep";
        const voice = r.job.kind === "voice_gh";
        const mime = prep ? "audio/wav" : voice ? "audio/mpeg" : "video/mp4";
        const path = prep
          ? `voices/clean/${r.job.meta?.voice_id}-${Date.now()}.wav`
          : `${voice ? "voice" : "film"}/${new Date().toISOString().slice(0, 10)}/${r.job.id}.${voice ? "mp3" : "mp4"}`;
        const up = await r.db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
        if (up.error) return json({ error: up.error.message }, 500);
        const signed = await r.db.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
        const started = r.job.started_at ? new Date(r.job.started_at).getTime() : Date.now();
        await r.db
          .from("mq_jobs")
          .update({
            status: "succeeded",
            output_url: signed.data?.signedUrl ?? null,
            output_mime: mime,
            finished_at: new Date().toISOString(),
            latency_ms: Math.min(2_000_000_000, Date.now() - started),
            meta: { ...r.job.meta, stage: "pronto", path, ...(prep ? { cleaned: true } : {}) },
          })
          .eq("id", r.job.id);
        // amostra limpa passa a ser a da voz (a original fica guardada no pedido)
        if (prep && r.job.meta?.voice_id && signed.data?.signedUrl)
          await r.db.from("mq_voices").update({ sample_url: signed.data.signedUrl }).eq("id", r.job.meta.voice_id);
        if (r.job.meta?.api?.callback_url) {
          const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
          await notifyApiJob(r.job, { status: "pronto", url: signed.data?.signedUrl ?? null, mime });
        }
        // pedido do app (n8n): entrega direto, sem aviso no meio
        if (voice && r.job.meta?.callback_url) {
          const { deliverCallback } = await import("@/lib/nexus/gh-jobs.server");
          await deliverCallback(r.job.meta.callback_url, {
            id: r.job.id,
            status: "succeeded",
            audio_url: signed.data?.signedUrl,
            mime,
            voice_id: r.job.meta?.voice_id,
            text: r.job.prompt,
          });
        }
        return json({ ok: true });
      },
    },
  },
});
