// Agente de imagem: roteiro -> cenas -> gera cada imagem (Kaggle notebook 1) com o MESMO personagem.
// Com imagem de referência usa IP-Adapter (copia o personagem). Mesmas skills de estilo do agente de vídeo.
// A Nexus guarda o pedido e dispara o GitHub Actions (tools/nexus-imageagent/agent.mjs). Segredo: GITHUB_FILM_TOKEN.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { dispatchFilm } from "./film.functions";

export const IMAGE_STYLES = ["anime", "manhwa", "ghibli", "comic", "cinematic", "3d"] as const;

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

export const imageAgentInput = z.object({
  style: z.enum(IMAGE_STYLES),
  roteiro: z.string().trim().min(5).max(4000),
  count: z.number().int().min(1).max(8).default(4),
  model: z.enum(["sdxl", "real", "flux"]).default("sdxl"),
  // referência de personagem (data URL ou URL https). Opcional.
  referenceUrl: z.string().max(8_000_000).optional(),
  scale: z.number().min(0).max(1).default(0.65),
});

export async function imageAgentCreateCore(
  data: z.infer<typeof imageAgentInput>,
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
      kind: "image_agent",
      prompt: data.roteiro,
      status: "queued",
      provider_slug: "github-actions",
      model: `image-agent/${data.style}`,
      source: "image_agent",
      created_by: userId,
      meta: {
        style: data.style,
        count: data.count,
        imodel: data.model,
        ref: data.referenceUrl ?? null,
        scale: data.scale,
        seed: Math.floor(Math.random() * 2_000_000_000), // seed fixa: cenas combinam entre si
        images: [],
        stage: "na fila",
        token_hash: await sha256Hex(jobToken),
      },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const d = await dispatchFilm(job.id, jobToken, process.env, fetch, "nexus-imageagent.yml");
  if (!d.ok) {
    await db
      .from("mq_jobs")
      .update({ status: "failed", error: d.error, finished_at: new Date().toISOString() })
      .eq("id", job.id);
    throw new Error(d.error);
  }
  return { id: job.id as string };
}

export const imageAgentCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => imageAgentInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return imageAgentCreateCore(data, ((context as any)?.userId as string) ?? null);
  });

export const imageAgentList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("mq_jobs")
      .select("id, prompt, status, error, meta, created_at, finished_at")
      .eq("kind", "image_agent")
      .order("created_at", { ascending: false })
      .limit(20);
    return { rows: data ?? [], ready: Boolean(process.env.GITHUB_FILM_TOKEN) };
  });
