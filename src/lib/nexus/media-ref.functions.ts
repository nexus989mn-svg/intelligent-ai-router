// Referências de imagem, vídeo e 3D (aba Imagem & Vídeo e Gerador 3D).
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
const Target = z.enum(["image", "video", "3d"]);

export const mediaRefCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        target: Target,
        images: z.array(z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(1_500_000)).min(1).max(8),
        hashes: z.array(z.string().regex(/^[0-9a-f]{16}$/)).max(400),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const images = data.images.map((u) => {
      const m = /^data:([^;]+);base64,(.+)$/s.exec(u)!;
      return { mime: m[1]!, bytes: Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0)) };
    });
    const { writeMediaStudy } = await import("./media-ref.server");
    const w = await writeMediaStudy(admin, data.target, data.name, images);
    const { data: row, error } = await admin
      .from("mq_jobs")
      .insert({
        kind: "media_ref",
        prompt: data.name,
        status: "succeeded",
        model: w.model,
        source: "media_ref",
        created_by: (context as any).userId ?? null,
        finished_at: new Date().toISOString(),
        meta: { target: data.target, study: w.study, style_prompt: w.style, negative: w.negative, hashes: data.hashes, active: true, always: false },
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string, ...w };
  });

export const mediaRefList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ target: Target }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { mediaRefs } = await import("./media-ref.server");
    return { refs: (await mediaRefs(await db(), data.target)).map(({ hashes, ...r }) => ({ ...r, images: hashes.length })) };
  });

export const mediaRefUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), active: z.boolean().optional(), always: z.boolean().optional(), remove: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: j } = await admin.from("mq_jobs").select("kind, meta").eq("id", data.id).single();
    if (j?.kind !== "media_ref") throw new Error("Referência não encontrada.");
    if (data.remove) await admin.from("mq_jobs").delete().eq("id", data.id);
    else
      await admin
        .from("mq_jobs")
        .update({ meta: { ...j.meta, ...(data.active !== undefined ? { active: data.active } : {}), ...(data.always !== undefined ? { always: data.always } : {}) } })
        .eq("id", data.id);
    return { ok: true };
  });

export const mediaCopyCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ target: Target, hash: z.string().regex(/^[0-9a-f]{16}$/) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { closestRef } = await import("./media-ref.server");
    return { closest: await closestRef(await db(), data.target, data.hash) };
  });
