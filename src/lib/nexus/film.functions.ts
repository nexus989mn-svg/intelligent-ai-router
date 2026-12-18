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
) {
  const token = env.GITHUB_FILM_TOKEN?.trim();
  if (!token) return { ok: false, error: "Falta o segredo GITHUB_FILM_TOKEN na Nexus" };
  const repo = env.GITHUB_FILM_REPO?.trim() || "nexus989mn-svg/intelligent-ai-router";
  const refs = env.GITHUB_FILM_REF?.trim() ? [env.GITHUB_FILM_REF.trim()] : ["main", "master"];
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

export const filmCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        style: z.string().refine((s) => STYLE_SLUGS.has(s), "Estilo desconhecido"),
        topic: z.string().trim().min(5).max(1500),
        seconds: z.number().int().min(10).max(90).default(30),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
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
        created_by: context.userId,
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
    z.object({ voiceId: z.string().uuid(), text: z.string().trim().min(1).max(3000), language: z.string().max(10).default("pt") }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: voice } = await db.from("mq_voices").select("id, name, sample_url").eq("id", data.voiceId).maybeSingle();
    if (!voice?.sample_url) throw new Error("Essa voz não tem amostra gravada");
    const jobToken = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const { sha256Hex } = await import("@/routes/api/public/film/job");
    const { data: job, error } = await db
      .from("mq_jobs")
      .insert({
        kind: "voice_gh",
        prompt: data.text,
        status: "queued",
        provider_slug: "github-actions",
        model: "omnivoice-brpt",
        source: "voice",
        created_by: context.userId,
        meta: { voice_id: voice.id, voice_name: voice.name, ref_url: voice.sample_url, language: data.language, stage: "na fila", token_hash: await sha256Hex(jobToken) },
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const d = await dispatchFilm(job.id, jobToken, process.env, fetch, "nexus-voice.yml");
    if (!d.ok) {
      await db.from("mq_jobs").update({ status: "failed", error: d.error, finished_at: new Date().toISOString() }).eq("id", job.id);
      throw new Error(d.error);
    }
    return { id: job.id as string };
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
