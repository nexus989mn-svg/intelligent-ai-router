// "Criar site ou sistema" pelo chat da Nexus: cada mensagem do modo projeto faz uma destas coisas:
//  - primeira mensagem → plano (com perguntas em aberto);
//  - mensagem depois de um plano ainda não aprovado → refaz o plano com o pedido;
//  - mensagem depois de um projeto entregue → ajuste em cima dele.
// Fotos: "site" entram no site como estão; "ref" viram estudo de estilo e guiam as imagens geradas.
// Link do GitHub na mensagem: vira referência de código (estudo de técnica).
import type { BuildPlan, BuildType } from "./build.server";
import { TYPE_LABEL, TYPE_PARTS } from "./build.server";

export type ChatAsset = { name: string; path: string; mode: "site" | "ref"; logo?: boolean };
/** V47: 11 fotos + logo + referências cabem (antes o limite de 12 cortava a logo e as últimas fotos). */
export const MAX_ASSETS = 24;

/** "usa as imagens que mandei", "são 11 imagens e 1 logo"… → as fotos marcadas como referência também vão para o site. */
export function wantsSentPhotosOnSite(text: string) {
  return /\b(us[ae]r?|coloc[ae]r?|p[õo]e|bota|quero)\b[^.!?\n]{0,40}\b(as |todas as |essas )?(\d+ )?(imagens|fotos)\b[^.!?\n]{0,30}\b(que (eu )?(te )?(mandei|enviei|passei)|enviadas|do cliente|no site)/i.test(text) || /\b\d+\s+(imagens|fotos)\s+e\s+(1|uma)\s+logo\b/i.test(text) || /\b(us[ae]r?|coloc[ae]r?)\s+(as|todas as)\s+\d+\s+(imagens|fotos)\b/i.test(text);
}
export function promoteRefs(assets: ChatAsset[], text: string): ChatAsset[] {
  return wantsSentPhotosOnSite(text) ? assets.map((a) => (a.mode === "ref" ? { ...a, mode: "site" as const } : a)) : assets;
}
export type ProjectMeta = {
  tool: "project";
  phase: "plan" | "build" | "info" | "interview";
  ok?: boolean;
  type?: BuildType;
  /** V58.3: comentário do dono sobre o projeto que ainda espera um "sim" para virar correção */
  pendingChange?: string;
  /** V59.1: a Nexus perguntou um detalhe do pedido; a próxima resposta curta completa o pedido */
  askedDetail?: boolean;
  /** V51: projeto ao qual este trabalho pertence (o cartão do chat é um só por projeto) */
  rootId?: string;
  brief?: string;
  plan?: BuildPlan;
  assets?: ChatAsset[];
  visual?: string | null;
  basedOn?: string | null;
  ai?: string;
  jobId?: string;
  approved?: boolean;
  interview?: { round: number; transcript: string; last: string; youtube: string[]; studied: string[]; done?: boolean };
};

const SISTEMA = /\b(sistema|painel|dashboard|login|cadastro|gest[ãa]o|agendamento|agenda|estoque|crm|erp|app\b|aplicativo|controle de|admin)/i;
// V41: o que não é site nem sistema (jogo, ferramenta, editor…) vai para o modo livre, peça por peça
const LIVRE = /\b(jogo|game|quiz|joguinho|calculadora|conversor|simulador|editor|ferramenta|gerador|cron[ôo]metro|timer|player|desenhar|whiteboard|quadro branco|planilha|teclado|piano|metr[ôo]nomo|pomodoro|sorteador|roleta|flashcards?)\b/i;
export const detectType = (text: string): BuildType => (LIVRE.test(text) && !/\b(site|landing|login|cadastro de clientes|crm|erp)\b/i.test(text) ? "livre" : SISTEMA.test(text) ? "sistema" : "landing");

/** Pedido de criar site/sistema no chat comum (para abrir o modo projeto sozinho). */
export function detectProjectIntent(text: string) {
  const t = text.toLowerCase();
  const m = /\b(cria|crie|criar|faz|faça|fazer|monta|monte|montar|desenvolve|desenvolva|gera|gere)\b(.{0,20}?)\b(site|landing|landing page|p[áa]gina|sistema|painel|dashboard|aplicativo|app|jogo|game|ferramenta|calculadora|simulador|editor)\b/.exec(t);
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
export async function saveChatImages(db: any, attachments: { kind: string; name: string; data: string; mode?: string; path?: string }[]) {
  const images = attachments.filter((a) => a.kind === "image" && (a.path || /^data:image\//.test(a.data)));
  if (!images.length) return [] as ChatAsset[];
  const folder = `builds/assets/${crypto.randomUUID()}`;
  const out: ChatAsset[] = [];
  for (const [i, a] of images.entries()) {
    if (a.path && /^builds\/assets\/[0-9a-f-]{36}\/[\w.-]{1,80}$/i.test(a.path)) {
      const nm = a.path.split("/").at(-1)!;
      out.push({ name: nm, path: a.path, mode: a.mode === "ref" ? "ref" : "site", ...(/logo/i.test(`${a.name} ${nm}`) ? { logo: true } : {}) });
      continue;
    }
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
    out.push({ name, path, mode: a.mode === "ref" ? "ref" : "site", ...(/logo/i.test(a.name) ? { logo: true } : {}) });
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
      const { fingerprint, extractTechniques } = await import("./build-ref");
      const { writeStudy, briefEmbedding } = await import("./build.server");
      const w = await writeStudy(db, z.name, files);
      // V58: o ZIP inteiro fica guardado (o remix parte dele)
      const zipPath = `refs/${crypto.randomUUID()}.zip`;
      const stored = await db.storage
        .from("nexus-media")
        .upload(zipPath, b64ToBytes(z.zipBase64), { contentType: "application/zip" })
        .then((x: any) => !x.error)
        .catch(() => false);
      await db.from("mq_jobs").insert({
        kind: "build_ref",
        prompt: z.name,
        status: "succeeded",
        model: w.model,
        source: "chat",
        created_by: userId,
        finished_at: new Date().toISOString(),
        meta: { type, study: w.study, fingerprint: fingerprint(files), emb: await briefEmbedding(`${z.name}\n${w.study.slice(0, 1500)}`), active: true, techniques: extractTechniques(files), ...(stored ? { source_zip: zipPath } : {}) },
      });
      done.push(z.name);
    } catch {
      /* link privado ou fora do ar: segue sem */
    }
  }
  // V38: link de um site no ar com pedido para estudar/usar de referência → a Nexus abre e estuda o código
  if (/estud|refer[eê]ncia|inspira|igual a(o)?|parecid|nesse estilo|nesse site|desse site/i.test(text)) {
    const sites = [...new Set(text.match(/https?:\/\/[^\s<>"')]+/gi) ?? [])]
      .filter((u) => !/github\.com|youtu\.?be|instagram\.com|wa\.me|whatsapp\.com/i.test(u))
      .slice(0, 2);
    for (const url of sites) {
      try {
        const { studySite } = await import("./site-study.server");
        const r = await studySite(db, url, { type, userId, source: "chat" });
        done.push(`${r.name}${r.libs.length ? ` (usa ${r.libs.slice(0, 4).join(", ")})` : ""}`);
      } catch {
        /* site fora do ar, bloqueado ou com login: segue sem */
      }
    }
  }
  return done;
}

export function planMarkdown(plan: BuildPlan, type: BuildType, extras: { basedOn?: string | null; refs?: number; site?: number; studied?: string[] }) {
  const list = (title: string, items: string[]) => (items.length ? `\n**${title}**\n${items.map((x) => `- ${x}`).join("\n")}\n` : "");
  return [
    `### ${plan.name}`,
    `${TYPE_LABEL[type]}. ${plan.summary}`,
    list(TYPE_PARTS[type], plan.pages),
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

/** Pergunta (não pedido de mudança): "?" no fim ou começa com palavra de pergunta. */
export function isQuestion(text: string) {
  const t = text.trim().toLowerCase();
  if (/\?\s*$/.test(t)) return true;
  return /^(como|o que|oque|qual|quais|quanto|quando|onde|por que|porque|pq|cad[eê]|ser[aá] que|voc[eê] (sabe|consegue|pode me (dizer|explicar))|me explica|explica)\b/.test(t);
}

/** V58.3: só vira correção quando o dono PEDE (verbo de ação). Elogio, conversa e comentário ela responde. */
const ACTION = "(corrig\\w*|arrum\\w*|ajeit\\w*|consert\\w*|troc\\w*|mud\\w*|coloc\\w*|p[õo]e|ponha|bot\\w*|tir[ae]|tira\\w*|remov\\w*|apag\\w*|adicion\\w*|acrescent\\w*|aument\\w*|diminu\\w*|refa[zç]\\w*|fa[zç]\\w*|constr[óo]i|constru\\w*|deix\\w*|ajust\\w*|inclu[ia]\\w*|substitu\\w*|us[ae]|mov[ea]|tent\\w*|continu\\w*|centraliz\\w*|alinh\\w*)";
export function isChangeRequest(text: string) {
  const t = text.trim().toLowerCase().replace(/^(ei|oi|ô|ow|nexus|então|entao|agora|e|mas|só|so|tá|ta|beleza|ok|vai|bora|por favor|pfv|pf)[,!\s]+/g, "");
  if (new RegExp(`^${ACTION}\\b`).test(t)) return true;
  if (new RegExp(`\\b(pode|poderia|consegue|quero que (você|vc|voce)?|preciso que (você|vc|voce)?|tem que|tenque|tem q|precisa)\\s+(você\\s+|vc\\s+)?${ACTION}\\b`).test(t)) return true;
  // "te pedi pra trocar…" (cobrança de um pedido que não foi feito) também é pedido
  if (new RegExp(`\\b(te |eu )?(pedi|falei|mandei)\\s+(pra|para|que|vc|você|voce)\\s+(você\\s+|vc\\s+)?${ACTION}\\b`).test(t)) return true;
  // V82: imperativo do dono "(é) pra construir/fazer/deixar…" — jeito que ele fala direto. (Pergunta já saiu antes.)
  if (new RegExp(`\\b(é |e )?p(ra|ara)\\s+(você\\s+|vc\\s+)?${ACTION}\\b`).test(t)) return true;
  return new RegExp(`([.,!;]|\\b(mas|por[ée]m|só|so|e|então|entao|aí|ai|agora))\\s*${ACTION}\\b`).test(t);
}
export function isYes(text: string) {
  return /^(sim|s|pode|pode sim|pode fazer|corrige|corrija|arruma|manda|manda ver|bora|vai|faz|faça|ok|beleza|blz|isso|claro|quero)\b/i.test(text.trim());
}
/** V58.3: agente "Atendente" — lê a mensagem do dono e diz o que ele quer (barato: uma palavra de resposta).
 *  pedido = quer que mude agora · pergunta = quer resposta (mesmo que seja sobre mudar) ·
 *  comentario = apontou problema sem pedir · conversa = elogio/papo. Sem IA disponível, cai nas regras. */
export type Intent = "pedido" | "pergunta" | "comentario" | "conversa" | "falta";
export function intentByRules(text: string): Intent {
  if (isQuestion(text)) return "pergunta";
  if (isChangeRequest(text)) return "pedido";
  if (isComplaint(text)) return "comentario";
  return "conversa";
}
export async function readIntent(db: any, text: string, project: string): Promise<Intent> {
  const rule = intentByRules(text);
  // V82: ordem clara (verbo de ação e sem "?") executa na HORA — não pergunta detalhe nem pede confirmação.
  // Era o chute da IA ("falta: qual modelo", "pergunta") que jogava um pedido claro no "assim que você responder
  // eu mudo". Com a regra dizendo "pedido", nem chama a IA: faz.
  if (rule === "pedido") return "pedido";
  try {
    const { runGateway } = await import("./gateway");
    const r = await runGateway(db, {
      messages: [
        {
          role: "system",
          content: [
            "Você é a atendente da Nexus. O dono acabou de receber um site/sistema e mandou uma mensagem. Classifique o que ele QUER:",
            "pedido = manda mudar/corrigir/criar algo agora (ex.: \"coloca as imagens\", \"vai arruma\", \"troca a cor\", \"tenta de novo\").",
            "pergunta = quer uma resposta, mesmo que a pergunta seja sobre mudar (ex.: \"dá pra trocar a cor?\", \"por que ficou sem foto?\", \"o que você usou?\").",
            "comentario = aponta um problema ou falta, sem mandar mudar (ex.: \"ficou ótimo, só faltou as imagens\").",
            "conversa = elogio, agradecimento ou papo.",
            "Responda SÓ uma palavra: pedido, pergunta, comentario ou conversa.",
            "EXCEÇÃO: se for pedido mas faltar um detalhe sem o qual não dá para fazer (ex.: \"troca a cor\" sem dizer qual cor nem do quê), responda: falta: <a pergunta curta que você faria>.",
          ].join("\n"),
        },
        { role: "user", content: `Projeto: ${project}\nMensagem do dono: ${text.slice(0, 1200)}` },
      ],
      temperature: 0,
      max_tokens: 8,
    });
    const raw = String(r.ok ? r.text : "");
    const ask = /^\s*falta\s*:\s*(.{4,200})/i.exec(raw)?.[1]?.trim();
    if (ask) return { intent: "falta", ask } as any;
    const w = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const hit = (["pedido", "pergunta", "comentario", "conversa"] as Intent[]).find((k) => w.includes(k));
    // V74: ação clara (verbo de ação e SEM "?") SEMPRE vence o chute da IA. Antes só corrigia "comentario";
    // agora também quando a IA chutava "pergunta"/"conversa" — era isso que jogava um pedido no papo "responda sim".
    if (hit) return rule === "pedido" ? "pedido" : hit;
  } catch {}
  return rule;
}
function isComplaint(text: string) {
  return /\b(falt(ou|a|ando)|sem (as? |os? )?\w+|n[ãa]o (tem|apareceu|aparece|carregou|carrega|funciona|abriu|abre)|quebr\w*|erro|bug|feio|ruim|cortad\w*|torto|errad\w*|sumiu|alterou|mudou|mexeu|inventou|estragou|apagou|bagun[çc]ou|n[ãa]o pedi)\b/i.test(text);
}

/** Problema claro de renderização (tela branca, não abre, não aparece nada). A Nexus não pergunta detalhe: reconstrói. */
export function isBrokenRender(text: string) {
  const t = text.toLowerCase();
  return /\btela\s+(t[aá]|est[aá])?\s*(em\s+)?branc[ao]\b/.test(t)
    || /\btudo\s+(em\s+)?branc[ao]\b/.test(t)
    || /\b(em|no)\s+branco\b/.test(t)
    || /\bficou\s+branc[ao]\b/.test(t)
    || /\bp[áa]gina\s+(em\s+)?branc/.test(t)
    || /\btela\s+vazia\b/.test(t)
    || /\bn[ãa]o\s+(aparece|apareceu|carrega|carregou|abre|abriu|renderiz|mostra)\w*\b/.test(t)
    || /\bnada\s+(ali|na\s+tela|aparece|apareceu|ali\b)/.test(t)
    || /\bn[ãa]o\s+tem\s+nada\s+ali\b/.test(t);
}

/** V35: quando uma versão termina, os pedidos anotados durante a construção viram um ajuste automático. */
export async function startQueuedAdjust(db: any, jobId: string) {
  const { data: job } = await db.from("mq_jobs").select("id, status, meta").eq("id", jobId).maybeSingle();
  const queued = (job?.meta?.queued ?? []) as { text: string; conversationId: string; userId: string | null; assets?: ChatAsset[] }[];
  if (!job || !queued.length) return null;
  const conv = queued[queued.length - 1]!.conversationId;
  const changes = queued.map((q, i) => (queued.length > 1 ? `${i + 1}. ${q.text}` : q.text)).join("\n").slice(0, 3900);
  let content: string;
  let meta: ProjectMeta;
  if (job.status !== "succeeded") {
    content = `Esta versão não terminou, então ainda não apliquei o que você pediu:\n${changes}\n\nToque em **Tentar de novo** e depois mande de novo.`;
    meta = { tool: "project", phase: "info" };
  } else {
    try {
      const F = await import("./build.functions");
      const r = await F.buildStartCore(
        F.buildStartInput.parse({
          type: job.meta?.type,
          brief: job.meta?.brief,
          plan: job.meta?.plan,
          adjustOf: job.id,
          changes,
          assets: [...((job.meta?.assets ?? []) as ChatAsset[]), ...queued.flatMap((q) => q.assets ?? [])].slice(0, MAX_ASSETS),
          visual: job.meta?.visual ?? "",
        }),
        queued[queued.length - 1]!.userId ?? null,
      );
      content = `Seguindo com o que você pediu durante a construção:\n${changes}`;
      meta = { tool: "project", phase: "build", jobId: r.id, rootId: (job.meta?.root_id as string | undefined) ?? job.id, type: job.meta?.type, plan: job.meta?.plan, ok: true };
    } catch (e: any) {
      content = `Não consegui começar o ajuste anotado: ${String(e?.message ?? e).slice(0, 200)}`;
      meta = { tool: "project", phase: "info", ok: false };
    }
  }
  const { data: msg } = await db.from("nexus_messages").insert({ conversation_id: conv, role: "assistant", content, meta }).select("id").single();
  await db.from("nexus_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conv);
  // a tela da construção mostra a mensagem nova sozinha (projectStatus devolve nextMessage)
  const { data: fresh } = await db.from("mq_jobs").select("meta").eq("id", job.id).single();
  await db.from("mq_jobs").update({ meta: { ...(fresh?.meta ?? job.meta), queued: [], queued_done: queued.length, queued_message_id: msg?.id ?? null } }).eq("id", job.id);
  return meta.jobId ?? null;
}

// ---------- V36: questionário antes do plano (grill-me + 3 conceitos da skill premium) ----------
const ACCEPT = /\b(pode seguir|segue|seguir com (as )?(suas )?recomenda|pode montar|monta o plano|pode fazer o plano|faz o plano|tanto faz|pode ir|bora|manda ver|ok,? pode)\b/i;
export const wantsToSkipInterview = (t: string) => ACCEPT.test(t);
const INTERVIEW_FOOTER =
  "\n\n---\nResponda aqui no chat (pode ser tudo numa mensagem, ex.: \"Q1 sim, Q2 prefiro …, conceito 2\"). Para seguir com as minhas recomendações, escreva **pode seguir**.";

/** Uma rodada de perguntas. done = não sobrou decisão relevante (vai para o plano). */
export async function interviewRound(db: any, type: BuildType, brief: string, transcript: string, round: number) {
  const { buildSkills, studiesFor, briefEmbedding } = await import("./build.server");
  const skills = await buildSkills(db, "plan", type);
  const studies = await studiesFor(db, type, brief, await briefEmbedding(brief)).catch(() => ({ top: [] as any[] }));
  const system = [
    "Você é o diretor criativo de um estúdio premiado. Antes de qualquer plano, você ENTREVISTA o dono para não montar nada no escuro.",
    `Esta é a rodada ${round} de no máximo 3.`,
    "Siga a skill grill-me: pergunte TODAS as decisões da fronteira (as que já dá para perguntar sem depender de outra resposta desta rodada), numeradas, cada uma com a sua recomendação, neste formato:",
    "❓ **Q1** - **título**: pergunta (com as opções quando houver)\n\n➡️ recomendação\n\n---",
    "Escreva cada pergunta de modo que \"sim\" aceite a recomendação. Não pergunte o que já foi respondido nem o que dá para deduzir do pedido.",
    round === 1
      ? "Nesta 1ª rodada, ANTES das perguntas, apresente 3 CONCEITOS VISUAIS realmente diferentes (skill premium, seção 5): nome, ideia central, como abre a primeira tela, a cena de rolagem assinatura (o que muda ao rolar), como fica no celular e a complexidade. Recomende um e explique por quê. Depois pergunte o essencial: conceito, público, objetivo do site (conversão), seções, contatos reais (WhatsApp, Instagram, endereço), fotos/vídeos que existem, o que NÃO pode ter."
      : "Use as respostas para abrir as decisões que dependiam delas (detalhes da cena de rolagem, ordem das seções, textos, mídias).",
    "Se não sobrar nenhuma decisão relevante, responda só a palavra PRONTO.",
    "Português do Brasil, direto, sem enrolação.",
    skills ? `\n${skills}` : "",
    studies.top.length ? `\nReferências que o dono mandou para estudar (use como nível de qualidade): ${studies.top.map((x: any) => `${x.name}: ${String(x.study).slice(0, 600)}`).join("\n")}` : "",
  ].join("\n");
  const { runGateway } = await import("./gateway");
  const { puterTargets } = await import("./puter-team.server");
  const { STRONG_FALLBACK } = await import("./build-quality");
  const puter = await puterTargets(db, "design");
  const r = await runGateway(
    db,
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: `Tipo: ${TYPE_LABEL[type].toLowerCase()}\n\nPedido do dono:\n${brief}${transcript ? `\n\nEntrevista até agora:\n${transcript}` : ""}` },
      ],
      temperature: 0.4,
      max_tokens: 3500,
    },
    { specialty: "code" as any, targets: [...puter, ...STRONG_FALLBACK.filter((t) => !puter.some((x) => x.provider_slug === t.provider_slug))] },
  );
  if (!r.ok) throw new Error(r.error ?? "IA indisponível para a entrevista");
  const text = String(r.text ?? "").trim();
  return { done: /^\**PRONTO\**\.?$/i.test(text) || text.length < 40, markdown: text, model: `${r.provider_slug} · ${r.model}` };
}

/** V45: "essa é a logo" junto com UMA imagem marca a imagem como logo (o nome do arquivo do celular não diz). */
export function markLogo(message: string, assets: ChatAsset[]): ChatAsset[] {
  const says = /\b(logo|logotipo|logomarca|marca)\b/i.test(message);
  if (!says || assets.some((a) => a.logo)) return assets;
  const site = assets.filter((a) => a.mode !== "ref");
  if (site.length !== 1) return assets;
  return assets.map((a) => (a === site[0] ? { ...a, logo: true } : a));
}

/** V45: junta as fotos que já foram enviadas nesta conversa (planos e projetos anteriores), sem repetir. */
export async function conversationAssets(db: any, conversationId: string): Promise<ChatAsset[]> {
  const { data } = await db
    .from("nexus_messages")
    .select("meta")
    .eq("conversation_id", conversationId)
    .eq("role", "assistant")
    .order("id", { ascending: false })
    .limit(80);
  const out: ChatAsset[] = [];
  const seen = new Set<string>();
  const jobIds: string[] = [];
  for (const m of (data ?? []) as any[]) {
    if (m.meta?.tool !== "project") continue;
    for (const a of (m.meta.assets ?? []) as ChatAsset[]) if (a?.path && !seen.has(a.path)) (seen.add(a.path), out.push(a));
    if (m.meta.jobId) jobIds.push(m.meta.jobId);
  }
  if (jobIds.length) {
    const { data: jobs } = await db.from("mq_jobs").select("meta").in("id", jobIds.slice(0, 20));
    for (const j of (jobs ?? []) as any[]) for (const a of (j.meta?.assets ?? []) as ChatAsset[]) if (a?.path && !seen.has(a.path)) (seen.add(a.path), out.push(a));
  }
  return out.slice(0, MAX_ASSETS);
}

/** Junta listas de fotos sem repetir (a mais nova primeiro não importa: a ordem de envio é mantida). */
export function mergeAssets(...lists: ChatAsset[][]): ChatAsset[] {
  const seen = new Map<string, ChatAsset>();
  for (const a of lists.flat()) if (a?.path) seen.set(a.path, { ...(seen.get(a.path) ?? {}), ...a, logo: Boolean(seen.get(a.path)?.logo || a.logo) || undefined });
  return [...seen.values()].slice(0, MAX_ASSETS);
}

/** Um turno do modo projeto no chat. Devolve o texto e o meta da resposta da Nexus. */
export async function projectChatTurn(
  db: any,
  p: { conversationId: string; message: string; attachments: { kind: string; name: string; data: string; mode?: string; path?: string }[]; userId: string | null },
): Promise<{ content: string; meta: ProjectMeta; passthrough?: boolean; projectNote?: string; pendingChange?: string }> {
  const { data: last } = await db
    .from("nexus_messages")
    .select("id, meta")
    .eq("conversation_id", p.conversationId)
    .eq("role", "assistant")
    .order("id", { ascending: false })
    .limit(20);
  const prev = ((last ?? []) as any[]).find((m) => m.meta?.tool === "project" && ["plan", "build", "interview"].includes(m.meta.phase))?.meta as ProjectMeta | undefined;
  const newAssets = markLogo(p.message, await saveChatImages(db, p.attachments));
  // V63.8: pedido de PROJETO NOVO ("faz um sistema de ponto", "quero um site de X") não é ajuste do projeto
  // anterior — nasce do zero. (Tweak usa artigo definido: "muda O site"; aqui exigimos "um/uma" = coisa nova.)
  const startingNew = /\b(cria|crie|criar|monta|monte|montar|fa[çc]a|faz|fazer|desenvolv\w+|gera|gere|gerar|quero|preciso de|preciso)\s+(um|uma|outro|outra)\s+(site|landing|p[aá]gina|sistema|painel|dashboard|app|aplicativo|loja|portal|jogo|ferramenta|calculadora|plataforma)\b/i.test(p.message)
    // V68: copiar/clonar/remixar uma referência NASCE DO ZERO (não é ajuste do anterior) — assim roda o remix
    // limpo (acha o frontend, descarta o backend). Tweak depois usa "muda/troca/ajusta O site", não "copia".
    || /(^|[\s"'“])(c[óo]pi[ae]|copi[ae]r|copie|clon[ae]|clon[ae]r|clone|remix\w*)\b/i.test(p.message);

  // V58.3: a atendente lê o que o dono quer. Pergunta ela RESPONDE (com o projeto em mente); comentário ela
  // pergunta se pode corrigir; só pedido (ou o "sim" depois da pergunta) vira correção, na hora.
  // V59.8: "gera o APK" / "transforma em app" → app Android do projeto entregue (opcional, grátis)
  if (prev?.phase === "build" && prev.jobId && !newAssets.length) {
    const { wantsAndroid, startAndroidApp } = await import("./app-android.server");
    if (wantsAndroid(p.message)) {
      const r = await startAndroidApp(db, { sourceId: prev.jobId, conversationId: p.conversationId, userId: p.userId }).catch((e: any) => ({ ok: false as const, message: `Não consegui começar o app: ${String(e?.message ?? e).slice(0, 200)}` }));
      if (!r.ok) return { content: r.message, meta: { tool: "project", phase: "info" } };
      return {
        content: `Gerando o app Android de **${r.name}** (grátis). Quando ficar pronto, eu mando aqui o APK para baixar e instalar no celular${process.env.ANDROID_KEYSTORE_B64 ? " e o AAB assinado para a Play Store" : ". Para a Play Store, quando você tiver a conta de desenvolvedor, coloque a chave de assinatura nos Secrets que eu passo a gerar o AAB também"}.`,
        meta: { tool: "project", phase: "info", appJobId: r.id } as any,
      };
    }
  }
  if (prev?.phase === "build" && prev.jobId && !startingNew) {
    const latest = ((last ?? []) as any[])[0]?.meta as ProjectMeta | undefined;
    if (latest?.pendingChange && isYes(p.message) && !isQuestion(p.message)) {
      p = { ...p, message: `${latest.pendingChange}${p.message.trim().length > 12 ? `\n${p.message}` : ""}` };
    } else if (latest?.pendingChange && latest.askedDetail && !isQuestion(p.message) && p.message.trim().length <= 80) {
      // V59.1: resposta curta à pergunta da Nexus ("Violeta") completa o pedido anterior
      p = { ...p, message: `${latest.pendingChange}\nDetalhe: ${p.message.trim()}` };
    } else if (!newAssets.length && !isBrokenRender(p.message)) {
      const { data: pj } = await db.from("mq_jobs").select("status, meta").eq("id", prev.jobId).maybeSingle();
      const name = pj?.meta?.plan?.name ?? prev.plan?.name ?? "projeto";
      const read: any = await readIntent(db, p.message, name);
      const intent: Intent = typeof read === "string" ? read : read.intent;
      if (intent === "falta") {
        return {
          content: `${read.ask} Assim que você responder, eu mudo só isso no projeto, sem mexer no resto.`,
          meta: { tool: "project", phase: "info", pendingChange: p.message.slice(0, 2000), askedDetail: true },
        };
      }
      if (intent !== "pedido") {
        const events = ((pj?.meta?.events ?? []) as any[]).slice(-10).map((e) => `- ${e.agent ? `${e.agent}: ` : ""}${String(e.text ?? "").slice(0, 200)}`).join("\n");
        const status = { succeeded: "entregue", failed: "falhou", running: "em construção", queued: "na fila" }[String(pj?.status)] ?? String(pj?.status ?? "");
        const projectNote = [
          `Contexto: o dono está falando do projeto "${name}" (${status}) que a Nexus criou nesta conversa.`,
          pj?.meta?.brief ? `Pedido original: ${String(pj.meta.brief).slice(0, 800)}` : "",
          events ? `Últimas etapas da construção:\n${events}` : "",
          "Responda exatamente o que ele perguntou ou disse, em português, curto e direto.",
          "REGRAS DURAS: você NÃO altera o site por esta conversa, NÃO escreve nem cola código do site, NÃO diz que já mudou, reverteu ou vai mudar algo sozinha. Quem altera é a Nexus, no cartão do projeto, quando ele pedir.",
          intent === "pergunta" || intent === "comentario"
            ? "Se a mensagem envolver uma mudança no projeto, termine perguntando se ele quer que você faça agora (ele responde \"sim\")."
            : "",
        ].filter(Boolean).join("\n");
        const pendingChange = intent === "comentario" || (intent === "pergunta" && new RegExp(ACTION).test(p.message.toLowerCase())) ? p.message.slice(0, 2000) : undefined;
        return { content: "", meta: { tool: "project", phase: "info", pendingChange }, passthrough: true, projectNote, pendingChange };
      }
    }
  }

  // depois de um projeto entregue (ou em construção): ajuste em cima dele
  // V63.8: só ajusta se NÃO for pedido de projeto novo (senão o novo nascia como "fix" do anterior)
  if (prev?.phase === "build" && prev.jobId && !startingNew) {
    const { data: job } = await db.from("mq_jobs").select("id, status, meta").eq("id", prev.jobId).maybeSingle();
    if (job && ["queued", "running"].includes(job.status)) {
      // V35: pergunta durante a construção vai para o chat normal (ela responde na hora)
      if (isQuestion(p.message)) return { content: "", meta: { tool: "project", phase: "info" }, passthrough: true };
      // pedido de mudança: fica anotado e vira ajuste sozinho quando esta versão terminar
      const { data: fresh } = await db.from("mq_jobs").select("meta").eq("id", job.id).single();
      const m = fresh?.meta ?? job.meta ?? {};
      const queued = [...((m.queued ?? []) as any[]), { text: p.message.slice(0, 2000), conversationId: p.conversationId, userId: p.userId, assets: newAssets, at: new Date().toISOString() }].slice(-8);
      await db.from("mq_jobs").update({ meta: { ...m, queued } }).eq("id", job.id);
      return {
        // V82: nada é cancelado. O pedido entra na construção que está rodando e ela segue com ele dentro,
        // sozinha — sem jogar "Cancelar" nem "espera terminar" para o dono.
        content: `Beleza — já peguei "${p.message.slice(0, 120)}" e vou emendar na construção que tá rodando, sem parar.${queued.length > 1 ? ` (${queued.length} pedidos teus entram nessa)` : ""} Continua aí embaixo.`,
        meta: { tool: "project", phase: "info" },
      };
    }
    if (job?.status === "succeeded") {
      const broken = isBrokenRender(p.message);
      const changes = broken
        ? `${p.message}\n\n(A tela está abrindo em branco / não aparece nada. Reconstrua para renderizar de verdade: a rota tem que bater com o endereço servido (basename no BrowserRouter), o app.json tem que estar completo e nenhuma tela pode quebrar ao abrir. Não entregue em branco.)`
        : p.message;
      const F = await import("./build.functions");
      const r = await F.buildStartCore(
        F.buildStartInput.parse({
          type: job.meta?.type,
          brief: job.meta?.brief,
          plan: job.meta?.plan,
          adjustOf: job.id,
          changes,
          assets: promoteRefs(mergeAssets((job.meta?.assets ?? []) as ChatAsset[], await conversationAssets(db, p.conversationId), newAssets), `${p.message}\n${job.meta?.brief ?? ""}`),
          visual: job.meta?.visual ?? "",
        }),
        p.userId,
      );
      return {
        content: broken
          ? "Vi que estava abrindo em branco. Reconstruindo para renderizar de verdade — acompanhe abaixo."
          : `Ajustando em cima da versão entregue: "${p.message.slice(0, 140)}". Acompanhe abaixo.`,
        meta: { tool: "project", phase: "build", jobId: r.id, rootId: (job.meta?.root_id as string | undefined) ?? job.id, type: job.meta?.type, plan: job.meta?.plan, ok: true },
      };
    }
  }

  // V45: o último projeto FALHOU → a mensagem é um ajuste do MESMO projeto (mesmo plano, mesmas fotos,
  // mais os pedidos anotados durante a construção). Antes virava um projeto novo, sem as fotos.
  // V63.8: a não ser que o dono peça um projeto NOVO — aí nasce do zero, não é retry do que falhou.
  if (prev?.phase === "build" && prev.jobId && !startingNew) {
    const { data: failed } = await db.from("mq_jobs").select("id, status, meta").eq("id", prev.jobId).maybeSingle();
    if (failed && ["failed", "cancelled"].includes(failed.status) && failed.meta?.brief) {
      if (isQuestion(p.message)) return { content: "", meta: { tool: "project", phase: "info" }, passthrough: true };
      const queued = ((failed.meta.queued ?? []) as any[]).map((q) => String(q.text ?? "")).filter(Boolean);
      // V59.1: o pedido da tentativa que falhou continua valendo (antes se perdia e só o último entrava)
      const changes = [String(failed.meta.changes ?? ""), ...queued, p.message].filter(Boolean).join("\n- ").slice(0, 4000);
      const assets = promoteRefs(mergeAssets((failed.meta.assets ?? []) as ChatAsset[], await conversationAssets(db, p.conversationId), ...((failed.meta.queued ?? []) as any[]).map((q) => (q.assets ?? []) as ChatAsset[]), newAssets), `${changes}\n${failed.meta.brief ?? ""}`);
      const F = await import("./build.functions");
      const r = await F.buildStartCore(
        F.buildStartInput.parse({
          type: failed.meta.type,
          brief: `${failed.meta.brief}\n\nPedidos do dono depois da tentativa que falhou:\n- ${changes}`.slice(0, 6000),
          plan: failed.meta.plan,
          assets,
          visual: failed.meta.visual ?? "",
          ...(failed.meta.adjust_of ? { adjustOf: failed.meta.adjust_of, changes } : { retryOf: failed.id }),
        }),
        p.userId,
      );
      const photos = assets.filter((a) => a.mode !== "ref").length;
      return {
        content: `A versão anterior não terminou, então refaço o MESMO projeto com o seu pedido${photos ? ` e as ${photos} foto(s) que você mandou` : ""}: "${p.message.slice(0, 140)}". Acompanhe abaixo.`,
        meta: { tool: "project", phase: "build", jobId: r.id, rootId: (failed.meta.root_id as string | undefined) ?? failed.id, type: failed.meta.type, plan: failed.meta.plan, ok: true },
      };
    }
  }

  const replanning = prev?.phase === "plan" && !prev.approved && prev.plan;
  const interviewing = prev?.phase === "interview" && !prev.interview?.done;
  const carry = replanning || interviewing;
  const type = carry ? prev!.type! : detectType(p.message);
  let brief = replanning ? `${prev!.brief}\n\nComplemento do dono: ${p.message}` : interviewing ? prev!.brief! : p.message;
  // V47: projeto novo na MESMA conversa continua com as fotos já enviadas nela (antes ia sem nenhuma e a Nexus
  // inventava imagens); "use as imagens que mandei" também traz as que tinham ido como referência
  const assets = promoteRefs(mergeAssets(carry ? (prev!.assets ?? []) : [], await conversationAssets(db, p.conversationId), newAssets), `${p.message}\n${carry ? prev!.brief ?? "" : ""}`);
  const studied = [...(interviewing ? (prev!.interview?.studied ?? []) : []), ...(await studyGithubLinks(db, p.message, type, p.userId))];
  const youtube = [...new Set([...(interviewing ? (prev!.interview?.youtube ?? []) : []), ...youtubeEmbeds(`${replanning ? prev!.brief : ""} ${p.message}`)])];
  const visualNew = await studyRefs(db, newAssets, `Referências: ${brief.slice(0, 60)}`);
  const visual = [carry ? prev!.visual : null, visualNew].filter(Boolean).join(" ") || null;

  // V36: projeto novo começa pela entrevista; o plano só sai depois das respostas (ou de "pode seguir")
  if (!replanning) {
    let transcript = "";
    let round = 1;
    let go = false;
    if (interviewing) {
      round = (prev!.interview?.round ?? 1) + 1;
      transcript = `${prev!.interview?.transcript ?? ""}\n\n### Rodada ${round - 1}\nPerguntas: ${(prev!.interview?.last ?? "").slice(0, 2500)}\nResposta do dono: ${p.message}`.trim();
      go = wantsToSkipInterview(p.message) || round > 3;
    }
    if (!go) {
      const q = await interviewRound(db, type, brief, transcript, round);
      if (!q.done)
        return {
          content: `${round === 1 ? "Antes de montar o plano, preciso decidir algumas coisas com você.\n\n" : ""}${q.markdown}${INTERVIEW_FOOTER}`,
          meta: { tool: "project", phase: "interview", ok: true, type, brief, assets, visual, ai: q.model, interview: { round, transcript, last: q.markdown, youtube, studied } },
        };
    }
    if (transcript)
      brief = `${brief.slice(0, 1500)}\n\nEntrevista com o dono (siga TODAS as decisões; onde ele aceitou ou disse "pode seguir", vale a recomendação):\n${transcript.slice(-3800)}`;
  }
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
  // V47: com fotos do cliente, a Nexus não inventa imagens (era daí que vinham as fotos de planta)
  if (assets.some((a) => a.mode === "site") && Array.isArray((r.plan as any)?.images)) (r.plan as any).images = [];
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

