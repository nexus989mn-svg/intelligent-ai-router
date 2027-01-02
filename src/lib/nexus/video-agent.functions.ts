// Agente de vídeo: roteiro -> cenas -> gera cada clipe (Kaggle HD) -> monta um vídeo só.
// A Nexus guarda o pedido e dispara o GitHub Actions (tools/nexus-videoagent/agent.mjs),
// que faz a orquestração (mesmo esquema dos filmes em código). Segredo: GITHUB_FILM_TOKEN.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { dispatchFilm } from "./film.functions";

export const VIDEO_STYLES = ["anime", "manhwa", "ghibli", "comic", "cinematic", "3d"] as const;

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

export const videoAgentInput = z.object({
  style: z.enum(VIDEO_STYLES),
  roteiro: z.string().trim().min(5).max(4000),
  seconds: z.number().int().min(8).max(60).default(24),
  model: z.enum(["ltx", "cog"]).default("ltx"),
  // referência de personagem (data URL ou URL https): vira o 1º frame de cada cena (I2V).
  referenceUrl: z.string().max(8_000_000).optional(),
  smooth: z.boolean().default(true), // suavizar movimento (interpolar p/ 24fps)
  upscale: z.boolean().default(false), // dobrar resolução
});

export async function videoAgentCreateCore(
  data: z.infer<typeof videoAgentInput>,
  userId: string | null = null,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const jobToken = [...crypto.getRandomValues(new Uint8Array(24))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const { sha256Hex } = await import("@/routes/api/public/film/job");
  const { data: job, error } = await db
    .from("mq_jobs")
    .insert({
      kind: "video_agent",
      prompt: data.roteiro,
      status: "queued",
      provider_slug: "github-actions",
      model: `video-agent/${data.style}`,
      source: "video_agent",
      created_by: userId,
      meta: {
        style: data.style,
        seconds: data.seconds,
        vmodel: data.model,
        ref: data.referenceUrl ?? null,
        smooth: data.smooth,
        upscale: data.upscale,
        seed: Math.floor(Math.random() * 2_000_000_000), // seed fixa: cenas combinam entre si
        stage: "na fila",
        token_hash: await sha256Hex(jobToken),
      },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const d = await dispatchFilm(job.id, jobToken, process.env, fetch, "nexus-videoagent.yml");
  if (!d.ok) {
    await db
      .from("mq_jobs")
      .update({ status: "failed", error: d.error, finished_at: new Date().toISOString() })
      .eq("id", job.id);
    throw new Error(d.error);
  }
  return { id: job.id as string };
}

export const videoAgentCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => videoAgentInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return videoAgentCreateCore(data, ((context as any)?.userId as string) ?? null);
  });

export const videoAgentList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("mq_jobs")
      .select("id, prompt, status, error, output_url, meta, created_at, finished_at")
      .eq("kind", "video_agent")
      .order("created_at", { ascending: false })
      .limit(20);
    return { rows: data ?? [], ready: Boolean(process.env.GITHUB_FILM_TOKEN) };
  });
