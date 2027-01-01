// Criar projeto: plano → aprovação → máquina do GitHub constrói, testa, audita e entrega o ZIP.
// A Nexus aprende: projeto aprovado ("Ficou bom") vira ponto de partida dos próximos parecidos;
// erro corrigido vira lição. O Claude (Puter) só entra quando não há modelo aprovado ou a correção travou.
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
const Type = z.enum(["landing", "sistema", "livre"]);
const Step = z.object({
  title: z.string().min(1).max(80),
  detail: z.string().max(1200).default(""),
  who: z.enum(["design", "logic"]).default("design"),
});
const Plan = z.object({
  name: z.string().min(1).max(80),
  summary: z.string().max(600).default(""),
  pages: z.array(z.string().max(300)).max(20).default([]),
  features: z.array(z.string().max(300)).max(30).default([]),
  data: z.array(z.string().max(300)).max(20).default([]),
  outOfScope: z.array(z.string().max(300)).max(20).default([]),
  questions: z.array(z.string().max(300)).max(6).default([]),
  images: z
    .array(
      z.object({
        name: z.string().regex(/^[a-z0-9-]{1,40}$/),
        prompt: z.string().min(5).max(600),
        kind: z.enum(["image", "video", "audio"]).default("image"),
      }),
    )
    .max(6)
    .default([]),
  steps: z.array(Step).min(1).max(8),
});

const PLAN_SYSTEM = (type: "landing" | "sistema" | "livre") => `Você planeja projetos web que uma equipe de IA vai construir e testar automaticamente.
Tipo: ${type === "landing" ? "landing page (Vite + React + TypeScript, CSS puro, gsap)" : type === "livre" ? "projeto livre: app, jogo, ferramenta, editor ou simulador (Vite + React + TypeScript, canvas para jogos, sem servidor; guarda no navegador se precisar). Na construção a Nexus divide em peças e testa cada uma" : "sistema com login e painel (Vite + React + TypeScript + react-router-dom + Supabase com RLS)"}.
Regras:
- Use só o que o cliente pediu. Não invente preços, avaliações, endereços, telefones ou números.
- CONSTRUA PARA ESTE NEGÓCIO, não um molde fixo. As seções, a ordem e a cena principal têm de refletir o que foi pedido e o nicho — NÃO repita sempre o mesmo esqueleto (hero + sobre + serviços + contato) nem a mesma cara de outros sites. Uma confeitaria, uma oficina, um streaming de anime e uma barbearia têm páginas diferentes. Se o dono pediu para copiar/imitar uma referência, siga a estrutura, as seções e o clima DELA.
- Siga a skill grill-me: toda decisão que ficou em aberto vira uma pergunta em "questions" no formato "Pergunta? → resposta recomendada" (no máximo 5). O que não entra vai em "outOfScope".
- "steps": de 2 a 6 etapas de construção, cada uma pequena o bastante para uma IA fazer de uma vez (uma seção, uma tela ou uma função), na ordem certa.
- Cada etapa tem "who": "design" (visual, texto, animação, layout) ou "logic" (dados, banco, formulários, regras, integrações). Duas IAs dividem o trabalho por isso.
- "images": até 6 mídias que a Nexus vai GERAR com as próprias ferramentas e colocar no site. "kind": "image" (fundo do hero, ambiente, detalhe), "video" (vídeo curto de fundo ou de apresentação, no máximo 2) ou "audio" (narração; aí "prompt" é o TEXTO em português a ser narrado). "name" em minúsculas-com-hífen. Para imagem e vídeo, o "prompt" (em inglês) tem de ser CONCRETO e específico DESTE negócio: diga EXATAMENTE o que aparece — o produto ou a cena REAL, material, cor, ângulo e iluminação. NUNCA use prompt genérico como "imagem do produto 1", "foto do produto", "produto 1" ou "imagem de fundo": isso faz o gerador criar qualquer coisa fora do tema (ex.: uma planta ou uma praia numa confeitaria). Ex. para uma confeitaria: "artisanal dark chocolate layer cake with glossy ganache, close-up, dramatic dark moody studio lighting". Sem texto escrito e sem pessoas reais identificáveis. Se o cliente mandou fotos/arquivos de referência (ex.: um zip com os produtos), os produtos do site têm de ser ESSES — não gere substitutos para o que ele já mandou. Só peça o que melhora o site. Se o dono pedir uma mídia específica, inclua.
${type === "sistema" ? '- "data": cada tabela com suas colunas principais e quem pode ver/alterar (RLS).' : type === "livre" ? '- "pages": as telas e partes do projeto (ex.: menu, jogo, placar, configurações). "features": o que a pessoa consegue fazer, cada item testável. "data": o que fica guardado no navegador (ou vazio). "images": normalmente vazio (só se o projeto precisar de arte).' : '- "pages": as seções da página, em ordem, com o que cada uma mostra.'}
Responda APENAS com JSON:
{"name":"...","summary":"2 frases","pages":["..."],"features":["..."],"data":["..."],"outOfScope":["..."],"questions":["..."],"images":[{"name":"hero-fundo","kind":"image","prompt":"..."}],"steps":[{"title":"...","detail":"o que fazer, arquivos envolvidos","who":"design|logic"}]}`;

/** Monta (ou refaz) o plano. Com projeto aprovado parecido, a Nexus resolve sozinha; sem, chama o Claude. */
export const buildPlanInput = z
      .object({
        type: Type,
        brief: z.string().min(10).max(6000),
        feedback: z.string().max(3000).default(""),
        previous: Plan.nullable().default(null),
      });

export async function buildPlanCore(data: z.infer<typeof buildPlanInput>, userId: string | null = null) {
  const admin = await db();
  const { briefEmbedding, parsePlan, studiesFor, buildSkills } = await import("./build.server");
  const emb = await briefEmbedding(data.brief);
  const studies = await studiesFor(admin, data.type, data.brief, emb);
  const model = studies.top[0] ? { id: studies.top[0].id, title: studies.top[0].name } : null;
  const skills = await buildSkills(admin, "plan", data.type);
  const example = studies.top.length
    ? `\n\nEstudos de técnica de projetos de referência (aprenda a FORMA de fazer; o plano deste cliente tem de ser próprio, sem repetir estrutura nem conteúdo):\n${studies.top.map((x) => `## ${x.name}\n${x.study.slice(0, 3000)}`).join("\n\n")}`
    : "";
  const user = data.previous
    ? `Pedido:\n${data.brief}\n\nPlano atual:\n${JSON.stringify(data.previous)}\n\nAjustes pedidos pelo dono:\n${data.feedback || "(nenhum)"}\n\nDevolva o plano completo já ajustado.`
    : `Pedido:\n${data.brief}${example}`;
  const { runGateway } = await import("./gateway");
  const { puterTargets } = await import("./puter-team.server");
  // V36: o plano sempre com o Claude do Puter (antes, com estudo salvo, ia para a fila comum)
  const targets = await puterTargets(admin, "design");
  let plan = null;
  let used = "";
  for (let i = 0; i < 2 && !plan; i++) {
    const r = await runGateway(
      admin,
      {
        messages: [
          { role: "system", content: `${PLAN_SYSTEM(data.type)}${skills ? `\n\n${skills}` : ""}\n\nREGRA FINAL, ACIMA DE QUALQUER SKILL OU ESTUDO: NÃO existe estrutura obrigatória. Se uma skill ou um estudo sugerir um esqueleto padrão (hero no topo + cena de rolagem "como fazemos"/"ritual" + processo + contato), IGNORE isso como obrigação — aquilo é só um exemplo, nunca um gabarito. As seções, a ordem e a cena principal nascem SÓ do pedido e do nicho DESTE cliente: podem ser poucas ou muitas, com ou sem hero, com ou sem cena de rolagem. Dois sites nunca podem sair com a mesma cara. Prefira montar a partir dos componentes já aprendidos (a biblioteca) que combinem com o pedido.` },
          { role: "user", content: user },
        ],
        temperature: 0.2,
        max_tokens: 3000,
      },
      { specialty: "code" as any, targets },
    );
    if (!r.ok) throw new Error(r.error ?? "IA indisponível");
    plan = parsePlan(r.text);
    used = `${r.provider_slug} · ${r.model}`;
  }
  if (!plan) throw new Error("A IA não devolveu um plano válido. Tente de novo ou detalhe mais o pedido.");
  return { plan, model, ai: used };
}

export const buildPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => buildPlanInput.parse(d))
  .handler(async ({ context, data }) => {
    // V42: membro com "Criar projeto" planeja com as IAs dele (escopo do pedido)
    const { asUser } = await import("./access.server");
    return asUser(context as any, "build", async (acc) => buildPlanCore(data, acc.userId));
  });

/** Lugares para enviar logo e fotos (vão direto do aparelho para o armazenamento). */
export const buildAssetsPrepare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ names: z.array(z.string().regex(/^[\w.-]{1,80}\.(png|jpe?g|webp|svg|gif|mp4|webm)$/i)).min(1).max(10) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requireFeature } = await import("./access.server");
    await requireFeature(context as any, "build");
    const admin = await db();
    const folder = `builds/assets/${crypto.randomUUID()}`;
    const out: { name: string; path: string; uploadUrl: string }[] = [];
    for (const name of data.names) {
      const path = `${folder}/${name}`;
      const { data: up, error } = await admin.storage.from("nexus-media").createSignedUploadUrl(path);
      if (error || !up) throw new Error(error?.message ?? "não consegui preparar o envio");
      out.push({ name, path, uploadUrl: up.signedUrl });
    }
    return { files: out };
  });

/** Plano aprovado → dispara a construção. Também serve para "pedir ajuste" num projeto entregue. */
export const buildStartInput = z
      .object({
        type: Type,
        brief: z.string().min(10).max(6000),
        plan: Plan,
        assets: z
          .array(
            z.object({
              name: z.string().max(80),
              path: z.string().regex(/^builds\/assets\/[0-9a-f-]{36}\/[\w.-]{1,80}$/i),
              // "site": vai para o site como está; "ref": só referência de estilo (guia as imagens geradas)
              mode: z.enum(["site", "ref"]).default("site"),
              // V45: esta imagem é a logo do cliente
              logo: z.boolean().optional(),
            }),
          )
          .max(24)
          .default([]),
        /** direção visual tirada das fotos de referência (estudo de estilo) */
        visual: z.string().max(3000).default(""),
        adjustOf: z.string().uuid().nullable().default(null),
        // V51: refazer um projeto que falhou continua o MESMO projeto (mesmo cartão e mesma prévia)
        retryOf: z.string().uuid().nullable().default(null),
        changes: z.string().max(4000).default(""),
      });

export async function buildStartCore(data: z.infer<typeof buildStartInput>, userId: string | null = null) {
  try {
    return await buildStartInner(data, userId);
  } catch (e: any) {
    // falha antes de chegar no GitHub: fica registrada na lista de projetos (com o motivo)
    const msg = String(e?.message ?? e).slice(0, 500);
    if (!e?.ghJob) {
      try {
        const admin = await db();
        await admin.from("mq_jobs").insert({
          kind: "build",
          prompt: data.plan.name,
          status: "failed",
          error: msg,
          source: "build",
          created_by: userId,
          finished_at: new Date().toISOString(),
          meta: { type: data.type, brief: data.brief, plan: data.plan, stage: "não começou" },
        });
      } catch {
        /* só registro */
      }
    }
    throw new Error(msg);
  }
}

/** V49: endereço fixo da prévia do projeto (o do primeiro trabalho); ajustes aparecem nele quando ficam prontos. */
export async function stablePreview(db: any, j: { id: string; meta?: any }) {
  const m = j.meta ?? {};
  if (!m.preview_ok || !m.preview_key) return null;
  if (!m.root_id) return `/api/public/preview/${j.id}/${m.preview_key}/`;
  const { data: root } = await db.from("mq_jobs").select("id, meta").eq("id", m.root_id).maybeSingle();
  const rk = root?.meta?.preview_key;
  // só usa o endereço fixo se ele já mostra esta versão (senão, enquanto constrói, mostra a própria)
  return rk && root.meta?.current_id === j.id ? `/api/public/preview/${root.id}/${rk}/` : `/api/public/preview/${j.id}/${m.preview_key}/`;
}

async function buildStartInner(data: z.infer<typeof buildStartInput>, userId: string | null = null) {
  const admin = await db();
  // V42: projeto de membro usa a máquina do GitHub DELE (createGhJob confere); o do admin, a do servidor
  const { memberGithub } = await import("./member-github.server");
  const machine = userId ? await memberGithub(admin, userId) : "admin";
  const isAdminJob = machine === "admin";
  if (isAdminJob && !process.env.GITHUB_FILM_TOKEN) throw new Error("Falta o GITHUB_FILM_TOKEN para usar a máquina do GitHub.");
  const { studiesFor, briefEmbedding } = await import("./build.server");
  let studyIds: string[] = [];
  let baseId: string | null = null;
  let rootId: string | null = null;
  let modelId: string | null = null;
  let assets = data.assets;
  if (data.retryOf && !data.adjustOf) {
    const { data: failed } = await admin.from("mq_jobs").select("id, kind, meta, created_by").eq("id", data.retryOf).maybeSingle();
    if (failed?.kind === "build" && (isAdminJob || failed.created_by === userId)) rootId = (failed.meta?.root_id as string | undefined) ?? failed.id;
  }
  if (data.adjustOf) {
    const { data: prev } = await admin.from("mq_jobs").select("id, kind, meta, created_by").eq("id", data.adjustOf).single();
    if (prev?.kind !== "build" || !prev.meta?.zip_path) throw new Error("Projeto anterior não encontrado.");
    // membro só ajusta projeto dele (nunca parte do projeto de outra pessoa)
    if (!isAdminJob && prev.created_by !== userId) throw new Error("Projeto anterior não encontrado.");
    if (!data.changes.trim()) throw new Error("Escreva o que ajustar.");
    baseId = prev.id;
    rootId = (prev.meta?.root_id as string | undefined) ?? prev.id;
    if (!assets.length) assets = prev.meta?.assets ?? [];
  }
  // V22: projeto novo nunca parte do código de outro; usa os estudos de técnica.
  // V35: o ajuste também recebe os estudos (antes ia sem nenhum).
  const studies = await studiesFor(admin, data.type, `${data.brief}\n${data.changes ?? ""}`, await briefEmbedding(data.brief));
  studyIds = studies.top.map((x) => x.id);
  if (!data.adjustOf) modelId = studyIds[0] ?? null;
  const { ensurePuterToken } = await import("./puter-team.server");
  const puterOk = isAdminJob && Boolean(await ensurePuterToken(admin));
  const { createGhJob } = await import("./gh-jobs.server");
  const job = await createGhJob(admin, {
    kind: "build",
    prompt: data.adjustOf ? `Ajuste: ${data.plan.name}` : data.plan.name,
    model: "nexus-auto",
    source: "build",
    workflow: "nexus-build.yml",
    createdBy: userId,
    meta: {
      type: data.type,
      brief: data.brief,
      plan: data.plan,
      assets,
      visual: data.visual || null,
      base_job_id: baseId,
      // V49: o projeto tem UM endereço de prévia (o do primeiro); cada ajuste aparece nele quando fica pronto
      root_id: rootId,
      model_job_id: modelId,
      adjust_of: data.adjustOf,
      changes: data.adjustOf ? data.changes : null,
      study_ids: studyIds,
      // V35: sempre no modelo forte (Claude/Codex no Puter; sem cota, o melhor disponível)
      strong: true,
      puter_ok: puterOk,
    },
  });
  return { id: job.id, fromModel: Boolean(modelId) };
}

export const buildStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => buildStartInput.parse(d))
  .handler(async ({ context, data }) => {
    const { asUser } = await import("./access.server");
    return asUser(context as any, "build", async (acc) => buildStartCore(data, acc.userId));
  });

export const buildList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // V42: membro vê só os projetos dele; o admin vê todos (com o e-mail de quem criou)
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "build");
    const admin = await db();
    let q = admin
      .from("mq_jobs")
      .select("id, prompt, status, error, output_url, meta, created_at, finished_at, created_by")
      .eq("kind", "build")
      .order("created_at", { ascending: false })
      .limit(30);
    if (!acc.isAdmin) q = q.eq("created_by", acc.userId);
    const { data } = await q;
    const owners = new Map<string, string>();
    if (acc.isAdmin) {
      const { data: ms } = await admin.from("nexus_members").select("user_id, email");
      for (const m of (ms ?? []) as any[]) if (m.user_id) owners.set(m.user_id, m.email);
    }
    return {
      rows: await Promise.all(((data ?? []) as any[]).map(async (j) => ({
        owner: acc.isAdmin && j.created_by && owners.has(j.created_by) ? owners.get(j.created_by)! : null,
        id: j.id,
        name: j.prompt,
        status: j.status as string,
        error: j.error as string | null,
        zipUrl: (await import("./project-zip")).namedZipUrl(j.output_url as string | null, j.meta?.plan?.name ?? j.prompt, j.finished_at ?? j.created_at),
        stage: j.meta?.stage ?? null,
        type: j.meta?.type,
        brief: j.meta?.brief ?? "",
        plan: j.meta?.plan ?? null,
        shots: (j.meta?.shots ?? {}) as Record<string, string>,
        buildOk: j.meta?.build_ok ?? null,
        approved: j.meta?.approved === true,
        fromModel: Boolean(j.meta?.model_job_id),
        adjustOf: j.meta?.adjust_of ?? null,
        lessons: (j.meta?.lessons ?? []) as string[],
        copy: (j.meta?.copy ?? null) as { same: number; total: number; ratio: number } | null,
        preview: await stablePreview(admin, j),
        previewVersion: Number(j.meta?.preview_version) || 0,
        auditId: j.meta?.audit_id ?? null,
        audit: j.meta?.audit_summary ?? null,
        createdAt: j.created_at,
      }))),
    };
  });

/** "Ficou bom": vira modelo para os próximos parecidos. Desmarcar tira da memória. */
export const buildApproveInput = z.object({ id: z.string().uuid(), approved: z.boolean() });

export async function buildApproveCore(data: z.infer<typeof buildApproveInput>, userId: string | null = null) {
  const admin = await db();
  const { data: j } = await admin.from("mq_jobs").select("kind, status, prompt, meta").eq("id", data.id).single();
  if (j?.kind !== "build" || j.status !== "succeeded") throw new Error("Só projeto entregue pode ser aprovado.");
  if (data.approved && j.meta?.build_ok === false) throw new Error("Esse projeto não compilou; peça um ajuste antes de aprovar.");
  const { briefEmbedding, studyFromBuild } = await import("./build.server");
  const emb = data.approved ? await briefEmbedding(j.meta?.brief ?? "") : null;
  // aprovado vira estudo de técnica (o código dele não é reaproveitado em outro cliente)
  let study: { study: string; fingerprint: string[]; techniques: string } | null = null;
  if (data.approved && !j.meta?.study && j.meta?.zip_path) {
    try {
      const s = await studyFromBuild(admin, j.meta.zip_path, j.meta?.plan?.name ?? j.prompt);
      study = { study: s.study, fingerprint: s.fingerprint, techniques: s.techniques };
    } catch {
      study = null; // aprova mesmo assim; o estudo pode ser feito depois
    }
  }
  await admin
    .from("mq_jobs")
    .update({ meta: { ...j.meta, approved: data.approved, ...(emb ? { emb } : {}), ...(study ?? {}) } })
    .eq("id", data.id);
  return { ok: true, studied: Boolean(study || j.meta?.study) };
}

export const buildApprove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => buildApproveInput.parse(d))
  .handler(async ({ context, data }) => {
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "build");
    if (!acc.isAdmin) {
      // membro: "ficou bom" fica só no projeto dele; virar estudo da Nexus é decisão do admin
      const admin = await db();
      const { data: j } = await admin.from("mq_jobs").select("kind, meta, created_by").eq("id", data.id).single();
      if (j?.kind !== "build" || j.created_by !== acc.userId) throw new Error("Projeto não encontrado.");
      await admin.from("mq_jobs").update({ meta: { ...j.meta, member_approved: data.approved } }).eq("id", data.id);
      return { ok: true, studied: false };
    }
    return buildApproveCore(data, acc.userId);
  });

/** Lições que a Nexus já aprendeu (para mostrar na tela). */
export const buildLessons = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ type: Type }).parse(d))
  .handler(async ({ context, data }) => {
    const { requireFeature } = await import("./access.server");
    const acc = await requireFeature(context as any, "build");
    if (!acc.isAdmin) return { lessons: [], models: 0 };
    const admin = await db();
    const { lessonsFor, allStudies } = await import("./build.server");
    return { lessons: await lessonsFor(admin, data.type, 40), models: (await allStudies(admin, data.type)).length };
  });

// ---------- referências (projeto pronto para a Nexus estudar a técnica) ----------
const RefFile = z.object({ path: z.string().min(1).max(400), content: z.string().max(40_000) });

/** O navegador abre o ZIP, escolhe os arquivos que mostram a técnica e manda com a impressão digital. */
export const buildRefCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        type: Type,
        files: z.array(RefFile).min(1).max(14),
        fingerprint: z.array(z.string().regex(/^[0-9a-f]{8}$/)).max(6000),
        // V58: o ZIP inteiro fica guardado (o remix parte dele; antes só ficavam pedaços)
        zip_path: z.string().regex(/^refs\/[0-9a-f-]{36}\.zip$/).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { writeStudy, briefEmbedding } = await import("./build.server");
    const { extractTechniques } = await import("./build-ref");
    const w = await writeStudy(admin, data.name, data.files);
    const emb = await briefEmbedding(`${data.name}\n${w.study.slice(0, 1500)}`);
    const { data: row, error } = await admin
      .from("mq_jobs")
      .insert({
        kind: "build_ref",
        prompt: data.name,
        status: "succeeded",
        model: w.model,
        source: "build",
        created_by: (context as any).userId ?? null,
        finished_at: new Date().toISOString(),
        meta: { type: data.type, study: w.study, fingerprint: data.fingerprint, emb, active: true, techniques: extractTechniques(data.files), ...(data.zip_path ? { source_zip: data.zip_path } : {}) },
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string, study: w.study, model: w.model };
  });

/** V58: endereço para subir o ZIP inteiro da referência (fica guardado para o remix). */
export const buildRefUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const path = `refs/${crypto.randomUUID()}.zip`;
    const { data: up, error } = await admin.storage.from("nexus-media").createSignedUploadUrl(path);
    if (error || !up) throw new Error(error?.message ?? "não consegui preparar o envio");
    return { path, uploadUrl: up.signedUrl as string };
  });

/** V58: guardar o ZIP inteiro de um estudo que já existe (para os estudos antigos que só tinham pedaços). */
export const buildRefAttachZip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), zip_path: z.string().regex(/^refs\/[0-9a-f-]{36}\.zip$/) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: row } = await admin.from("mq_jobs").select("meta").eq("id", data.id).eq("kind", "build_ref").maybeSingle();
    if (!row) throw new Error("Estudo não encontrado.");
    await admin.from("mq_jobs").update({ meta: { ...row.meta, source_zip: data.zip_path } }).eq("id", data.id);
    return { ok: true };
  });

/** V38: estudar um site que está no ar pelo link (Biblioteca → Estudos). A Nexus baixa a página, o CSS e o JS
 *  (e o código original, quando o site publica source map), estuda a técnica e guarda como referência. */
export const buildRefFromUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        url: z.string().trim().min(4).max(500),
        name: z.string().trim().max(120).optional(),
        type: Type.default("landing"),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { studySite } = await import("./site-study.server");
    const r = await studySite(admin, data.url, { type: data.type, name: data.name || undefined, userId: (context as any).userId ?? null, source: "build" });
    return { id: r.id, study: r.study, model: r.model, libs: r.libs, files: r.files, originals: r.originals };
  });

export const buildRefList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data } = await (await db())
      .from("mq_jobs")
      .select("id, kind, prompt, meta, created_at")
      .in("kind", ["build_ref", "build"])
      .order("created_at", { ascending: false })
      .limit(200);
    return {
      refs: ((data ?? []) as any[])
        .filter((j) => j.kind === "build_ref" || (j.meta?.approved === true && j.meta?.study))
        .map((j) => ({
          id: j.id,
          name: j.kind === "build_ref" ? j.prompt : (j.meta?.plan?.name ?? j.prompt),
          type: j.meta?.type as "landing" | "sistema" | "livre",
          source: j.kind === "build_ref" ? "referencia" : "aprovado",
          active: j.kind === "build_ref" ? j.meta?.active !== false : true,
          study: String(j.meta?.study ?? ""),
          sourceUrl: typeof j.meta?.source_url === "string" ? (j.meta.source_url as string) : null,
          hasCode: typeof j.meta?.source_zip === "string",
          libs: Array.isArray(j.meta?.libs) ? (j.meta.libs as string[]) : [],
          createdAt: j.created_at,
        })),
    };
  });

export const buildRefUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), active: z.boolean().optional(), remove: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: j } = await admin.from("mq_jobs").select("kind, meta").eq("id", data.id).single();
    if (j?.kind !== "build_ref") throw new Error("Referência não encontrada.");
    if (data.remove) await admin.from("mq_jobs").delete().eq("id", data.id);
    else await admin.from("mq_jobs").update({ meta: { ...j.meta, active: data.active !== false } }).eq("id", data.id);
    return { ok: true };
  });

// ---------- V39: kit que cresce (peças aprendidas e testadas) ----------
/** Biblioteca → "Virar componente": a Nexus estuda a referência, a IA mais forte escreve UMA peça do kit,
 *  um site de teste usa a peça e passa por todos os testes. Só o que passar entra no kit. */
export const buildLearnStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ refId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    if (!process.env.GITHUB_FILM_TOKEN) throw new Error("Falta o GITHUB_FILM_TOKEN para usar a máquina do GitHub.");
    const admin = await db();
    const { data: ref } = await admin.from("mq_jobs").select("id, kind, prompt, meta").eq("id", data.refId).single();
    if (ref?.kind !== "build_ref" || !ref.meta?.study) throw new Error("Referência não encontrada (estude o site antes).");
    const { ensurePuterToken } = await import("./puter-team.server");
    const puterOk = Boolean(await ensurePuterToken(admin));
    const { createGhJob } = await import("./gh-jobs.server");
    const name = String(ref.prompt).slice(0, 60);
    const job = await createGhJob(admin, {
      kind: "build",
      prompt: `Aprender: ${name}`,
      model: "nexus-auto",
      source: "build",
      workflow: "nexus-build.yml",
      createdBy: (context as any).userId ?? null,
      meta: {
        type: "landing",
        mode: "learn",
        ref_id: ref.id,
        // site de teste da peça: marca fictícia, sem contatos (nada inventado)
        brief: `Site de teste da Nexus (marca fictícia "Estúdio Aurora", sem telefone nem endereço) para mostrar e testar a peça aprendida de ${name}. Visual cinematográfico no espírito da referência.`,
        plan: { name: `Aprender: ${name}` },
        study_ids: [ref.id],
        strong: true,
        puter_ok: puterOk,
      },
    });
    return { id: job.id };
  });

export const buildComponentList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data } = await (await db())
      .from("mq_jobs")
      .select("id, prompt, meta, created_at, finished_at")
      .eq("kind", "kit_component")
      .order("finished_at", { ascending: false })
      .limit(200);
    return {
      components: ((data ?? []) as any[]).map((j) => ({
        id: j.id as string,
        name: j.prompt as string,
        target: (j.meta?.target ?? "landing") as "landing" | "sistema" | "livre",
        doc: String(j.meta?.doc ?? ""),
        source: (j.meta?.source as string | null) ?? null,
        scene: Boolean(j.meta?.scene),
        uses: Number(j.meta?.version ?? 1),
        active: j.meta?.active !== false,
        updatedAt: (j.finished_at ?? j.created_at) as string,
      })),
    };
  });

export const buildComponentUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), active: z.boolean().optional(), remove: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: j } = await admin.from("mq_jobs").select("kind, meta").eq("id", data.id).single();
    if (j?.kind !== "kit_component") throw new Error("Peça não encontrada.");
    if (data.remove) await admin.from("mq_jobs").delete().eq("id", data.id);
    else await admin.from("mq_jobs").update({ meta: { ...j.meta, active: data.active !== false } }).eq("id", data.id);
    return { ok: true };
  });
