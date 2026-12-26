// Criar projeto: você descreve, a Nexus planeja, você aprova, a máquina do GitHub constrói, testa,
// audita e entrega o ZIP com prints. "Ficou bom" ensina a Nexus a fazer igual nos próximos.
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BookOpen,
  CheckCircle2,
  FileArchive,
  Github,
  Globe,
  Trash2,
  Download,
  GraduationCap,
  Hammer,
  ImagePlus,
  Loader2,
  RefreshCw,
  Sparkles,
  ThumbsUp,
  TriangleAlert,
  Wand2,
} from "lucide-react";
import {
  buildApprove,
  buildAssetsPrepare,
  buildLessons,
  buildList,
  buildPlan,
  buildRefCreate,
  buildRefFromUrl,
  buildRefUploadUrl,
  buildRefAttachZip,
  buildRefList,
  buildRefUpdate,
  buildStart,
  buildLearnStart,
  buildComponentList,
  buildComponentUpdate,
} from "@/lib/nexus/build.functions";
import { fingerprint, pickStudyFiles } from "@/lib/nexus/build-ref";
import { base64ToBytes, unzipToFiles } from "@/lib/nexus/project-zip";
import { secFetchGithub } from "@/lib/nexus/security-lab.functions";
import { myAccess } from "@/lib/nexus/members.functions";
import type { BuildPlan } from "@/lib/nexus/build.server";
import { EmptyState, Panel } from "./ui-kit";

type BuildType = "landing" | "sistema" | "livre";
const TYPE_SHORT: Record<string, string> = { landing: "Landing", sistema: "Sistema", livre: "Livre" };
const TYPES: { id: BuildType; label: string; hint: string }[] = [
  { id: "landing", label: "Landing page", hint: "Site de uma página, cinematográfico, com WhatsApp" },
  { id: "sistema", label: "Sistema com login e painel", hint: "Login, telas do painel e banco com RLS (Supabase)" },
  { id: "livre", label: "Qualquer coisa (app, jogo, ferramenta)", hint: "A Nexus desenha em peças, escreve e testa uma por vez, e usa no navegador antes de entregar" },
];

const safeName = (n: string) =>
  n
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w.-]+/g, "-")
    .slice(-80);

async function uploadAssets(prepare: (a: any) => Promise<any>, originals: File[]) {
  if (!originals.length) return [];
  const { shrinkImage } = await import("@/lib/nexus/image-shrink");
  const files = await Promise.all(originals.map((f) => shrinkImage(f)));
  const names = files.map((f) => safeName(f.name));
  const r = await prepare({ data: { names } });
  for (const [i, f] of files.entries()) {
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", f);
    const up = await fetch(r.files[i].uploadUrl, { method: "PUT", body: form, headers: { "x-upsert": "true" } });
    if (!up.ok) throw new Error(`envio de ${f.name} falhou (${up.status})`);
  }
  return r.files.map((x: any) => ({ name: x.name, path: x.path }));
}

export function BuildPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(buildList);
  const list = useQuery({
    queryKey: ["builds"],
    queryFn: () => listFn(),
    refetchInterval: (q) => ((q.state.data as any)?.rows?.some((r: any) => ["queued", "running"].includes(r.status)) ? 8000 : false),
  });
  // V42: aprendizado e referências são do admin; o membro vê só criar e os projetos dele
  const accessFn = useServerFn(myAccess);
  const access = useQuery({ queryKey: ["my-access"], queryFn: () => accessFn(), staleTime: 60_000 });
  const isAdmin = Boolean(access.data?.isAdmin);
  return (
    <div className="space-y-4">
      <NewBuild onStarted={() => qc.invalidateQueries({ queryKey: ["builds"] })} />
      {isAdmin ? <Learned /> : null}
      {isAdmin ? <References /> : null}
      <Panel title="Projetos" icon={Hammer}>
        {list.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : !list.data?.rows.length ? (
          <EmptyState icon={Hammer} title="Nenhum projeto ainda" hint="Descreva um projeto acima para começar." />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.data.rows.map((r) => (
              <BuildCard key={r.id} r={r} onChange={() => qc.invalidateQueries({ queryKey: ["builds"] })} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function NewBuild({ onStarted }: { onStarted: () => void }) {
  const [type, setType] = useState<BuildType>("landing");
  const [brief, setBrief] = useState("");
  const [feedback, setFeedback] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [res, setRes] = useState<{ plan: BuildPlan; model: { title: string } | null; ai: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const planFn = useServerFn(buildPlan);
  const prepare = useServerFn(buildAssetsPrepare);
  const start = useServerFn(buildStart);

  const plan = useMutation({
    mutationFn: (redo: boolean) =>
      planFn({ data: { type, brief: brief.trim(), feedback: redo ? feedback.trim() : "", previous: redo ? (res?.plan ?? null) : null } }),
    onSuccess: (r) => {
      setRes(r as any);
      setFeedback("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const go = useMutation({
    mutationFn: async () => {
      const assets = await uploadAssets(prepare, files);
      return start({ data: { type, brief: brief.trim(), plan: res!.plan, assets } });
    },
    onSuccess: (r) => {
      toast.success(r.fromModel ? "Construindo a partir de um projeto que você aprovou." : "Construindo na máquina do GitHub.");
      setRes(null);
      setBrief("");
      setFiles([]);
      onStarted();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const busy = plan.isPending || go.isPending;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Novo projeto" icon={Wand2}>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setType(t.id);
                setRes(null);
              }}
              className={`rounded-lg border px-3 py-2 text-left text-xs ${type === t.id ? "border-primary/40 bg-primary/10 text-primary" : "border-white/10 text-muted-foreground"}`}
            >
              <b className="block">{t.label}</b>
              <span className="text-[10.5px]">{t.hint}</span>
            </button>
          ))}
        </div>
        <textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={6}
          placeholder={
            type === "landing"
              ? "Ex.: landing page cinematográfica para a barbearia X em Santo André. Serviços: corte, barba, sobrancelha. WhatsApp 11 9xxxx-xxxx. Clima escuro, dourado."
              : "Ex.: sistema de agendamento: cliente escolhe serviço e horário, o dono vê a agenda do dia, cadastra serviços e preços."
          }
          className="mt-3 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-xs outline-none"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,video/mp4,video/webm"
            className="hidden"
            onChange={(e) => setFiles([...(e.target.files ?? [])].slice(0, 10))}
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs"
          >
            <ImagePlus className="size-3.5" /> Logo e fotos {files.length ? `(${files.length})` : ""}
          </button>
          <button
            onClick={() => plan.mutate(false)}
            disabled={busy || brief.trim().length < 10}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {plan.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
            Montar plano
          </button>
        </div>
        <p className="mt-2 text-[10.5px] text-muted-foreground">
          Nada é construído antes de você aprovar o plano. Só use dados reais do cliente: o que faltar, a Nexus pergunta.
        </p>
      </Panel>

      <Panel title="Plano" icon={CheckCircle2}>
        {!res ? (
          <p className="text-xs text-muted-foreground">O plano aparece aqui para você conferir e aprovar.</p>
        ) : (
          <div className="space-y-2 text-xs">
            <p className="text-sm font-semibold">{res.plan.name}</p>
            <p className="text-muted-foreground">{res.plan.summary}</p>
            <p className="text-[10.5px] text-primary">
              {res.model
                ? `Aprendendo com o estudo "${res.model.title}" (e outros parecidos): os modelos da Nexus constroem; Claude e Codex só se travar.`
                : "Ainda sem estudos desse tipo: Claude (visual) e Codex (lógica) dividem a construção. Suba referências ou aprove o resultado para os próximos saírem sem eles."}
            </p>
            <PlanList title={type === "landing" ? "Seções" : type === "livre" ? "Telas e partes" : "Telas"} items={res.plan.pages} />
            <PlanList title="Funções" items={res.plan.features} />
            <PlanList title="Banco de dados" items={res.plan.data} />
            <PlanList title="Fora do escopo" items={res.plan.outOfScope} />
            <PlanList title="Etapas" items={res.plan.steps.map((s: { title: string; detail: string }) => `${s.title}: ${s.detail}`)} ordered />
            {res.plan.questions.length > 0 && (
              <div className="rounded-lg border border-[var(--color-warning)]/30 p-2">
                <p className="font-semibold text-[var(--color-warning)]">Falta saber</p>
                <ul className="mt-1 list-disc pl-4">
                  {res.plan.questions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ul>
                <p className="mt-1 text-[10.5px] text-muted-foreground">Responda no campo abaixo e refaça o plano.</p>
              </div>
            )}
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              rows={3}
              placeholder="O que mudar no plano? (respostas às perguntas, seções a tirar ou incluir…)"
              className="w-full rounded-lg border border-white/10 bg-black/30 p-2 text-xs outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => plan.mutate(true)}
                disabled={busy || !feedback.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 disabled:opacity-50"
              >
                <RefreshCw className="size-3.5" /> Refazer plano
              </button>
              <button
                onClick={() => go.mutate()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50"
              >
                {go.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Hammer className="size-3.5" />}
                Aprovar e construir
              </button>
            </div>
            <p className="text-[10.5px] text-muted-foreground">Plano feito por {res.ai}.</p>
          </div>
        )}
      </Panel>
    </div>
  );
}

function PlanList({ title, items, ordered }: { title: string; items: string[]; ordered?: boolean }) {
  if (!items.length) return null;
  const L = ordered ? "ol" : "ul";
  return (
    <div>
      <p className="font-semibold">{title}</p>
      <L className={`mt-0.5 space-y-0.5 pl-4 text-muted-foreground ${ordered ? "list-decimal" : "list-disc"}`}>
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </L>
    </div>
  );
}

export function Learned() {
  const fn = useServerFn(buildLessons);
  const [type, setType] = useState<BuildType>("landing");
  const q = useQuery({ queryKey: ["build-lessons", type], queryFn: () => fn({ data: { type } }) });
  return (
    <Panel
      title="O que a Nexus já aprendeu"
      icon={GraduationCap}
      action={
        <div className="flex gap-1 text-[10.5px]">
          {TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => setType(t.id)}
              className={`rounded px-2 py-0.5 ${type === t.id ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}
            >
              {TYPE_SHORT[t.id] ?? t.id}
            </button>
          ))}
        </div>
      }
    >
      <p className="text-xs">
        <b>{q.data?.models ?? 0}</b> estudo(s) de técnica · <b>{q.data?.lessons.length ?? 0}</b> lição(ões)
      </p>
      {q.data?.lessons.length ? (
        <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-auto pl-4 text-[11px] text-muted-foreground">
          {q.data.lessons.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Cada erro que a Nexus corrige vira uma lição; cada referência que você sobe e cada projeto que você marca como "Ficou bom" vira estudo de técnica.
        </p>
      )}
    </Panel>
  );
}

function BuildCard({ r, onChange }: { r: any; onChange: () => void }) {
  const approve = useServerFn(buildApprove);
  const start = useServerFn(buildStart);
  const [adjust, setAdjust] = useState("");
  const [showAdjust, setShowAdjust] = useState(false);
  const ap = useMutation({
    mutationFn: (v: boolean) => approve({ data: { id: r.id, approved: v } }),
    onSuccess: (_d, v) => {
      toast.success(v ? "Virou estudo de técnica: os próximos aprendem com ele (sem copiar o código)." : "Tirado dos estudos.");
      onChange();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const adj = useMutation({
    mutationFn: () =>
      start({ data: { type: r.type, brief: r.brief, plan: r.plan, assets: [], adjustOf: r.id, changes: adjust.trim() } }),
    onSuccess: () => {
      toast.success("Ajuste em construção.");
      setAdjust("");
      setShowAdjust(false);
      onChange();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const running = ["queued", "running"].includes(r.status);
  const done = r.status === "succeeded";
  return (
    <li className="rounded-xl border border-white/[0.07] bg-black/25 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{r.name}</p>
        {r.owner ? <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">de {r.owner}</span> : null}
        <span className="text-[10px] text-muted-foreground">
          {TYPE_SHORT[r.type] ?? r.type} · {new Date(r.createdAt).toLocaleString("pt-BR")}
        </span>
        {r.fromModel && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">com estudos</span>}
        {r.approved && <span className="rounded-full bg-[oklch(0.74_0.17_150/0.15)] px-2 py-0.5 text-[10px] text-[oklch(0.8_0.16_150)]">estudo</span>}
      </div>
      {running && (
        <p className="mt-2 flex items-center gap-2 text-primary">
          <Loader2 className="size-3.5 animate-spin" /> {r.stage ?? "na fila"}
        </p>
      )}
      {r.status === "failed" && (
        <p className="mt-2 flex items-center gap-1.5 text-destructive">
          <TriangleAlert className="size-3.5" /> {r.error ?? "falhou"}
        </p>
      )}
      {done && (
        <>
          <p className={`mt-2 ${r.buildOk ? "text-[oklch(0.8_0.16_150)]" : "text-[var(--color-warning)]"}`}>
            {r.buildOk ? "Compilou e passou nos testes." : "Entregue, mas ainda não compila: veja LEIA-ME-ERRO-DE-BUILD.md no ZIP ou peça ajuste."}
          </p>
          {r.audit && (
            <p className="mt-1 text-muted-foreground">
              Segurança: {r.audit.critica ?? 0} crítica · {r.audit.alta ?? 0} alta · {r.audit.media ?? 0} média
              {r.auditId ? " (relatório e PDF no Security Lab)" : ""}
            </p>
          )}
          {r.copy && (
            <p className="mt-1 text-muted-foreground">
              Trava contra cópia: {r.copy.ratio}% das linhas iguais às referências{r.copy.ratio <= 12 ? " (ok)" : ""}
            </p>
          )}
          {r.preview && <PreviewFrame url={r.preview} name={r.name} version={r.previewVersion} />}
          {!r.preview && (r.shots.desktop || r.shots.celular) && (
            <div className="mt-2 grid grid-cols-[3fr_1fr] gap-2">
              {r.shots.desktop && (
                <a href={r.shots.desktop} target="_blank" rel="noopener noreferrer">
                  <img src={r.shots.desktop} alt={`Print no computador de ${r.name}`} className="max-h-64 w-full rounded-lg object-cover object-top" />
                </a>
              )}
              {r.shots.celular && (
                <a href={r.shots.celular} target="_blank" rel="noopener noreferrer">
                  <img src={r.shots.celular} alt={`Print no celular de ${r.name}`} className="max-h-64 w-full rounded-lg object-cover object-top" />
                </a>
              )}
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {r.zipUrl && (
              <a href={r.zipUrl} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground">
                <Download className="size-3.5" /> Baixar ZIP
              </a>
            )}
            <button
              onClick={() => ap.mutate(!r.approved)}
              disabled={ap.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5"
            >
              <ThumbsUp className="size-3.5" /> {r.approved ? "Tirar dos estudos" : "Ficou bom"}
            </button>
            <button onClick={() => setShowAdjust(!showAdjust)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5">
              <RefreshCw className="size-3.5" /> Pedir ajuste
            </button>
          </div>
          {showAdjust && (
            <div className="mt-2 space-y-2">
              <textarea
                value={adjust}
                onChange={(e) => setAdjust(e.target.value)}
                rows={3}
                placeholder="O que mudar? Ex.: hero mais escuro, trocar a fonte, adicionar seção de preços com os valores X…"
                className="w-full rounded-lg border border-white/10 bg-black/30 p-2 outline-none"
              />
              <button
                onClick={() => adj.mutate()}
                disabled={adj.isPending || adjust.trim().length < 5}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50"
              >
                {adj.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Hammer className="size-3.5" />} Construir ajuste
              </button>
            </div>
          )}
          {r.lessons.length > 0 && (
            <p className="mt-2 text-[10.5px] text-muted-foreground">Aprendeu: {r.lessons.join(" · ")}</p>
          )}
        </>
      )}
    </li>
  );
}

export function References() {
  const qc = useQueryClient();
  const listFn = useServerFn(buildRefList);
  const create = useServerFn(buildRefCreate);
  const update = useServerFn(buildRefUpdate);
  const fetchGh = useServerFn(secFetchGithub);
  const fromUrl = useServerFn(buildRefFromUrl);
  const upUrl = useServerFn(buildRefUploadUrl);
  const attachFn = useServerFn(buildRefAttachZip);
  const uploadRefZip = async (bytes: Uint8Array) => {
    try {
      const u = await upUrl();
      const r = await fetch(u.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/zip" }, body: bytes as BlobPart });
      return r.ok ? u.path : null;
    } catch {
      return null;
    }
  };
  const attach = useMutation({
    mutationFn: async ({ id, file }: { id: string; file: File }) => {
      const path = await uploadRefZip(new Uint8Array(await file.arrayBuffer()));
      if (!path) throw new Error("Não consegui guardar o ZIP.");
      return attachFn({ data: { id, zip_path: path } });
    },
    onSuccess: () => {
      toast.success("Código inteiro guardado: agora dá para pedir \"no estilo\" dele.");
      qc.invalidateQueries({ queryKey: ["build-refs"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const [site, setSite] = useState("");
  const list = useQuery({ queryKey: ["build-refs"], queryFn: () => listFn() });
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [gh, setGh] = useState("");
  const [type, setType] = useState<BuildType>("landing");
  const [open, setOpen] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: async () => {
      let bytes: Uint8Array;
      let label = name.trim();
      const f = fileRef.current?.files?.[0];
      if (f) {
        bytes = new Uint8Array(await f.arrayBuffer());
        label ||= f.name.replace(/\.zip$/i, "");
      } else if (gh.trim()) {
        const r = await fetchGh({ data: { url: gh.trim() } });
        bytes = base64ToBytes(r.zipBase64);
        label ||= r.name;
      } else if (site.trim()) {
        // V38: site no ar — a Nexus baixa a página, o CSS e o JS e estuda a técnica no servidor
        return fromUrl({ data: { url: site.trim(), name: label || undefined, type } });
      } else throw new Error("Escolha o ZIP, cole o link do GitHub ou o link de um site no ar.");
      const { files } = await unzipToFiles(bytes);
      const pick = pickStudyFiles(files);
      if (!pick.length) throw new Error("Não achei arquivos de código para estudar.");
      // V58: guarda o ZIP inteiro (o remix "no estilo do X" parte do código completo, não de pedaços)
      const zip_path = await uploadRefZip(bytes);
      return create({ data: { name: label.slice(0, 120), type, files: pick, fingerprint: fingerprint(files), ...(zip_path ? { zip_path } : {}) } });
    },
    onSuccess: () => {
      toast.success("Estudado. Os próximos projetos desse tipo aprendem com ele.");
      setName("");
      setGh("");
      setSite("");
      if (fileRef.current) fileRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["build-refs"] });
      qc.invalidateQueries({ queryKey: ["build-lessons"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const upd = useMutation({
    mutationFn: (v: { id: string; active?: boolean; remove?: boolean }) => update({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["build-refs"] }),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  // V39: a referência vira peça do kit (a IA forte escreve uma vez; o site de teste passa em tudo; aí entra)
  const learnFn = useServerFn(buildLearnStart);
  const learn = useMutation({
    mutationFn: (refId: string) => learnFn({ data: { refId } }),
    onSuccess: () => {
      toast.success("A Nexus começou a aprender. Acompanhe em Criar projeto; se passar em todos os testes, a peça entra no kit.");
      qc.invalidateQueries({ queryKey: ["builds"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const refs = list.data?.refs ?? [];
  return (
    <Panel title="Referências (a Nexus estuda a técnica, não copia)" icon={BookOpen}>
      <p className="text-[11px] text-muted-foreground">
        Suba projetos prontos e bem feitos. A Nexus guarda só o estudo de como foram feitos (organização, visual, movimento,
        desempenho) e uma impressão digital do código para a trava contra cópia. Use projetos seus ou que você tem direito de estudar.
      </p>
      <div className="mt-2 grid gap-2 lg:grid-cols-[1fr_1fr_auto]">
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
          <FileArchive className="size-3.5 shrink-0 text-muted-foreground" />
          <input ref={fileRef} type="file" accept=".zip,application/zip" className="min-w-0 flex-1 text-xs" />
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
          <Github className="size-3.5 shrink-0 text-muted-foreground" />
          <input value={gh} onChange={(e) => setGh(e.target.value)} placeholder="ou https://github.com/dono/repo" className="w-full bg-transparent text-xs outline-none" />
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 lg:col-span-2">
          <Globe className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={site}
            onChange={(e) => setSite(e.target.value)}
            inputMode="url"
            placeholder="ou o link de um site no ar (https://…) — a Nexus abre e estuda o código"
            className="w-full bg-transparent text-xs outline-none"
          />
        </label>
        <div className="flex gap-2">
          <select value={type} onChange={(e) => setType(e.target.value as BuildType)} className="rounded-lg border border-white/10 bg-black/30 px-2 text-xs">
            <option value="landing">Landing</option>
            <option value="sistema">Sistema</option>
          </select>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (opcional)" className="w-32 rounded-lg border border-white/10 bg-black/30 px-2 text-xs outline-none" />
          <button
            onClick={() => add.mutate()}
            disabled={add.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {add.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <BookOpen className="size-3.5" />} Estudar
          </button>
        </div>
      </div>
      {refs.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {refs.map((r) => (
            <li key={r.id} className="rounded-lg border border-white/[0.07] p-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <b>{r.name}</b>
                <span className="text-[10px] text-muted-foreground">
                  {TYPE_SHORT[r.type] ?? r.type} · {r.source === "referencia" ? "referência" : "projeto aprovado"}
                  {!r.active ? " · desativada" : ""}
                  {r.sourceUrl ? ` · site: ${r.sourceUrl.replace(/^https?:\/\//, "")}` : ""}
                  {r.libs?.length ? ` · usa ${r.libs.join(", ")}` : ""}
                  {r.source === "referencia" ? ((r as any).hasCode ? " · código inteiro guardado (dá para pedir no estilo dele)" : r.sourceUrl ? " · remix pelo link" : " · só o estudo (suba o ZIP para poder copiar o estilo)") : ""}
                </span>
                <div className="ml-auto flex gap-2">
                  <button onClick={() => setOpen(open === r.id ? null : r.id)} className="text-primary">
                    {open === r.id ? "Esconder estudo" : "Ver estudo"}
                  </button>
                  {r.source === "referencia" && r.type === "landing" && (
                    <button
                      onClick={() => learn.mutate(r.id)}
                      disabled={learn.isPending}
                      className="inline-flex items-center gap-1 font-semibold text-primary disabled:opacity-50"
                      title="A Nexus transforma a técnica desta referência numa peça testada do kit"
                    >
                      {learn.isPending && learn.variables === r.id ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />} Virar componente
                    </button>
                  )}
                  {r.source === "referencia" && !(r as any).hasCode && !r.sourceUrl && (
                    <label className="cursor-pointer font-semibold text-primary" title="Guarda o código inteiro para a Nexus poder copiar o estilo (trocando só as informações)">
                      {attach.isPending && attach.variables?.id === r.id ? "Guardando…" : "Subir ZIP"}
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) attach.mutate({ id: r.id, file });
                        }}
                      />
                    </label>
                  )}
                  {r.source === "referencia" && (
                    <>
                      <button onClick={() => upd.mutate({ id: r.id, active: !r.active })} className="text-muted-foreground">
                        {r.active ? "Desativar" : "Ativar"}
                      </button>
                      <button onClick={() => upd.mutate({ id: r.id, remove: true })} aria-label={`Apagar ${r.name}`} className="text-destructive">
                        <Trash2 className="size-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              {open === r.id && (
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-black/40 p-2 text-[10.5px]">{r.study}</pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** V39: o kit que cresce — peças que a Nexus aprendeu e que passaram em todos os testes. */
export function LearnedComponents() {
  const qc = useQueryClient();
  const listFn = useServerFn(buildComponentList);
  const updateFn = useServerFn(buildComponentUpdate);
  const list = useQuery({ queryKey: ["kit-components"], queryFn: () => listFn(), staleTime: 60_000 });
  const upd = useMutation({
    mutationFn: (v: { id: string; active?: boolean; remove?: boolean }) => updateFn({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["kit-components"] }),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const items = list.data?.components ?? [];
  return (
    <Panel title="Kit aprendido (peças testadas que a Nexus reutiliza)" icon={GraduationCap}>
      <p className="text-[11px] text-muted-foreground">
        Cada peça foi escrita uma vez pela IA mais forte e passou em todos os testes (compilação, navegador, celular e segurança). Seções
        de site entram no catálogo e qualquer modelo usa só preenchendo o conteúdo; telas de sistema viram exemplo para as próximas parecidas.
      </p>
      {list.isLoading ? (
        <p className="mt-2 text-xs text-muted-foreground">Carregando…</p>
      ) : !items.length ? (
        <p className="mt-2 text-xs text-muted-foreground">Ainda nada. Use "Virar componente" numa referência de site, ou crie um sistema com tela sob medida.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {items.map((c) => (
            <li key={c.id} className="rounded-lg border border-white/[0.07] p-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <b>{c.name}</b>
                <span className="text-[10px] text-muted-foreground">
                  {c.target === "landing" ? (c.scene ? "cena de site" : "seção de site") : c.target === "livre" ? "peça do modo livre" : "tela de sistema"}
                  {c.source ? ` · de ${c.source}` : ""} · versão {c.uses}
                  {!c.active ? " · desligada" : ""}
                </span>
                <div className="ml-auto flex gap-2">
                  <button onClick={() => upd.mutate({ id: c.id, active: !c.active })} className="text-muted-foreground">
                    {c.active ? "Desligar" : "Ligar"}
                  </button>
                  <button onClick={() => upd.mutate({ id: c.id, remove: true })} aria-label={`Apagar ${c.name}`} className="text-destructive">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              {c.doc && <p className="mt-1 text-[11px] text-muted-foreground">{c.doc}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Prévia ao vivo do site criado, como no chat: computador ou celular, e abrir em nova aba. */
function PreviewFrame({ url, name, version }: { url: string; name: string; version: number }) {
  const [device, setDevice] = useState<"desktop" | "celular">("desktop");
  const [open, setOpen] = useState(true);
  // V62.9: tela cheia com botão Voltar (no app instalado não há barra do navegador para sair)
  const [full, setFull] = useState(false);
  return (
    <div className="mt-2 rounded-lg border border-white/10 bg-black/30 p-2">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <button onClick={() => setOpen(!open)} className="font-semibold text-primary">
          {open ? "Esconder prévia" : "Ver prévia"}
        </button>
        {open && (
          <>
            {(["desktop", "celular"] as const).map((d) => (
              <button key={d} onClick={() => setDevice(d)} className={`rounded px-2 py-0.5 ${device === d ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
                {d === "desktop" ? "Computador" : "Celular"}
              </button>
            ))}
          </>
        )}
        <button onClick={() => setFull(true)} className="ml-auto font-semibold text-primary">
          Tela cheia
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground">
          nova aba
        </a>
      </div>
      {open && (
        <div className="mt-2 flex justify-center overflow-hidden rounded-md bg-white">
          <iframe
            key={url + ':' + version}
            src={url + '?v=' + version}
            title={`Prévia de ${name}`}
            sandbox="allow-scripts allow-forms allow-popups allow-modals"
            loading="eager"
            className="block border-0"
            style={device === "desktop" ? { width: "100%", height: 560 } : { width: 390, maxWidth: "100%", height: 720 }}
          />
        </div>
      )}
      {full && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-black" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          <div
            className="flex items-center gap-2 border-b border-white/10 bg-black px-3 text-xs text-white"
            style={{ paddingTop: "calc(0.5rem + env(safe-area-inset-top))", paddingBottom: "0.5rem" }}
          >
            <button onClick={() => setFull(false)} className="rounded-full bg-white/10 px-3 py-1.5 font-semibold">
              ✕ Voltar
            </button>
            <span className="truncate text-white/60">{name}</span>
            <a href={url} target="_blank" rel="noopener noreferrer" className="ml-auto text-primary">
              nova aba
            </a>
          </div>
          <iframe
            key={`full-${url}:${version}`}
            src={url + '?v=' + version}
            title={`Prévia de ${name}`}
            sandbox="allow-scripts allow-forms allow-popups allow-modals"
            className="min-h-0 flex-1 border-0 bg-white"
          />
        </div>
      )}
    </div>
  );
}
