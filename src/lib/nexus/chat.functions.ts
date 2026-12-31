// Nexus IA — chat central (somente admin). Conversas salvas, anexos, skills e ferramentas.
// Mantém a função nexusChat original (compatível) e acrescenta as novas.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { ChatMessage } from "./adapters";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

// ---------------- compatível com a versão anterior ----------------
export const nexusChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { messages: ChatMessage[]; temperature?: number }) => {
    if (!d || !Array.isArray(d.messages) || d.messages.length === 0)
      throw new Error("messages required");
    return d;
  })
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runGateway } = await import("./gateway");
    const result = await runGateway(supabaseAdmin, {
      messages: data.messages,
      temperature: data.temperature,
    });
    if (!result.ok)
      return {
        ok: false as const,
        error: result.error,
        attempts: result.attempts,
        tried: result.tried,
      };
    return {
      ok: true as const,
      text: result.text,
      provider: result.provider_slug,
      providerName: result.provider_name,
      model: result.model,
      latencyMs: result.latency_ms,
      attempts: result.attempts,
    };
  });

// ---------------- conversas ----------------
// V42: cada um vê só as próprias conversas (filtro pelo dono no servidor). O admin pode abrir as de um
// membro (userId) em modo leitura, pelo painel de Membros.
async function svc() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
export const chatListConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid().optional() }).optional().parse(d))
  .handler(async ({ context, data }) => {
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "chat");
    const owner = acc.isAdmin && data?.userId ? data.userId : acc.userId;
    const { data: rows, error } = await (await svc())
      .from("nexus_conversations")
      .select("id, title, pinned, updated_at, agent_slug")
      .eq("user_id", owner)
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) return { rows: [], error: error.message };
    return { rows: rows ?? [], error: null };
  });

async function ownConversation(context: any, id: string, allowAdminRead = false) {
  const { requireFeature } = await import("./access.server");
  const acc = await requireFeature(context, "chat");
  const db = await svc();
  const { data: conv } = await db.from("nexus_conversations").select("user_id").eq("id", id).maybeSingle();
  if (!conv || (conv.user_id !== acc.userId && !(allowAdminRead && acc.isAdmin))) throw new Error("Conversa não encontrada");
  return db;
}

export const chatGetConversation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await ownConversation(context, data.id, true);
    const { data: rows, error } = await db
      .from("nexus_messages")
      .select("id, role, content, attachments, meta, created_at")
      .eq("conversation_id", data.id)
      .order("id", { ascending: true })
      .limit(400);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const chatDeleteConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await ownConversation(context, data.id);
    const { error } = await db.from("nexus_conversations").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const chatRenameConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        title: z.string().min(1).max(120),
        pinned: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await ownConversation(context, data.id);
    const patch: any = { title: data.title };
    if (typeof data.pinned === "boolean") patch.pinned = data.pinned;
    const { error } = await db.from("nexus_conversations").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------------- enviar mensagem ----------------
const Attachment = z.object({
  kind: z.enum(["image", "text"]),
  name: z.string().max(200),
  /** imagem: data URL (até ~4 MB); texto: conteúdo do arquivo */
  data: z.string().max(5_600_000),
  /** modo projeto: "site" (vai para o site) ou "ref" (só referência de estilo) */
  mode: z.enum(["site", "ref"]).optional(),
});

const SendInput = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  message: z.string().max(20_000),
  attachments: z.array(Attachment).max(4).default([]),
  tool: z.enum(["chat", "image", "voice", "video", "web", "agent", "project"]).default("chat"),
  /** conversar com um agente criado pela Nexus */
  agentSlug: z.string().max(60).nullable().optional(),
  /** navegação automática quando o pedido pede informação atual */
  autoWeb: z.boolean().default(true),
  skills: z.array(z.string().max(80)).max(3).default([]),
  autoSkills: z.boolean().default(true),
  /** refaz a última resposta da conversa (sem repetir a mensagem do usuário) */
  regenerate: z.boolean().default(false),
  /** Quando ligado, pedidos com skill priorizam os modelos Claude do Nexus X e seus fallbacks. */
  nexusX: z.boolean().default(false),
  /** Compatibilidade com clientes antigos do Puter; não altera a fila normal. */
  puter: z.boolean().default(false),
  /** Modo Turbo: planeja, faz em passos, confere e junta (mais chamadas, resultado melhor) */
  turbo: z.boolean().default(false),
  /** usar a biblioteca (RAG) nesta conversa */
  library: z.boolean().default(true),
});

function titleFrom(text: string) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || "Nova conversa";
}

/** Detecta pedidos diretos de mídia em linguagem natural (sem gastar IA). */
export function detectToolIntent(text: string): "image" | "voice" | "video" | null {
  const t = text.toLowerCase();
  if (/^\/(imagem|img|image)\b/.test(t)) return "image";
  if (/^\/(voz|audio|áudio|tts)\b/.test(t)) return "voice";
  if (/^\/(video|vídeo)\b/.test(t)) return "video";
  if (
    /\b(gera|gere|gerar|cria|crie|criar|faz|faça|fazer|desenha|desenhe)\b.{0,24}\b(imagem|foto|ilustra[çc][ãa]o|arte)\b/.test(
      t,
    )
  )
    return "image";
  if (/\b(gera|gere|gerar|cria|crie|criar|faz|faça)\b.{0,24}\b(v[íi]deo)\b/.test(t)) return "video";
  if (
    /\b(l[êe]|leia|fala|fale|narra|narre)\b.{0,20}\b(em voz alta|em [áa]udio|esse texto|isso)\b/.test(
      t,
    )
  )
    return "voice";
  return null;
}

export const chatSend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const v = SendInput.parse(d);
    if (!v.regenerate && !v.message.trim() && !v.attachments.length)
      throw new Error("Mensagem vazia");
    if (v.regenerate && !v.conversationId) throw new Error("Nada para regenerar");
    return v;
  })
  .handler(async ({ context, data }) => {
    // V42: admin ou membro com "Chat" liberado; tudo roda no escopo de IA de quem pediu
    const { asUser } = await import("./access.server");
    return asUser(context as any, "chat", async (acc) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    // conversa
    let conversationId = data.conversationId ?? null;
    if (!conversationId) {
      const { data: conv, error } = await db
        .from("nexus_conversations")
        .insert({
          user_id: context.userId,
          title: titleFrom(data.message || data.attachments[0]?.name || ""),
          agent_slug: data.agentSlug ?? null,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      conversationId = conv.id as string;
    } else {
      const { data: own } = await db
        .from("nexus_conversations")
        .select("user_id")
        .eq("id", conversationId)
        .maybeSingle();
      if (!own || own.user_id !== context.userId) throw new Error("Conversa não encontrada");
    }

    // Regenerar: apaga a(s) resposta(s) depois da última mensagem do usuário e responde de novo.
    let skipUserInsert = false;
    if (data.regenerate) {
      const { data: lastUser } = await db
        .from("nexus_messages")
        .select("id, content, meta")
        .eq("conversation_id", conversationId)
        .eq("role", "user")
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!lastUser) throw new Error("Nada para regenerar");
      {
        // a resposta refeita conta como ruim no aprendizado
        const { data: gone } = await db
          .from("nexus_messages")
          .select("id")
          .eq("conversation_id", conversationId)
          .gt("id", lastUser.id);
        const { penalize } = await import("./study.server");
        if (acc.isAdmin) await penalize(db, (gone ?? []).map((m: any) => Number(m.id)));
      }
      await db
        .from("nexus_messages")
        .delete()
        .eq("conversation_id", conversationId)
        .gt("id", lastUser.id);
      data.message = String(lastUser.content ?? "");
      const prevTool = lastUser.meta?.tool;
      if (prevTool && ["chat", "image", "voice", "video", "web", "project"].includes(prevTool))
        data.tool = prevTool;
      skipUserInsert = true;
    }

    const savedAttachments = data.attachments.map((a) => ({
      kind: a.kind,
      name: a.name,
      ...(a.mode ? { mode: a.mode } : {}),
      // imagens pequenas ficam no histórico; textos guardam só o começo
      preview:
        a.kind === "image" ? (a.data.length < 900_000 ? a.data : null) : a.data.slice(0, 400),
    }));
    if (!skipUserInsert && data.conversationId) {
      // seguiu a conversa sem refazer: as respostas anteriores foram aceitas
      const { acceptPrevious } = await import("./study.server");
      if (acc.isAdmin) await acceptPrevious(db, conversationId);
    }
    if (!skipUserInsert)
      await db.from("nexus_messages").insert({
        conversation_id: conversationId,
        role: "user",
        content: data.message,
        attachments: savedAttachments.length ? savedAttachments : null,
        meta: { tool: data.tool },
      });

    const { detectAgentRequest } = await import("./agents/agents");
    // V59.1: conversa que já tem projeto construído → o que o dono escreve é sobre o projeto
    // (a Atendente decide se responde, pergunta ou corrige). Agente novo só com pedido explícito.
    let hasProject = false;
    if (!data.agentSlug && data.tool === "chat" && conversationId) {
      const { data: built } = await db
        .from("nexus_messages")
        .select("id")
        .eq("conversation_id", conversationId)
        .eq("role", "assistant")
        .contains("meta", { tool: "project", phase: "build" })
        .limit(1);
      hasProject = Boolean(built?.length);
    }
    const explicitAgent = /\b(cri[ae]r?|mont[ae]r?|fa[zç]a?)\s+(um|uma|o|a|meu|novo)?\s*agente\b/i.test(String(data.message));
    const agentRequest =
      !data.agentSlug &&
      (data.tool === "agent"
        ? data.message
        : data.tool === "chat" && (!hasProject || explicitAgent)
          ? detectAgentRequest(data.message)
          : null);
    const { detectProjectIntent, isQuestion } = await import("./build-chat.server");
    // V36: no meio da entrevista (ou com plano ainda não aprovado), a resposta do dono continua no modo projeto
    let projectSticky = false;
    if (!agentRequest && data.tool === "chat" && conversationId) {
      const { data: lastA } = await db
        .from("nexus_messages")
        .select("meta")
        .eq("conversation_id", conversationId)
        .eq("role", "assistant")
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      const lm = (lastA as any)?.meta;
      projectSticky =
        (lm?.tool === "project" && (lm.phase === "interview" || (lm.phase === "plan" && !lm.approved && !isQuestion(data.message)))) ||
        // V58.3: "sim" depois de "quer que eu corrija?" volta para o projeto
        Boolean(lm?.pendingChange && /^(sim|s|pode|pode sim|corrige|corrija|arruma|manda|bora|vai|faz|ok|beleza|blz|isso|claro|quero)\b/i.test(String(data.message).trim()));
    }
    const tool = agentRequest
      ? "agent"
      : data.tool !== "chat"
        ? data.tool
        : projectSticky || (hasProject && !detectToolIntent(data.message)) || detectProjectIntent(data.message)
          ? "project"
          : (detectToolIntent(data.message) ?? "chat");
    const started = Date.now();

    // V42: ferramenta que o admin não liberou para este membro → aviso no chat, sem executar nada
    const needs: Record<string, string> = { project: "build", agent: "agents", image: "media_queue", voice: "voice_queue", video: "media_queue" };
    if (!acc.isAdmin && needs[tool] && !acc.features.has(needs[tool]!)) {
      const { data: msg } = await db
        .from("nexus_messages")
        .insert({ conversation_id: conversationId, role: "assistant", content: "Essa função ainda não está liberada para a sua conta. Peça ao administrador.", meta: { tool: "chat", ok: false, blocked: tool } })
        .select("id, role, content, attachments, meta, created_at")
        .single();
      return { conversationId, message: msg };
    }

    // ---------- criar site ou sistema (plano → aprovar → construção ao vivo) ----------
    let projectPassthrough = false;
    let projectNote = ""; // V58.3: a conversa normal responde sabendo de qual projeto o dono está falando
    let projectPending: string | undefined;
    if (tool === "project") {
      const { projectChatTurn } = await import("./build-chat.server");
      let content = "";
      let meta: any;
      try {
        const r = await projectChatTurn(db, { conversationId: conversationId!, message: data.message, attachments: data.attachments, userId: context.userId, nexusX: data.nexusX });
        content = r.content;
        meta = { ...r.meta, latencyMs: Date.now() - started };
        projectPassthrough = Boolean(r.passthrough); // V35: pergunta durante a construção → resposta normal
        projectNote = r.projectNote ?? "";
        projectPending = r.pendingChange;
      } catch (e: any) {
        content = `Não consegui montar agora: ${String(e?.message ?? e).slice(0, 300)}`;
        meta = { tool: "project", phase: "info", ok: false };
      }
      if (!projectPassthrough) {
      const { data: msg } = await db
        .from("nexus_messages")
        .insert({ conversation_id: conversationId, role: "assistant", content, meta })
        .select("id, role, content, attachments, meta, created_at")
        .single();
      await db.from("nexus_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      return { conversationId, message: msg };
      }
    }

    // ---------- criar agente ----------
    if (tool === "agent") {
      const { draftAgent } = await import("./agents/builder.server");
      let content: string;
      let meta: any;
      try {
        const d = await draftAgent(db, String(agentRequest || data.message));
        content = [
          `Montei o agente **${d.agent.name}** — ${d.agent.role}.`,
          d.review.score ? `No autoteste ele tirou **${d.review.score}/10**.` : "",
          d.proposals.length
            ? `Ele precisa de ${d.proposals.length} skill(s) nova(s): revise e aprove no cartão.`
            : "",
          "Confira os detalhes e toque em **Salvar agente** para ativá-lo.",
        ]
          .filter(Boolean)
          .join(" ");
        meta = { tool: "agent", ok: true, draft: d, latencyMs: Date.now() - started };
      } catch (e: any) {
        content = `Não consegui montar o agente agora: ${String(e?.message ?? e).slice(0, 200)}`;
        meta = { tool: "agent", ok: false };
      }
      const { data: msg } = await db
        .from("nexus_messages")
        .insert({ conversation_id: conversationId, role: "assistant", content, meta })
        .select("id, role, content, attachments, meta, created_at")
        .single();
      await db
        .from("nexus_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);
      return { conversationId, message: msg };
    }

    // ---------- ferramentas de mídia ----------
    if (tool === "image" || tool === "voice" || tool === "video") {
      const { runMedia } = await import("./media/router");
      const prompt = data.message.replace(/^\/\S+\s*/, "").trim();
      const r = await runMedia(db, {
        kind: tool === "voice" ? "tts" : tool,
        prompt: tool === "voice" ? undefined : prompt,
        text: prompt,
        language: "pt",
        source: "nexus-chat",
        createdBy: context.userId,
      });
      const content = r.ok
        ? tool === "image"
          ? "Pronto! Aqui está a imagem."
          : tool === "video"
            ? "Pronto! Aqui está o vídeo."
            : "Pronto! Aqui está o áudio."
        : `Não consegui gerar agora: ${r.error ?? "falha na fila"}`;
      const meta = {
        tool,
        ok: r.ok,
        provider: r.provider,
        model: r.model,
        latencyMs: Date.now() - started,
        attempts: r.attempts,
      };
      const attachments =
        r.ok && r.url
          ? [{ kind: tool === "voice" ? "audio" : tool, name: tool, url: r.url, mime: r.mime }]
          : null;
      const { data: msg } = await db
        .from("nexus_messages")
        .insert({ conversation_id: conversationId, role: "assistant", content, attachments, meta })
        .select("id, role, content, attachments, meta, created_at")
        .single();
      await db
        .from("nexus_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);
      return { conversationId, message: msg };
    }

    // ---------- conversa com skills ----------
    const { data: history } = await db
      .from("nexus_messages")
      .select("role, content, meta")
      .eq("conversation_id", conversationId)
      .order("id", { ascending: false })
      .limit(21);
    const past = (history ?? [])
      .reverse()
      .slice(0, -1) // a última é a mensagem atual (montada abaixo com anexos)
      .filter((m: any) => (m.role === "user" || m.role === "assistant") && m.content)
      .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 6000) }));

    const textAttachments = data.attachments.filter((a) => a.kind === "text");
    const imageAttachments = data.attachments.filter((a) => a.kind === "image");
    const userText = [
      data.message,
      ...textAttachments.map((a) => `\n\n[Arquivo anexado: ${a.name}]\n${a.data.slice(0, 30_000)}`),
    ].join("");

    const { selectSkills, markSkillsUsed, loadSkills } = await import("./skills.server");
    const { buildSkillSystemPrompt } = await import("./skills");

    // agente ativo nesta conversa?
    let agentSpec: any = null;
    const agentSlug =
      data.agentSlug ??
      (
        await db
          .from("nexus_conversations")
          .select("agent_slug")
          .eq("id", conversationId)
          .maybeSingle()
      ).data?.agent_slug ??
      null;
    if (agentSlug) {
      const { data: row } = await db
        .from("nexus_agents")
        .select("spec, enabled, uses")
        .eq("slug", agentSlug)
        .maybeSingle();
      if (row?.enabled) {
        agentSpec = row.spec;
        await db
          .from("nexus_agents")
          .update({ uses: (row.uses ?? 0) + 1 })
          .eq("slug", agentSlug);
      }
    }

    let skills: Awaited<ReturnType<typeof selectSkills>> = [];
    let system: string;
    if (agentSpec) {
      const { buildAgentSystemPrompt } = await import("./agents/agents");
      const all = await loadSkills(db);
      skills = all.filter((sk) => sk.enabled && (agentSpec.skills ?? []).includes(sk.slug));
      system = buildAgentSystemPrompt(agentSpec, skills);
    } else {
      skills =
        data.autoSkills || data.skills.length
          ? await selectSkills(db, userText, "chat", data.skills)
          : [];
      system = buildSkillSystemPrompt(skills);
    }
    if (projectNote) system = `${system}\n\n${projectNote}`;

    // Skills ligadas a modelo/ferramentas (Funções → Skills → Modelo e ferramentas).
    const { loadSkillBindings } = await import("./ai/skill-bindings.server");
    const bindings = await loadSkillBindings(
      db,
      skills.map((sk) => sk.slug),
    );
    const skillWantsWeb = bindings.some((b) => (b.tools ?? []).includes("web"));
    const fixedTargets = [
      ...(agentSpec?.model ? [agentSpec.model] : []),
      ...bindings
        .filter((b) => b.provider_slug && b.model_id)
        .map((b) => ({ provider_slug: b.provider_slug!, model_id: b.model_id! })),
    ];
    const skillSpecialty = bindings.find((b) => b.specialty)?.specialty ?? null;

    // ---------- o que a Nexus estudou: biblioteca + exemplos aprovados ----------
    const { recall, learnFromAnswer, bestModel } = await import("./study.server");
    // membro: Biblioteca só se liberada, e nunca os exemplos das conversas do admin
    const mem = acc.isAdmin
      ? await recall(db, userText, { library: data.library })
      : acc.features.has("biblioteca") && data.library
        ? await recall(db, userText, { library: true, examples: false })
        : { text: "", emb: null as number[] | null, used: 0 };
    if (mem.text) system += `\n\n${mem.text}`;

    // ---------- navegação ----------
    let sources: { title: string; url: string }[] = [];
    const { needsWeb, extractUrls, buildWebContext } = await import("./web/web");
    const webAllowed = !agentSpec || (agentSpec.tools ?? []).includes("web");
    const wantWeb =
      tool === "web" ||
      (webAllowed && skillWantsWeb) ||
      (data.autoWeb && webAllowed && needsWeb(data.message));
    if (wantWeb && data.message.trim()) {
      try {
        const { researchWeb } = await import("./web/browse.server");
        const urls = extractUrls(data.message);
        const r = await researchWeb(data.message.slice(0, 300), { pages: 3, urls });
        if (r.pages.length) {
          sources = r.pages.map((p) => ({ title: p.title, url: p.url }));
          system += `\n\nResultados da internet (${new Date().toLocaleDateString("pt-BR")}). Use-os quando forem relevantes, cite as fontes como [1], [2] no texto e não invente o que não está nelas${r.onlySnippets ? " (só resumos da busca; as páginas não abriram)" : ""}:\n\n${buildWebContext(r.pages)}`;
        } else {
          system +=
            "\n\nA pesquisa na internet não retornou resultados agora; avise o usuário se a resposta depender de informação atual.";
        }
      } catch {
        system +=
          "\n\nA pesquisa na internet falhou agora; avise o usuário se a resposta depender de informação atual.";
      }
    }

    const current: ChatMessage = imageAttachments.length
      ? ({
          role: "user",
          content: [
            { type: "text", text: userText || "Analise a imagem." },
            ...imageAttachments.map((a) => ({ type: "image_url", image_url: { url: a.data } })),
          ],
        } as any)
      : { role: "user", content: userText };

    // Compatibilidade legada: o fluxo Puter continua disponível sem ser substituído.
    if (data.puter && skills.length && !imageAttachments.length && !fixedTargets.length) {
      return {
        conversationId,
        message: null,
        puter: {
          messages: [{ role: "system", content: system }, ...past, current],
          skills: skills.map((s) => ({ slug: s.slug, name: s.name })),
          sources,
          agent: agentSpec ? { slug: agentSpec.slug, name: agentSpec.name } : null,
        },
      };
    }

    const { runGateway } = await import("./gateway");
    const { specialtyForChat } = await import("./ai/specialties");
    const specialty =
      (imageAttachments.length ? null : (skillSpecialty as any)) ??
      specialtyForChat({
        message: userText,
        hasImage: imageAttachments.length > 0,
        tool,
      });
    // Pedido de código: a skill de economia (Ponytail) entra sempre.
    if (specialty === "code" && !skills.some((sk) => sk.slug === "ponytail")) {
      const pony = (await loadSkills(db)).find((sk) => sk.slug === "ponytail" && sk.enabled);
      if (pony) {
        skills = [...skills, pony];
        system += `\n\n### Skill: ${pony.name}\n${pony.instructions.slice(0, 4000)}`;
      }
    }
    // Pedido com skill: o Claude do Puter (servidor, PUTER_API_KEY) vem primeiro; se falhar, segue a fila.
    // pedido com skill: o time do Puter (plano/visual) primeiro, se houver cota
    const hasCreativeSkill = skills.some((sk) => sk.slug !== "ponytail");
    const skillTargets = hasCreativeSkill
      ? data.nexusX
        ? [{ provider_slug: "devai", model_id: "claude-opus-5-6" }]
        : await (await import("./puter-team.server")).puterTargets(db, "design")
      : [];
    // Placar: o modelo que mais acertou neste tipo de tarefa vem antes do resto da fila.
    const learned = fixedTargets.length ? null : await bestModel(db, String(specialty ?? "chat"));
    const targets = [...fixedTargets, ...skillTargets, ...(learned ? [learned] : [])];
    let turboInfo: { calls: number; steps: string[] } | null = null;
    let result: any;
    if (data.turbo && !imageAttachments.length) {
      const { runTurbo } = await import("./turbo.server");
      result = await runTurbo(db, { system, past, current, userText, specialty, targets });
      if (result.ok) turboInfo = result.turbo;
    } else
      result = await runGateway(
        db,
        {
          messages: [{ role: "system", content: system }, ...past, current],
          temperature: 0.6,
          max_tokens: 4096,
        },
        { specialty, targets },
      );
    // Imagem recusada por todos (provedores só de texto): tenta de novo descrevendo o anexo.
    if (!result.ok && imageAttachments.length) {
      result = await runGateway(db, {
        messages: [
          { role: "system", content: system },
          ...past,
          {
            role: "user",
            content: `${userText}\n\n(Obs.: ${imageAttachments.length} imagem(ns) anexada(s), mas nenhum provedor com visão respondeu agora.)`,
          },
        ],
        temperature: 0.6,
        max_tokens: 4096,
      });
    }

    const content = result.ok
      ? result.text || "(resposta vazia)"
      : `Todos os provedores falharam agora (${result.tried.join(", ") || "nenhum ativo"}). Tente de novo em instantes.`;
    const meta = result.ok
      ? {
          tool: "chat",
          ok: true,
          provider: result.provider_slug,
          providerName: result.provider_name,
          model: result.model,
          latencyMs: result.latency_ms,
          attempts: result.attempts,
          skills: skills.map((s) => ({ slug: s.slug, name: s.name })),
          sources,
          agent: agentSpec ? { slug: agentSpec.slug, name: agentSpec.name } : null,
          specialty,
          turbo: turboInfo,
          learned: mem.used || 0,
          ...(projectPending ? { pendingChange: projectPending } : {}),
        }
      : { tool: "chat", ok: false, error: result.error, tried: result.tried };
    const { data: msg } = await db
      .from("nexus_messages")
      .insert({ conversation_id: conversationId, role: "assistant", content, meta })
      .select("id, role, content, attachments, meta, created_at")
      .single();
    await db
      .from("nexus_conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId);
    if (result.ok) {
      await markSkillsUsed(
        db,
        skills.map((s) => s.slug),
      );
      // toda resposta vira um exemplo; o uso (seguir, refazer, 👍/👎) dá a nota
      if (msg?.id && acc.isAdmin)
        await learnFromAnswer(db, {
          conversationId,
          messageId: Number(msg.id),
          task: String(specialty ?? "chat"),
          prompt: userText,
          answer: content,
          provider: result.provider_slug,
          model: result.model,
          emb: mem.emb,
        });
    }
    return { conversationId, message: msg };
  });
  });

/** Guarda a resposta que o Claude deu pelo Puter (no navegador). */
export const chatSavePuter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        conversationId: z.string().uuid(),
        content: z.string().min(1).max(100_000),
        model: z.string().max(80),
        latencyMs: z.number().int().min(0).max(600_000).default(0),
        skills: z.array(z.object({ slug: z.string().max(80), name: z.string().max(120) })).max(5).default([]),
        sources: z.array(z.object({ title: z.string().max(300), url: z.string().max(2000) })).max(10).default([]),
        agent: z.object({ slug: z.string().max(60), name: z.string().max(120) }).nullable().default(null),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    // V42: Puter do navegador é a conta da própria pessoa (membro também pode)
    const { requireFeature } = await import("./access.server");
    await requireFeature(context as any, "chat");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: own } = await db
      .from("nexus_conversations")
      .select("user_id")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (!own || own.user_id !== context.userId) throw new Error("Conversa não encontrada");
    const meta = {
      tool: "chat",
      ok: true,
      provider: "puter",
      providerName: "Claude (Puter)",
      model: data.model,
      latencyMs: data.latencyMs,
      skills: data.skills,
      sources: data.sources,
      agent: data.agent,
    };
    const { data: msg, error } = await db
      .from("nexus_messages")
      .insert({ conversation_id: data.conversationId, role: "assistant", content: data.content, meta })
      .select("id, role, content, attachments, meta, created_at")
      .single();
    if (error) throw new Error(error.message);
    await db
      .from("nexus_conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", data.conversationId);
    const { markSkillsUsed } = await import("./skills.server");
    await markSkillsUsed(
      db,
      data.skills.map((s) => s.slug),
    );
    // aprende com a resposta do Claude também
    const { data: lastUser } = await db
      .from("nexus_messages")
      .select("content")
      .eq("conversation_id", data.conversationId)
      .eq("role", "user")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { learnFromAnswer } = await import("./study.server");
    await learnFromAnswer(db, {
      conversationId: data.conversationId,
      messageId: Number(msg.id),
      task: "chat",
      prompt: String(lastUser?.content ?? ""),
      answer: data.content,
      provider: "puter",
      model: data.model,
    });
    return { conversationId: data.conversationId, message: msg };
  });

// ---------------- skills (aba Skills) ----------------
/** Instala as skills que vêm com a Nexus e ainda não estão no banco (não mexe nas que já existem). */
export const skillsInstallDefaults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const seed = (await import("./skills-seed.json")).default as any[];
    const q = (context.supabase as any).from("nexus_skills");
    const { data: have } = await q.select("slug");
    const existing = new Set((have ?? []).map((r: any) => r.slug));
    const missing = seed.filter((r) => !existing.has(r.slug));
    if (missing.length) {
      const { error } = await (context.supabase as any)
        .from("nexus_skills")
        .upsert(missing, { onConflict: "slug", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    const { invalidateSkillsCache } = await import("./skills.server");
    invalidateSkillsCache();
    return { installed: missing.length };
  });

export const skillsList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // V42: membro vê só nome e descrição das skills ativas (para escolher no chat); o texto delas é do admin
    const { getAccess } = await import("./access.server");
    const acc = await getAccess(context as any);
    if (!acc.isAdmin) {
      // V44: membro usa as skills DELE (cópia das suas + as que ele criou)
      if (!acc.member?.active) return { rows: [], error: null };
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { memberSkills } = await import("./skills.server");
      const rows = await memberSkills(supabaseAdmin, acc.userId);
      return { rows: rows.filter((r) => r.enabled), error: null };
    }
    await ensureAdmin(context);
    const { data, error } = await (context.supabase as any)
      .from("nexus_skills")
      .select(
        "id, slug, name, description, category, triggers, instructions, applies_to, enabled, origin, uses, last_used_at, updated_at",
      )
      .order("category")
      .order("name");
    if (error) return { rows: [], error: error.message };
    return { rows: data ?? [], error: null };
  });

const SkillInput = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  name: z.string().min(2).max(80),
  description: z.string().max(400).default(""),
  category: z.string().max(40).default("geral"),
  triggers: z.array(z.string().min(1).max(60)).max(30).default([]),
  instructions: z.string().min(10).max(60_000),
  applies_to: z
    .array(
      z.union([
        z.enum(["chat", "api", "designer"]),
        z.string().regex(/^codfax:(\*|[a-z0-9-]{2,40})$/),
      ]),
    )
    .min(1),
  enabled: z.boolean().default(true),
});

export const skillsSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SkillInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const row = { ...data, updated_at: new Date().toISOString() };
    const q = (context.supabase as any).from("nexus_skills");
    const { error } = data.id
      ? await q.update(row).eq("id", data.id)
      : await q.insert({ ...row, origin: "usuario" });
    if (error) throw new Error(error.message);
    const { invalidateSkillsCache } = await import("./skills.server");
    invalidateSkillsCache();
    // a skill nova/editada entra na biblioteca (se o V16 estiver ativo)
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { indexDoc } = await import("./study.server");
      await indexDoc(supabaseAdmin as any, {
        source: "skill",
        ref: data.slug,
        title: `Skill: ${data.name}`,
        text: `${data.description}\n\n${data.instructions}`,
      });
    } catch {
      /* biblioteca é aditiva */
    }
    return { ok: true };
  });

export const skillsToggle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await (context.supabase as any)
      .from("nexus_skills")
      .update({ enabled: data.enabled })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    const { invalidateSkillsCache } = await import("./skills.server");
    invalidateSkillsCache();
    return { ok: true };
  });

export const skillsDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await (context.supabase as any)
      .from("nexus_skills")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    const { invalidateSkillsCache } = await import("./skills.server");
    invalidateSkillsCache();
    return { ok: true };
  });

/** Testa quais skills seriam ativadas para um texto. */
export const skillsPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ text: z.string().max(4000) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { loadSkills } = await import("./skills.server");
    const { pickSkills, scoreSkill } = await import("./skills");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rows = await loadSkills(supabaseAdmin);
    const picked = pickSkills(rows, data.text, { scope: "chat", max: 2 });
    return {
      picked: picked.map((s) => s.slug),
      scores: rows
        .map((s) => ({ slug: s.slug, name: s.name, score: scoreSkill(s, data.text) }))
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 8),
    };
  });
