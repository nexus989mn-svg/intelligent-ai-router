// "Criar projeto": memória do que deu certo. Projeto aprovado vira modelo; erro corrigido vira lição.
// Tudo fica em mq_jobs (kind "build"), sem tabela nova.
export type BuildType = "landing" | "sistema" | "livre";
/** Rótulos do tipo de projeto (V41: "livre" = app, jogo, ferramenta…, feito peça por peça). */
export const TYPE_LABEL: Record<BuildType, string> = { landing: "Landing page", sistema: "Sistema com login e painel", livre: "Projeto livre (app, jogo, ferramenta)" };
export const TYPE_PARTS: Record<BuildType, string> = { landing: "Seções", sistema: "Telas", livre: "Telas e partes" };

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );

export function jaccard(a: string, b: string) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}

export function cosine(a: number[], b: number[]) {
  let d = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    d += a[i]! * b[i]!;
    x += a[i]! ** 2;
    y += b[i]! ** 2;
  }
  return x && y ? d / Math.sqrt(x * y) : 0;
}

/** Melhor projeto aprovado parecido com o pedido (mesmo tipo). Abaixo do mínimo, nenhum. */
export function bestModel(
  brief: string,
  emb: number[] | null,
  approved: { id: string; prompt: string; meta: any }[],
) {
  let best: { id: string; title: string; score: number } | null = null;
  for (const a of approved) {
    const e = Array.isArray(a.meta?.emb) ? (a.meta.emb as number[]) : null;
    const score = emb && e ? cosine(emb, e) : jaccard(brief, a.meta?.brief ?? a.prompt);
    const min = emb && e ? 0.6 : 0.12;
    if (score >= min && (!best || score > best.score)) best = { id: a.id, title: a.meta?.plan?.name ?? a.prompt.slice(0, 60), score };
  }
  return best;
}

export async function approvedBuilds(db: any, type: BuildType) {
  const { data } = await db
    .from("mq_jobs")
    .select("id, prompt, meta")
    .eq("kind", "build")
    .eq("status", "succeeded")
    .order("created_at", { ascending: false })
    .limit(200);
  return ((data ?? []) as any[]).filter((j) => j.meta?.approved === true && j.meta?.type === type && j.meta?.zip_path);
}

export async function briefEmbedding(brief: string) {
  try {
    const { embed } = await import("./study.server");
    return (await embed([brief.slice(0, 2000)]))?.[0] ?? null;
  } catch {
    return null;
  }
}

/** Lições aprendidas nos projetos do mesmo tipo (mais novas primeiro, sem repetir). */
export async function lessonsFor(db: any, type: BuildType, max = 20) {
  const { data } = await db
    .from("mq_jobs")
    .select("meta")
    .eq("kind", "build")
    .order("created_at", { ascending: false })
    .limit(150);
  return mergeLessons(((data ?? []) as any[]).filter((j) => j.meta?.type === type).map((j) => j.meta?.lessons ?? []), max);
}

export function mergeLessons(lists: unknown[][], max = 20) {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of lists)
    for (const l of list) {
      const s = String(l ?? "").trim().slice(0, 240);
      const k = s.toLowerCase().replace(/\W+/g, " ").trim();
      if (s.length < 8 || seen.has(k)) continue;
      seen.add(k);
      out.push(s);
      if (out.length >= max) return out;
    }
  return out;
}

/** Plano devolvido pela IA → formato fixo (ou null). */
export function parsePlan(text: string) {
  const m = /\{[\s\S]*\}/.exec(text ?? "");
  if (!m) return null;
  let p: any;
  try {
    p = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const list = (x: unknown, n = 20) =>
    (Array.isArray(x) ? x : [])
      .map((v) => (typeof v === "string" ? v : (v?.name ?? v?.title ?? JSON.stringify(v))))
      .map((v) => String(v).slice(0, 300))
      .filter(Boolean)
      .slice(0, n);
  const steps = (Array.isArray(p.steps) ? p.steps : [])
    .map((s: any) => ({
      title: String(s?.title ?? s ?? "").slice(0, 80),
      detail: String(s?.detail ?? "").slice(0, 1200),
      who: (s?.who === "logic" ? "logic" : "design") as "design" | "logic",
    }))
    .filter((s: any) => s.title)
    .slice(0, 8);
  if (!p.name || !steps.length) return null;
  const images = (Array.isArray(p.images) ? p.images : [])
    .map((x: any) => ({
      name: String(x?.name ?? "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40),
      prompt: String(x?.prompt ?? "").slice(0, 600),
      kind: (["image", "video", "audio"].includes(x?.kind) ? x.kind : "image") as "image" | "video" | "audio",
    }))
    .filter((x: any) => x.name && x.prompt.length >= 5)
    .filter((x: any, i: number, all: any[]) => x.kind !== "video" || all.slice(0, i).filter((y) => y.kind === "video").length < 2)
    .slice(0, 6);
  return {
    name: String(p.name).slice(0, 80),
    summary: String(p.summary ?? "").slice(0, 600),
    pages: list(p.pages),
    features: list(p.features, 30),
    data: list(p.data),
    outOfScope: list(p.outOfScope ?? p.out_of_scope),
    questions: list(p.questions, 6),
    images,
    steps,
  };
}
export type BuildPlan = NonNullable<ReturnType<typeof parsePlan>>;

// ---------- skills na criação ----------
/** Seções "## N. Título" de uma skill, dentro do orçamento de caracteres. */
export function skillSections(text: string, wanted: string[], budget: number) {
  const parts = text.split(/\n(?=## )/);
  const keep = parts.filter((p) => wanted.some((w) => p.startsWith(`## ${w}`)));
  let out = "";
  for (const p of keep.length ? keep : parts) {
    if (out.length + p.length > budget) {
      out += p.slice(0, Math.max(0, budget - out.length));
      break;
    }
    out += `${p}\n`;
  }
  return out.trim();
}

/** Skills que entram em cada fase: plano (grill-me + direção) e construção (premium, cinematográfica, Ponytail). */
export async function buildSkills(admin: any, phase: "plan" | "build" | "fix" | "review", type: BuildType) {
  const { loadSkills } = await import("./skills.server");
  const rows = (await loadSkills(admin)).filter((s: any) => s.enabled !== false);
  const get = (slug: string) => rows.find((s: any) => s.slug === slug)?.instructions as string | undefined;
  const picks: { slug: string; text: string }[] = [];
  const add = (slug: string, wanted: string[], budget: number) => {
    const t = get(slug);
    if (t) picks.push({ slug, text: wanted.length ? skillSections(t, wanted, budget) : t.slice(0, budget) });
  };
  // V38: skills do Matt Pocock, cada uma na sua etapa
  if (phase === "fix") {
    // corrigir build/teste/erro do navegador: reproduzir, hipóteses, uma mudança por vez
    add("mp-diagnosticar-bugs", ["Phase 1", "Phase 2", "Phase 3", "Phase 5"], 3200);
  } else if (phase === "review") {
    // revisão: faz o que foi pedido (spec) + padrões e "cheiros" de código
    {
      // só a parte útil para revisar o projeto gerado: os dois eixos + a lista de "cheiros" de código
      const t = get("mp-code-review");
      if (t) {
        const smells = t.slice(Math.max(0, t.indexOf("On top of whatever")), t.indexOf("### 4.") > 0 ? t.indexOf("### 4.") : undefined);
        const axes = t.slice(Math.max(0, t.indexOf("## Why two axes")));
        picks.push({ slug: "mp-code-review", text: `Revise em dois eixos: Spec (faz exatamente o que foi pedido no plano e no ajuste?) e Padrões (segue as regras do projeto?). Não misture os dois.\n\n${smells.slice(0, 2400)}\n\n${axes.slice(0, 600)}` });
      }
    }
    if (type === "sistema") add("mp-design-de-codigo", ["Principles", "Designing for testability"], 1400);
  } else if (phase === "plan") {
    add("grill-me", [], 1900);
    if (type === "landing") add("premium-business-websites", ["2.", "4.", "7.", "8.", "10."], 5000);
    else if (type === "livre") {
      // modo livre: desenho em módulos profundos e testáveis desde o plano
      add("mp-design-de-codigo", ["Glossary", "Principles", "Designing for testability"], 2400);
    } else {
      add("planejamento-de-projeto", [], 800);
      // sistema: módulos profundos (interface pequena, regra escondida) desde o plano
      add("mp-design-de-codigo", ["Glossary", "Principles"], 1600);
    }
  } else {
    // V35: a direção cinematográfica vale para landing E sistema (o painel também precisa ser bonito)
    if (type === "landing") add("premium-business-websites", ["7.", "8.", "10.", "11.", "12.", "15."], 6500);
    else if (type === "livre") add("frontend-design", [], 2500);
    else add("premium-business-websites", ["7.", "11.", "15."], 3000);
    add("cinematic-web-studio", ["Creative direction", "Motion and 3D", "Performance and accessibility"], 3200);
    if (type === "sistema" || type === "livre") {
      add("revisao-de-codigo", [], 600);
      // sistema: testes pela interface pública, um de cada vez (TDD) e módulos fáceis de testar
      add("mp-tdd", ["What a good test is", "Anti-patterns", "Rules of the loop"], 3000);
      add("mp-design-de-codigo", ["Designing for testability"], 900);
    }
    // V55: site não usa Ponytail (a regra de "código mínimo" puxava para o kit pronto e matava a cena)
    if (type !== "landing") add("ponytail", ["The smallest complete change"], 1200);
  }
  if (picks.length) {
    const { markSkillsUsed } = await import("./skills.server");
    await markSkillsUsed(admin, picks.map((p) => p.slug)).catch(() => undefined);
  }
  return picks.map((p) => `### Skill: ${p.slug}\n${p.text}`).join("\n\n");
}

/**
 * V55: a equipe por trás da Nexus. Cada agente recebe SÓ as skills da sua função (da área + cinematográfica
 * + premium), no pedaço que ele usa — assim a equipe inteira gasta o mesmo que a criação gastava antes.
 */
export type AgentRole = "roteirista" | "revisor" | "cena" | "redator" | "conferente";
export async function agentSkills(admin: any): Promise<Record<AgentRole, string>> {
  const { loadSkills } = await import("./skills.server");
  const rows = (await loadSkills(admin)).filter((s: any) => s.enabled !== false);
  const get = (slug: string) => rows.find((s: any) => s.slug === slug)?.instructions as string | undefined;
  const used = new Set<string>();
  const part = (slug: string, wanted: string[], budget: number) => {
    const t = get(slug);
    if (!t) return "";
    used.add(slug);
    return `### Skill: ${slug}\n${wanted.length ? skillSections(t, wanted, budget) : t.slice(0, budget)}`;
  };
  const join = (...xs: string[]) => xs.filter(Boolean).join("\n\n");
  // base que TODOS recebem: os princípios das duas skills principais (curto, para não multiplicar o gasto)
  const core = join(part("premium-business-websites", ["1. Operating principles"], 1600), part("cinematic-web-studio", ["Creative direction"], 1400));
  const out0 = {
    // roteirista: interroga o pedido (grill-me) e escreve a história da página
    roteirista: join(
      part("grill-me", [], 1900),
      part("cinematic-web-studio", ["Creative direction", "Scene recipes"], 3000),
      part("premium-business-websites", ["8. Design meaningful", "5. Present"], 3000),
      part("diretor-de-arte", [], 600),
    ),
    // revisor do roteiro: história útil, celular, sem exagero, sem inventar
    revisor: join(
      part("premium-business-websites", ["8. Design meaningful", "15. Verification"], 2600),
      part("cinematic-web-studio", ["Performance and accessibility"], 1200),
      part("designer-revisao-final", [], 400),
    ),
    // programador de cena: ofício de movimento e desempenho
    cena: join(
      part("cinematic-web-studio", ["Motion and 3D", "Scene recipes", "Performance and accessibility"], 4200),
      part("premium-business-websites", ["9. Choose technology", "12. Performance"], 2200),
    ),
    // redator: texto que vende sem inventar nada
    redator: join(
      part("copywriting-ptbr", [], 900),
      part("designer-leitura-do-pedido", [], 400),
      part("premium-business-websites", ["4. Research", "10. Implement conversion", "13. SEO"], 2600),
    ),
    // conferente: olha o resultado como cliente exigente
    conferente: join(
      part("premium-business-websites", ["15. Verification"], 2200),
      part("cinematic-web-studio", ["Performance and accessibility — teaching"], 1200),
      part("designer-revisao-final", [], 400),
    ),
  };
  const out = Object.fromEntries(Object.entries(out0).map(([k, v]) => [k, join(`### Base da equipe (skills principais)\n${core}`, v)])) as Record<AgentRole, string>;
  if (used.size) {
    const { markSkillsUsed } = await import("./skills.server");
    await markSkillsUsed(admin, [...used]).catch(() => undefined);
  }
  return out;
}

/** V55: o que a Nexus aprendeu de TODAS as referências e sites aprovados — só a técnica, curtinho (nunca layout). */
export function techniqueNotes(all: Study[], max = 8, each = 550) {
  return all
    .filter((s) => (s.techniques || s.study).trim().length > 40)
    .slice(0, max)
    .map((s) => `- ${s.name}: ${String(s.techniques || s.study).replace(/\s+/g, " ").slice(0, each)}`)
    .join("\n");
}

/**
 * V58: o pedido citou um site estudado ("no estilo do risko.vexion.site", "copia o site da cacau-show")?
 * Então a construção parte do código inteiro dele (remix): só o conteúdo muda.
 */
export function wantsExactCopy(text: string) {
  // normaliza acentos para "Cópia", "cópia", "copia" caírem no mesmo teste
  const t = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b(copi(a|e|ar|ando)|clon(e|a|ar)|igualzinho|identico|exatamente igual|copia (fiel|exata|inteira|inteiro)|mesmo site)\b/.test(t) || /\bigual a(o)? \w/.test(t);
}

export function remixRefFor(all: { id: string; name: string; source: string; source_url?: string | null; source_zip?: string | null }[], text: string): { id: string | null; name: string; url: string | null; zip: boolean } | null {
  const low = text.toLowerCase();
  if (!low.trim()) return null;
  // V59: referência é ESTUDO (técnica e inspiração). Cópia inteira só quando o dono pede com essas palavras.
  if (!wantsExactCopy(low)) return null;
  // normaliza nome e texto: tira acento, troca -/_ por espaço e remove sufixos (codigo, site, projeto…)
  // assim "cacau show" casa com o estudo "cacau-show-codigo".
  const simplify = (x: string) =>
    x
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/.*$/, "")
      .replace(/\.(site|com|app|com\.br|net)\b/g, " ")
      .replace(/[-_]+/g, " ")
      .replace(/\b(codigo|code|site|projeto|clone)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const lowS = simplify(text);
  for (const s of all) {
    if (s.source !== "referencia" || (!s.source_url && !s.source_zip)) continue;
    const keys = [simplify(s.name), s.source_url ? simplify(s.source_url) : ""]
      .map((k) => k.trim())
      .filter((k) => k.length >= 4);
    if (keys.some((k) => lowS.includes(k))) return { id: s.id, name: s.name, url: s.source_url ?? null, zip: Boolean(s.source_zip) };
  }
  // V59.4: "copia esse sistema/site/jogo: https://..." — pelo link direto, sem precisar cadastrar como referência
  const link = /\bhttps?:\/\/[^\s"'<>]+/i.exec(text)?.[0]?.replace(/[).,;!?]+$/, "");
  if (link) {
    try {
      const u = new URL(link);
      return { id: null, name: u.hostname.replace(/^www\./, ""), url: u.toString(), zip: false };
    } catch {
      return null;
    }
  }
  return null;
}

// ---------- estudos de técnica (referências e projetos aprovados) ----------
export type Study = { id: string; name: string; type: BuildType; study: string; techniques: string; fingerprint: string[]; emb: number[] | null; source: "referencia" | "aprovado"; source_url?: string | null; source_zip?: string | null };

export async function allStudies(db: any, type: BuildType): Promise<Study[]> {
  const { data } = await db
    .from("mq_jobs")
    .select("id, kind, prompt, meta")
    .in("kind", ["build_ref", "build"])
    .order("created_at", { ascending: false })
    .limit(300);
  return ((data ?? []) as any[])
    // V35: referência de técnica (ex.: ZIP da barbearia) vale para qualquer tipo; projeto aprovado só para o mesmo tipo
    .filter((j) => j.meta?.study && (j.kind === "build_ref" ? j.meta?.active !== false : j.meta?.type === type && j.meta?.approved === true))
    .map((j) => ({
      id: j.id,
      name: j.kind === "build_ref" ? j.prompt : (j.meta?.plan?.name ?? j.prompt),
      type: (j.meta?.type ?? type) as BuildType,
      study: String(j.meta.study),
      techniques: typeof j.meta.techniques === "string" ? j.meta.techniques : "",
      fingerprint: Array.isArray(j.meta.fingerprint) ? j.meta.fingerprint : [],
      emb: Array.isArray(j.meta.emb) ? j.meta.emb : null,
      source: j.kind === "build_ref" ? "referencia" : "aprovado",
      source_url: typeof j.meta.source_url === "string" ? j.meta.source_url : null,
      source_zip: typeof j.meta.source_zip === "string" ? j.meta.source_zip : null,
    }));
}

/** Estudos para o projeto (referências sempre + aprovados parecidos) + a impressão digital de TODOS (a trava contra cópia vale para todos). */
export async function studiesFor(db: any, type: BuildType, brief: string, emb: number[] | null) {
  const all = await allStudies(db, type);
  const ranked = all
    .map((s) => ({ s, score: emb && s.emb ? cosine(emb, s.emb) : jaccard(brief, `${s.name} ${s.study.slice(0, 1500)}`) }))
    .sort((a, b) => b.score - a.score);
  const fp = new Set<string>();
  for (const s of all) for (const h of s.fingerprint) if (fp.size < 20_000) fp.add(h);
  // V51: estudo só entra se tiver a ver com ESTE pedido (antes o da barbearia entrava em pizzaria e confeitaria,
  // e todos os sites saíam com a mesma cara). Citou o nome do estudo no pedido → entra sempre.
  const low = brief.toLowerCase();
  const named = (x: { s: any }) => String(x.s.name ?? "").length >= 4 && low.includes(String(x.s.name).toLowerCase().replace(/\.(site|com|app)$/, ""));
  // assunto em comum (sem as palavras que todo pedido tem: site, cinematográfico, landing…)
  const GENERIC = /^(site|sites|cinematografico|cinematográfico|landing|page|pagina|página|moderno|premium|animacao|animação|animações|scroll|whatsapp|cria|criar|faz|fazer|para|com|uma|um|que|alto|padrao|padrão|nivel|nível|design|visual|responsivo)$/;
  const topic = (t: string) => new Set([...words(t)].filter((w) => w.length >= 4 && !GENERIC.test(w)));
  const mine = topic(brief);
  const shared = (x: { s: any }) => {
    const theirs = topic(`${x.s.name} ${String(x.s.study ?? "").slice(0, 1500)}`);
    let n = 0;
    for (const w of mine) if (theirs.has(w)) n++;
    return n;
  };
  const near = (x: { s: any; score: number }) => named(x) || shared(x) >= 2;
  const refs = ranked.filter((x) => x.s.source === "referencia" && near(x)).slice(0, 2);
  const approved = ranked.filter((x) => x.s.source === "aprovado" && near(x)).slice(0, 4 - refs.length);
  return { top: [...refs, ...approved].map((x) => x.s), fingerprint: [...fp], total: all.length };
}

/** IA forte (Claude pelo Puter, se houver) escreve o estudo de técnica. */
export async function writeStudy(admin: any, name: string, files: { path: string; content: string }[]) {
  const { STUDY_SYSTEM, pickStudyFiles } = await import("./build-ref");
  const pick = pickStudyFiles(files);
  if (!pick.length) throw new Error("Não achei arquivos de código para estudar (CSS, componentes, páginas).");
  const { runGateway } = await import("./gateway");
  const r = await runGateway(
    admin,
    {
      messages: [
        { role: "system", content: STUDY_SYSTEM },
        { role: "user", content: `Projeto: ${name}\n\n${pick.map((f) => `=== ${f.path} ===\n${f.content}`).join("\n\n")}`.slice(0, 70_000) },
      ],
      temperature: 0.2,
      max_tokens: 2500,
    },
    { specialty: "code" as any, targets: await (await import("./puter-team.server")).puterTargets(admin, "design") },
  );
  if (!r.ok) throw new Error(r.error ?? "IA indisponível");
  return { study: r.text.slice(0, 12_000), model: `${r.provider_slug} · ${r.model}` };
}

/** Projeto aprovado: abre o próprio ZIP e vira estudo + impressão digital. */
export async function studyFromBuild(admin: any, zipPath: string, name: string) {
  const dl = await admin.storage.from("nexus-media").download(zipPath);
  if (dl.error || !dl.data) throw new Error("ZIP do projeto indisponível");
  const { unzipSync, strFromU8 } = await import("fflate");
  const entries = unzipSync(new Uint8Array(await dl.data.arrayBuffer()), {
    filter: (f) => !f.name.endsWith("/") && f.originalSize < 200_000 && !/node_modules|dist\/|shots\/|\.png$|\.jpe?g$|\.webp$|lock/i.test(f.name),
  });
  const files = Object.entries(entries).map(([path, b]) => ({ path, content: strFromU8(b) }));
  const { fingerprint, extractTechniques } = await import("./build-ref");
  const w = await writeStudy(admin, name, files);
  return { ...w, fingerprint: fingerprint(files), techniques: extractTechniques(files) };
}

// ---------- V39: peças aprendidas (kit que cresce) ----------
export type KitComponent = { target: "landing" | "sistema" | "livre"; name: string; doc: string; code: string; example: unknown; scene: boolean };

/** Peças ativas para um projeto: sites recebem as seções aprendidas; sistemas, as telas aprovadas (como exemplo). */
export async function kitComponents(admin: any, type: string | undefined): Promise<KitComponent[]> {
  const target = type === "sistema" ? "sistema" : type === "livre" ? "livre" : "landing";
  const { data } = await admin
    .from("mq_jobs")
    .select("prompt, meta")
    .eq("kind", "kit_component")
    .order("finished_at", { ascending: false })
    .limit(60);
  return ((data ?? []) as any[])
    .filter((j) => j.meta?.active !== false && !j.meta?.pending && (j.meta?.target ?? "landing") === target && typeof j.meta?.code === "string")
    .slice(0, target === "landing" ? 16 : 12)
    .map((j) => ({
      target,
      name: String(j.prompt),
      doc: String(j.meta.doc ?? "").slice(0, 600),
      code: String(j.meta.code),
      example: j.meta.example ?? {},
      scene: Boolean(j.meta.scene),
    }));
}

const COMP_NAME = /^[A-Z][A-Za-z0-9]{2,40}$/;
/** Guarda (ou atualiza) uma peça que passou em TODOS os testes de um projeto. */
export async function saveKitComponent(admin: any, jobId: string, c: any, opts: { pending?: boolean; owner?: string | null } = {}) {
  const target = c?.target === "sistema" ? "sistema" : c?.target === "livre" ? "livre" : "landing";
  const name = String(c?.name ?? "");
  const code = String(c?.code ?? "");
  if (!COMP_NAME.test(name)) throw new Error("nome inválido");
  // peça do modo livre pode ser lógica pura (sem componente padrão); seção/tela precisam exportar o componente
  if (code.length < 80 || code.length > 60_000 || (target !== "livre" && !/export default function/.test(code))) throw new Error("código inválido");
  // o kit não aceita peça que mexe em coisa sensível: rede, armazenamento, eval
  if (/\b(eval|new Function|document\.cookie|localStorage|sessionStorage|fetch\s*\(|XMLHttpRequest|WebSocket|import\s*\(\s*["']https?:)/.test(code)) throw new Error("código com recurso não permitido no kit");
  let example: unknown = c?.example ?? {};
  if (JSON.stringify(example).length > 8000) example = {};
  const meta = {
    target,
    code,
    doc: String(c?.doc ?? "").slice(0, 600),
    example,
    scene: Boolean(c?.scene),
    source: c?.source ? String(c.source).slice(0, 120) : null,
    from_job: jobId,
    // V42: peça de membro chega desligada e "para aprovar"; só o admin libera para o kit de todos
    active: !opts.pending,
    pending: Boolean(opts.pending),
    owner: opts.owner ?? null,
  };
  const { data: prev } = await admin.from("mq_jobs").select("id, meta").eq("kind", "kit_component").eq("prompt", name).maybeSingle();
  // membro nunca sobrescreve peça aprovada: a dele entra com outro nome, para revisão
  if (prev && opts.pending && !prev.meta?.pending) return saveKitComponent(admin, jobId, { ...c, name: `${name.slice(0, 34)}M${Date.now().toString(36).slice(-4)}` }, opts);
  if (prev) {
    await admin.from("mq_jobs").update({ meta: { ...meta, version: Number(prev.meta?.version ?? 1) + 1, active: prev.meta?.active !== false }, finished_at: new Date().toISOString() }).eq("id", prev.id);
    return prev.id as string;
  }
  const { data: row, error } = await admin
    .from("mq_jobs")
    .insert({ kind: "kit_component", prompt: name, status: "succeeded", source: "build", model: "nexus-auto", finished_at: new Date().toISOString(), meta: { ...meta, version: 1 } })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return row.id as string;
}
