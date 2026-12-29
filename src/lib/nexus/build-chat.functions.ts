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
    const { asUser } = await import("./access.server");
    return asUser(context as any, "build", async () => {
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
  });

/** Situação ao vivo de uma construção (linha do tempo, prévia, entrega). */
export const projectStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    // V42: só o dono do projeto (ou o admin) acompanha
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "build");
    const cols = "id, prompt, status, error, output_url, meta, created_at, finished_at, created_by";
    const { data: first } = await (await db()).from("mq_jobs").select(cols).eq("id", data.id).eq("kind", "build").maybeSingle();
    if (!first || (!acc.isAdmin && first.created_by !== acc.userId)) return null;
    // V51: o cartão do projeto é UM só — mostra sempre a versão mais nova (ajustes e refações aparecem nele)
    const rootId = (first.meta?.root_id as string | undefined) ?? first.id;
    const { data: newest } = await (await db())
      .from("mq_jobs")
      .select(cols)
      .eq("kind", "build")
      .or(`id.eq.${rootId},meta->>root_id.eq.${rootId}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const j = newest && (acc.isAdmin || newest.created_by === acc.userId) ? newest : first;
    const m = j.meta ?? {};
    // V63.6: rota de segurança (vigia). Se a máquina do GitHub não começa ou trava, o job ficava preso
    // "na fila"/"running" pra sempre e entupia a fila. Aqui, quando passa do tempo sem sinal de vida,
    // o job vira "falhou" sozinho — a fila destrava e o "tentar de novo" funciona na hora.
    if (["queued", "running"].includes(j.status as string)) {
      const evs = Array.isArray(m.events) ? m.events : [];
      const createdMs = new Date(j.created_at as string).getTime();
      const lastMs = evs.length ? new Date(evs[evs.length - 1].at).getTime() : createdMs;
      const silentMin = (Date.now() - Math.max(lastMs, createdMs)) / 60000;
      const totalMin = (Date.now() - createdMs) / 60000;
      // na fila sem começar por 10 min = máquina não pegou; rodando e mudo por 20 min, ou passando de 100 min = travou
      const stale = j.status === "queued" ? totalMin > 10 : silentMin > 20 || totalMin > 100;
      if (stale) {
        const motivo = "A máquina do GitHub não respondeu a tempo (vigia de segurança). Confira se o Actions está liberado e clique em Tentar de novo.";
        await (await db()).from("mq_jobs").update({ status: "failed", error: motivo, finished_at: new Date().toISOString(), meta: { ...m, stage: "falhou" } }).eq("id", j.id);
        j.status = "failed";
        (j as any).error = motivo;
        (j as any).finished_at = new Date().toISOString();
      }
    }
    // V35: pedido anotado durante a construção já virou o próximo ajuste → a tela mostra a mensagem nova
    let nextMessage: any = null;
    if (m.queued_message_id) {
      const { data: nm } = await (await db()).from("nexus_messages").select("id, role, content, attachments, meta, created_at").eq("id", m.queued_message_id).maybeSingle();
      nextMessage = nm ?? null;
    }
    return {
      queuedCount: Array.isArray(m.queued) ? m.queued.length : 0,
      nextMessage,
      id: j.id as string,
      rootId,
      versions: await (async () => {
        const { count } = await (await db()).from("mq_jobs").select("id", { count: "exact", head: true }).eq("kind", "build").or(`id.eq.${rootId},meta->>root_id.eq.${rootId}`);
        return count ?? 1;
      })(),
      name: j.prompt as string,
      status: j.status as string,
      error: (j.error as string | null) ?? null,
      stage: (m.stage as string | null) ?? null,
      events: (Array.isArray(m.events) ? m.events : []) as { at: string; kind: string; text: string; files?: string[]; code?: string; path?: string }[],
      preview: await (await import("./build.functions")).stablePreview(await db(), j),
      previewVersion: Number(m.preview_version) || 0,
      zipUrl: (await import("./project-zip")).namedZipUrl(j.output_url as string | null, (m.plan?.name as string | undefined) ?? (j.prompt as string), (j.finished_at as string | null) ?? (j.created_at as string)),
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

/** Tentar de novo uma construção que falhou (mesmo plano, mesmas fotos). */
export const projectRetry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid(), conversationId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { asUser } = await import("./access.server");
    return asUser(context as any, "build", async (acc) => {
    const admin = await db();
    const { data: conv } = await admin.from("nexus_conversations").select("user_id").eq("id", data.conversationId).maybeSingle();
    if (conv?.user_id !== (context as any).userId) throw new Error("Conversa não encontrada.");
    const { data: j } = await admin.from("mq_jobs").select("kind, status, meta, created_by").eq("id", data.jobId).single();
    // V42: só o dono (ou o admin) refaz
    if (j?.kind !== "build" || (!acc.isAdmin && j.created_by !== acc.userId)) throw new Error("Projeto não encontrado.");
    if (j.status !== "failed") throw new Error("Só dá para tentar de novo um projeto que falhou.");
    const F = await import("./build.functions");
    const r = await F.buildStartCore(
      F.buildStartInput.parse({
        type: j.meta.type,
        brief: j.meta.brief,
        plan: j.meta.plan,
        // V45: se esta tentativa perdeu as fotos, busca as que foram enviadas na conversa
        assets: (j.meta.assets ?? []).length ? j.meta.assets : await (await import("./build-chat.server")).conversationAssets(admin, data.conversationId),
        visual: j.meta.visual ?? "",
        ...(j.meta.adjust_of ? { adjustOf: j.meta.adjust_of, changes: j.meta.changes ?? "ajuste" } : {}),
      }),
      (context as any).userId ?? null,
    );
    const { data: msg } = await admin
      .from("nexus_messages")
      .insert({
        conversation_id: data.conversationId,
        role: "assistant",
        content: "Tentando de novo com o mesmo plano; acompanhe abaixo.",
        meta: { tool: "project", phase: "build", ok: true, jobId: r.id, type: j.meta.type, plan: j.meta.plan },
      })
      .select("id, role, content, attachments, meta, created_at")
      .single();
    return { message: msg };
  });
  });

/** V63.7: cancelar um pedido em andamento (na fila ou construindo). Marca como falho na hora;
 * a máquina do GitHub, se ainda estiver rodando, é ignorada (o resultado dela não é aplicado). */
export const projectCancel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { asUser } = await import("./access.server");
    return asUser(context as any, "build", async (acc) => {
      const admin = await db();
      const { data: j } = await admin.from("mq_jobs").select("kind, status, meta, created_by").eq("id", data.jobId).single();
      if (j?.kind !== "build" || (!acc.isAdmin && j.created_by !== acc.userId)) throw new Error("Projeto não encontrado.");
      if (!["queued", "running"].includes(j.status as string)) throw new Error("Esse pedido já terminou.");
      await admin
        .from("mq_jobs")
        .update({ status: "failed", error: "Cancelado por você.", finished_at: new Date().toISOString(), meta: { ...(j.meta ?? {}), stage: "cancelado", queued: [], queued_message_id: null } })
        .eq("id", data.jobId);
      return { ok: true };
    });
  });
