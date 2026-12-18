// "Criar site ou sistema" pelo chat da Nexus: cada mensagem do modo projeto faz uma destas coisas:
//  - primeira mensagem → plano (com perguntas em aberto);
//  - mensagem depois de um plano ainda não aprovado → refaz o plano com o pedido;
//  - mensagem depois de um projeto entregue → ajuste em cima dele.
// Fotos: "site" entram no site como estão; "ref" viram estudo de estilo e guiam as imagens geradas.
// Link do GitHub na mensagem: vira referência de código (estudo de técnica).
import type { BuildPlan, BuildType } from "./build.server";

export type ChatAsset = { name: string; path: string; mode: "site" | "ref" };
export type ProjectMeta = {
  tool: "project";
  phase: "plan" | "build" | "info";
  ok?: boolean;
  type?: BuildType;
  brief?: string;
  plan?: BuildPlan;
  assets?: ChatAsset[];
  visual?: string | null;
  basedOn?: string | null;
  ai?: string;
  jobId?: string;
  approved?: boolean;
};

const SISTEMA = /\b(sistema|painel|dashboard|login|cadastro|gest[ãa]o|agendamento|agenda|estoque|crm|erp|app\b|aplicativo|controle de|admin)/i;
export const detectType = (text: string): BuildType => (SISTEMA.test(text) ? "sistema" : "landing");

/** Pedido de criar site/sistema no chat comum (para abrir o modo projeto sozinho). */
export function detectProjectIntent(text: string) {
  const t = text.toLowerCase();
  const m = /\b(cria|crie|criar|faz|faça|fazer|monta|monte|montar|desenvolve|desenvolva|gera|gere)\b(.{0,20}?)\b(site|landing|landing page|p[áa]gina|sistema|painel|dashboard|aplicativo)\b/.exec(t);
  if (!m || /^(como|o que|qual|quanto|por que|porque)\b/.test(t)) return false;
  // "cria um texto/post/logo para o site" não é criar o site
  return !/\b(texto|legenda|post|copy|logo|imagem|banner|e-?mail|artigo|descri[çc][ãa]o|frase|slogan|v[íi]deo|roteiro)\b/.test(m[2] ?? "");
}

/** Links do YouTube → endereços de incorporação em modo de privacidade (só incorporar, nunca baixar). */
export function youtubeEmbeds(text: string) {
  const ids = new Set<string>();
  for (const m of text.matchAll(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/gi)) ids.add(m[1]!);
  return [...ids].slice(0, 6).map((id) => `https://www.youtube-nocookie.com/embed/${id}`);
}

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Fotos do chat → armazenamento. Devolve os assets com o modo de cada uma. */
export async function saveChatImages(db: any, attachments: { kind: string; name: string; data: string; mode?: string }[]) {
  const images = attachments.filter((a) => a.kind === "image" && /^data:image\//.test(a.data));
  if (!images.length) return [] as ChatAsset[];
  const folder = `builds/assets/${crypto.randomUUID()}`;
  const out: ChatAsset[] = [];
  for (const [i, a] of images.entries()) {
    const m = /^data:([^;]+);base64,(.+)$/s.exec(a.data);
    if (!m) continue;
    const ext = m[1]!.includes("png") ? "png" : m[1]!.includes("webp") ? "webp" : m[1]!.includes("svg") ? "svg" : "jpg";
    const base =
      a.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\.[^.]+$/, "")
        .replace(/[^\w-]+/g, "-")
        .slice(0, 50) || `foto-${i + 1}`;
    const name = `${base}.${ext}`;
    const path = `${folder}/${name}`;
    const up = await db.storage.from("nexus-media").upload(path, b64ToBytes(m[2]!), { contentType: m[1], upsert: true });
    if (up.error) throw new Error(`não consegui guardar ${a.name}: ${up.error.message}`);
    out.push({ name, path, mode: a.mode === "ref" ? "ref" : "site" });
  }
  return out;
}

/** Estudo de estilo das fotos de referência (vira também referência de imagem na Biblioteca). */
async function studyRefs(db: any, assets: ChatAsset[], label: string) {
  const refs = assets.filter((a) => a.mode === "ref").slice(0, 6);
  if (!refs.length) return null;
  const images: { bytes: Uint8Array; mime: string }[] = [];
  for (const r of refs) {
    const dl = await db.storage.from("nexus-media").download(r.path);
    if (dl.data) images.push({ bytes: new Uint8Array(await dl.data.arrayBuffer()), mime: dl.data.type || "image/jpeg" });
  }
  if (!images.length) return null;
  try {
    const { writeMediaStudy } = await import("./media-ref.server");
    const w = await writeMediaStudy(db, "image", label, images);
    await db.from("mq_jobs").insert({
      kind: "media_ref",
      prompt: label.slice(0, 120),
      status: "succeeded",
      model: w.model,
      source: "chat",
      finished_at: new Date().toISOString(),
      meta: { target: "image", study: w.study, style_prompt: w.style, negative: w.negative, hashes: [], active: true, always: false },
    });
    return [w.style, w.negative ? `Evitar: ${w.negative}` : ""].filter(Boolean).join(". ");
  } catch {
    return null;
  }
}

/** Links do GitHub na mensagem viram referência de código (estudo de técnica). */
async function studyGithubLinks(db: any, text: string, type: BuildType, userId: string | null) {
  const links = [...new Set(text.match(/https?:\/\/github\.com\/[\w.-]+\/[\w.-]+/gi) ?? [])].slice(0, 2);
  const done: string[] = [];
  for (const url of links) {
    try {
      const S = await import("./security-lab.functions");
      const z = await S.secFetchGithubCore(S.secFetchGithubInput.parse({ url }));
      const { unzipSync, strFromU8 } = await import("fflate");
      const entries = unzipSync(b64ToBytes(z.zipBase64), {
        filter: (f) => !f.name.endsWith("/") && f.originalSize < 200_000 && !/node_modules|dist\/|\.png$|\.jpe?g$|\.webp$|lock/i.test(f.name),
      });
      const files = Object.entries(entries).map(([path, b]) => ({ path: path.replace(/^[^/]+\//, ""), content: strFromU8(b) }));
      const { fingerprint } = await import("./build-ref");
      const { writeStudy, briefEmbedding } = await import("./build.server");
      const w = await writeStudy(db, z.name, files);
      await db.from("mq_jobs").insert({
        kind: "build_ref",
        prompt: z.name,
        status: "succeeded",
        model: w.model,
        source: "chat",
        created_by: userId,
        finished_at: new Date().toISOString(),
        meta: { type, study: w.study, fingerprint: fingerprint(files), emb: await briefEmbedding(`${z.name}\n${w.study.slice(0, 1500)}`), active: true },
      });
      done.push(z.name);
    } catch {
      /* link privado ou fora do ar: segue sem */
    }
  }
  return done;
}

export function planMarkdown(plan: BuildPlan, type: BuildType, extras: { basedOn?: string | null; refs?: number; site?: number; studied?: string[] }) {
  const list = (title: string, items: string[]) => (items.length ? `\n**${title}**\n${items.map((x) => `- ${x}`).join("\n")}\n` : "");
  return [
    `### ${plan.name}`,
    `${type === "landing" ? "Landing page" : "Sistema com login e painel"}. ${plan.summary}`,
    list(type === "landing" ? "Seções" : "Telas", plan.pages),
    list("Funções", plan.features),
    list("Banco de dados", plan.data),
    list("Mídias que a Nexus vai criar", (plan.images ?? []).map((i: { name: string; kind?: string }) => `${i.kind === "video" ? "vídeo" : i.kind === "audio" ? "narração" : "imagem"}: ${i.name}`)),
    list("Etapas", plan.steps.map((s: { title: string }, i: number) => `${i + 1}. ${s.title}`)),
    list("Fora do escopo", plan.outOfScope),
    plan.questions.length ? `\n**Falta decidir** (responda aqui no chat, ou aprove com as respostas recomendadas)\n${plan.questions.map((q) => `- ${q}`).join("\n")}\n` : "",
    extras.site || extras.refs
      ? `\n${[extras.site ? `${extras.site} foto(s) vão para o site` : "", extras.refs ? `${extras.refs} foto(s) de referência guiam o estilo e as imagens geradas` : ""].filter(Boolean).join(" · ")}.`
      : "",
    extras.studied?.length ? `\nEstudei como referência de código: ${extras.studied.join(", ")}.` : "",
    extras.basedOn ? `\nAprendendo com o estudo "${extras.basedOn}".` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Um turno do modo projeto no chat. Devolve o texto e o meta da resposta da Nexus. */
export async function projectChatTurn(
  db: any,
  p: { conversationId: string; message: string; attachments: { kind: string; name: string; data: string; mode?: string }[]; userId: string | null },
): Promise<{ content: string; meta: ProjectMeta }> {
  const { data: last } = await db
    .from("nexus_messages")
    .select("id, meta")
    .eq("conversation_id", p.conversationId)
    .eq("role", "assistant")
    .order("id", { ascending: false })
    .limit(20);
  const prev = ((last ?? []) as any[]).find((m) => m.meta?.tool === "project" && (m.meta.phase === "plan" || m.meta.phase === "build"))?.meta as ProjectMeta | undefined;
  const newAssets = await saveChatImages(db, p.attachments);

  // depois de um projeto entregue (ou em construção): ajuste em cima dele
  if (prev?.phase === "build" && prev.jobId) {
    const { data: job } = await db.from("mq_jobs").select("id, status, meta").eq("id", prev.jobId).maybeSingle();
    if (job && ["queued", "running"].includes(job.status))
      return {
        content: "Ainda estou construindo a versão atual. Assim que terminar, me mande o ajuste que eu faço em cima dela.",
        meta: { tool: "project", phase: "info" },
      };
    if (job?.status === "succeeded") {
      const F = await import("./build.functions");
      const r = await F.buildStartCore(
        F.buildStartInput.parse({
          type: job.meta?.type,
          brief: job.meta?.brief,
          plan: job.meta?.plan,
          adjustOf: job.id,
          changes: p.message,
          assets: [...((job.meta?.assets ?? []) as ChatAsset[]), ...newAssets],
          visual: job.meta?.visual ?? "",
        }),
        p.userId,
      );
      return {
        content: `Ajustando em cima da versão entregue: "${p.message.slice(0, 140)}". Acompanhe abaixo.`,
        meta: { tool: "project", phase: "build", jobId: r.id, type: job.meta?.type, plan: job.meta?.plan, ok: true },
      };
    }
  }

  const replanning = prev?.phase === "plan" && !prev.approved && prev.plan;
  const type = replanning ? prev!.type! : detectType(p.message);
  const brief = replanning ? `${prev!.brief}\n\nComplemento do dono: ${p.message}` : p.message;
  const assets = [...(replanning ? (prev!.assets ?? []) : []), ...newAssets].slice(0, 12);
  const studied = await studyGithubLinks(db, p.message, type, p.userId);
  const youtube = youtubeEmbeds(`${replanning ? prev!.brief : ""} ${p.message}`);
  const visualNew = await studyRefs(db, newAssets, `Referências: ${brief.slice(0, 60)}`);
  const visual = [replanning ? prev!.visual : null, visualNew].filter(Boolean).join(" ") || null;
  const F = await import("./build.functions");
  const r = await F.buildPlanCore(
    F.buildPlanInput.parse({
      type,
      brief: `${brief}${visual ? `\n\nEstilo das fotos de referência: ${visual}` : ""}${youtube.length ? `\n\nVídeos do YouTube para INCORPORAR no site (iframe ${youtube.join(", ")}; não baixar): coloque onde fizer sentido.` : ""}${assets.some((a) => a.mode === "site") ? `\n\nFotos do cliente para usar no site: ${assets.filter((a) => a.mode === "site").map((a) => a.name).join(", ")}` : ""}`.slice(0, 6000),
      feedback: replanning ? p.message : "",
      previous: replanning ? prev!.plan : null,
    }),
    p.userId,
  );
  return {
    content: planMarkdown(r.plan as BuildPlan, type, {
      basedOn: r.model?.title ?? null,
      refs: assets.filter((a) => a.mode === "ref").length,
      site: assets.filter((a) => a.mode === "site").length,
      studied,
    }),
    meta: { tool: "project", phase: "plan", ok: true, type, brief, plan: r.plan as BuildPlan, assets, visual, basedOn: r.model?.title ?? null, ai: r.ai },
  };
}
