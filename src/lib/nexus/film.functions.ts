// Filmes em código (Lemo-Opuscar): a Nexus guarda o pedido e dispara o GitHub Actions que faz o vídeo.
// Segredo na Nexus: GITHUB_FILM_TOKEN (token do GitHub com permissão de Actions no repositório).
// Opcionais: GITHUB_FILM_REPO (padrão nexus989mn-svg/intelligent-ai-router) e GITHUB_FILM_REF (padrão main).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import styles from "./film-styles.json";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
const STYLE_SLUGS = new Set((styles as { slug: string }[]).map((s) => s.slug));

/** Dispara o workflow; tenta main e depois master (o nome do ramo varia). */
export async function dispatchFilm(
  jobId: string,
  jobToken: string,
  env = process.env,
  f: typeof fetch = fetch,
  workflow = "nexus-film.yml",
  // V42: máquina do GitHub do próprio membro (repositório e chave dele)
  github?: { token: string; repo: string } | null,
) {
  const token = github?.token ?? env.GITHUB_FILM_TOKEN?.trim();
  if (!token) return { ok: false, error: "Falta o segredo GITHUB_FILM_TOKEN na Nexus" };
  const repo = github?.repo ?? (env.GITHUB_FILM_REPO?.trim() || "nexus989mn-svg/intelligent-ai-router");
  const refs = github ? ["main", "master"] : env.GITHUB_FILM_REF?.trim() ? [env.GITHUB_FILM_REF.trim()] : ["main", "master"];
  let last = "";
  for (const ref of refs) {
    const r = await f(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "nexus-ia",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref, inputs: { job_id: jobId, job_token: jobToken } }),
    });
    if (r.status === 204) return { ok: true as const };
    last = `GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`;
    if (r.status !== 422) break; // 422 = ramo não existe: tenta o próximo
  }
  return { ok: false, error: last };
}

export const filmCreateInput = z
      .object({
        style: z.string().refine((s) => STYLE_SLUGS.has(s), "Estilo desconhecido"),
        topic: z.string().trim().min(5).max(1500),
        seconds: z.number().int().min(10).max(90).default(30),
      });

export async function filmCreateCore(data: z.infer<typeof filmCreateInput>, userId: string | null = null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  // token só deste filme: o GitHub usa ele para falar com a Nexus (lá não precisa de segredo)
  const jobToken = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const { sha256Hex } = await import("@/routes/api/public/film/job");
  const { data: job, error } = await db
    .from("mq_jobs")
    .insert({
      kind: "film",
      prompt: data.topic,
      status: "queued",
      provider_slug: "github-actions",
      model: `lemo-opuscar/${data.style}`,
      source: "film",
      created_by: userId,
      meta: { style: data.style, seconds: data.seconds, stage: "na fila", token_hash: await sha256Hex(jobToken) },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const d = await dispatchFilm(job.id, jobToken);
  if (!d.ok) {
    await db
      .from("mq_jobs")
      .update({ status: "failed", error: d.error, finished_at: new Date().toISOString() })
      .eq("id", job.id);
    throw new Error(d.error);
  }
  return { id: job.id as string };
}

export const filmCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => filmCreateInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return filmCreateCore(data, ((context as any)?.userId as string) ?? null);
  });

export const filmList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("mq_jobs")
      .select("id, prompt, status, error, output_url, meta, created_at, finished_at")
      .eq("kind", "film")
      .order("created_at", { ascending: false })
      .limit(20);
    return { rows: data ?? [], ready: Boolean(process.env.GITHUB_FILM_TOKEN) };
  });

// ---------------- voz em português (OmniVoice pt-BR no GitHub Actions) ----------------
export const voiceGhCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        voiceId: z.string().uuid(),
        text: z.string().trim().min(1).max(3000),
        language: z.string().max(10).default("pt"),
        engine: z.enum(["base", "pt"]).default("base"),
        refText: z.string().trim().max(600).default(""),
        clean: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: voice } = await db.from("mq_voices").select("id, name, sample_url").eq("id", data.voiceId).maybeSingle();
    if (!voice?.sample_url) throw new Error("Essa voz não tem amostra gravada");
    const { createGhJob } = await import("./gh-jobs.server");
    return createGhJob(db, {
      kind: "voice_gh",
      prompt: data.text,
      model: data.engine === "pt" ? "omnivoice-brpt" : "omnivoice",
      source: "voice",
      workflow: "nexus-voice.yml",
      createdBy: context.userId,
      meta: {
        voice_id: voice.id,
        voice_name: voice.name,
        ref_url: voice.sample_url,
        language: data.language,
        engine: data.engine,
        ref_text: data.refText,
        clean: data.clean,
      },
    });
  });

export const voiceGhList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("mq_jobs")
      .select("id, prompt, status, error, output_url, meta, created_at")
      .eq("kind", "voice_gh")
      .order("created_at", { ascending: false })
      .limit(8);
    return { rows: data ?? [], ready: Boolean(process.env.GITHUB_FILM_TOKEN) };
  });

/** Limpa de uma vez as vozes que ainda não passaram pela limpeza automática. */
export const voicePrepAll = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: voices } = await db.from("mq_voices").select("id, name, sample_url, provider").eq("provider", "free");
    const { data: done } = await db.from("mq_jobs").select("meta").eq("kind", "voice_prep").in("status", ["succeeded", "queued", "running"]);
    const skip = new Set((done ?? []).map((r: any) => r.meta?.voice_id));
    const { startVoicePrep } = await import("./gh-jobs.server");
    let started = 0;
    for (const v of voices ?? []) {
      if (skip.has(v.id) || !v.sample_url) continue;
      if (await startVoicePrep(db, v)) started++;
    }
    return { started };
  });
