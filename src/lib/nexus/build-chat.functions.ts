// Ações do modo projeto no chat: aprovar o plano e acompanhar a construção ao vivo.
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

/** Aprovar o plano de uma resposta do chat: começa a construção e responde na conversa. */
export const projectApprove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ messageId: z.number().int().positive() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: m } = await admin.from("nexus_messages").select("id, conversation_id, meta").eq("id", data.messageId).single();
    const { data: conv } = await admin.from("nexus_conversations").select("user_id").eq("id", m?.conversation_id).maybeSingle();
    if (!m || m.meta?.tool !== "project" || m.meta?.phase !== "plan" || conv?.user_id !== (context as any).userId) throw new Error("Plano não encontrado.");
    if (m.meta.approved) throw new Error("Esse plano já foi aprovado.");
    const F = await import("./build.functions");
    const r = await F.buildStartCore(
      F.buildStartInput.parse({
        type: m.meta.type,
        brief: m.meta.brief,
        plan: m.meta.plan,
        assets: m.meta.assets ?? [],
        visual: m.meta.visual ?? "",
      }),
      (context as any).userId ?? null,
    );
    await admin.from("nexus_messages").update({ meta: { ...m.meta, approved: true, jobId: r.id } }).eq("id", m.id);
    const { data: msg } = await admin
      .from("nexus_messages")
      .insert({
        conversation_id: m.conversation_id,
        role: "assistant",
        content: r.fromModel
          ? "Plano aprovado. Construindo com o que a Nexus já aprendeu nos estudos; acompanhe abaixo."
          : "Plano aprovado. Construindo agora; acompanhe abaixo.",
        meta: { tool: "project", phase: "build", ok: true, jobId: r.id, type: m.meta.type, plan: m.meta.plan },
      })
      .select("id, role, content, attachments, meta, created_at")
      .single();
    await admin.from("nexus_conversations").update({ updated_at: new Date().toISOString() }).eq("id", m.conversation_id);
    return { message: msg };
  });

/** Situação ao vivo de uma construção (linha do tempo, prévia, entrega). */
export const projectStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: j } = await (await db())
      .from("mq_jobs")
      .select("id, prompt, status, error, output_url, meta, created_at, finished_at")
      .eq("id", data.id)
      .eq("kind", "build")
      .maybeSingle();
    if (!j) return null;
    const m = j.meta ?? {};
    return {
      id: j.id as string,
      name: j.prompt as string,
      status: j.status as string,
      error: (j.error as string | null) ?? null,
      stage: (m.stage as string | null) ?? null,
      events: (Array.isArray(m.events) ? m.events : []) as { at: string; kind: string; text: string; files?: string[]; code?: string; path?: string }[],
      preview: m.preview_ok && m.preview_key ? `/api/public/preview/${j.id}/${m.preview_key}/` : null,
      previewVersion: Number(m.preview_version) || 0,
      zipUrl: (j.output_url as string | null) ?? null,
      shots: (m.shots ?? {}) as Record<string, string>,
      buildOk: m.build_ok ?? null,
      approved: m.approved === true,
      audit: m.audit_summary ?? null,
      auditId: m.audit_id ?? null,
      copy: m.copy ?? null,
      lessons: (m.lessons ?? []) as string[],
      startedAt: j.created_at as string,
      finishedAt: (j.finished_at as string | null) ?? null,
    };
  });
