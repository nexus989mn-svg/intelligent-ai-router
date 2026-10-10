// Nexus Designer — painel da fila de criação (catálogos, cardápios, logos,
// identidade visual, vídeos). Aditivo: não altera as outras filas.
// Extras: tela ao vivo (timeline), modo de interceptação e regeneração de peça.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Palette, ListChecks, Play, Loader2, RefreshCw, Trash2, Images, Sparkles, Search,
  Hand, Save, Wand2, Activity,
} from "lucide-react";
import {
  designApproveFinal, designCompanies, designCreateJob, designDeleteJob, designGenerateTest, designGetJob,
  designListJobs, designProcessQueue, designRegeneratePage, designRunJob, designRunnerHealth, designSaveDirection,
} from "@/lib/nexus/design/design.functions";
import { DESIGN_KINDS } from "@/lib/nexus/design/brief";
import { Button } from "@/components/ui/button";
import { DesignerLiveWorkspace } from "./DesignerLiveWorkspace";

type Tab = "new" | "queue" | "delivery";

type NichePreset = {
  label: string;
  niche: string;
  kind: string;
  format: string;
  pages: number;
  palette: string;
  items: string;
  copy: string;
  brief: string;
};

const NICHE_PRESETS: Record<string, NichePreset> = {
  barbershop: {
    label: "Barbearia",
    niche: "barbearia",
    kind: "brand_identity",
    format: "square",
    pages: 3,
    palette: "#111111, #F4EBDD, #FFD700",
    items: "Corte masculino\nBarba completa\nCorte + barba",
    copy: "Precisão em cada corte",
    brief: "Criar uma identidade visual profissional para barbearia, com presença premium e masculina. Pesquisar referências atuais do segmento antes de definir a direção de arte. Criar peças autorais, com hierarquia clara, fotografia realista e acabamento editorial, sem aparência de template pronto.",
  },
  pizzeria: {
    label: "Pizzaria",
    niche: "pizzaria",
    kind: "menu",
    format: "a4",
    pages: 2,
    palette: "#16120F, #F5E7CF, #B3261E",
    items: "Pizzas tradicionais\nPizzas especiais\nBebidas",
    copy: "Sabor artesanal em cada fatia",
    brief: "Criar um cardápio profissional para pizzaria artesanal. Pesquisar referências atuais antes da criação, valorizar os produtos com fotografia apetitosa e organizar sabores, descrições e preços com leitura fácil. Evitar aparência genérica ou de banco de imagens.",
  },
  burger: {
    label: "Hamburgueria",
    niche: "hamburgueria",
    kind: "menu",
    format: "a4",
    pages: 2,
    palette: "#141414, #F2C94C, #D94A2B",
    items: "Hambúrgueres\nCombos\nPorções e bebidas",
    copy: "Feito na chapa. Feito de verdade.",
    brief: "Criar um cardápio marcante para hamburgueria. Pesquisar referências contemporâneas, destacar textura e ingredientes reais dos produtos e construir uma composição urbana, legível e autoral.",
  },
  cafe: {
    label: "Cafeteria",
    niche: "cafeteria",
    kind: "menu",
    format: "a4",
    pages: 2,
    palette: "#24211E, #F5F1E8, #3F7D6B",
    items: "Cafés quentes\nBebidas geladas\nDoces e salgados",
    copy: "Uma pausa feita com cuidado",
    brief: "Criar um cardápio editorial para cafeteria, pesquisando referências atuais de marcas artesanais. Usar fotografia realista, organização elegante e personalidade própria, sem copiar templates.",
  },
  beauty: {
    label: "Salão de beleza",
    niche: "salão de beleza",
    kind: "brand_identity",
    format: "square",
    pages: 4,
    palette: "#202020, #F7F3EF, #C76D7E",
    items: "Cabelo\nManicure\nTratamentos",
    copy: "Beleza que revela você",
    brief: "Criar uma identidade visual sofisticada para salão de beleza. Pesquisar referências atuais, equilibrar elegância e proximidade e produzir peças autorais adequadas ao público da marca.",
  },
  clinic: {
    label: "Clínica / estética",
    niche: "clínica de estética",
    kind: "brand_identity",
    format: "square",
    pages: 4,
    palette: "#173B3F, #F7F8F4, #C9A86A",
    items: "Consulta\nTratamentos\nAcompanhamento",
    copy: "Cuidado com ciência e confiança",
    brief: "Criar uma identidade visual profissional para clínica de estética. Pesquisar referências do setor, comunicar confiança e precisão, usar imagens realistas e evitar clichês visuais genéricos.",
  },
  fashion: {
    label: "Moda / loja",
    niche: "moda",
    kind: "catalog",
    format: "square",
    pages: 4,
    palette: "#151515, #FAFAF7, #CF334F",
    items: "Lançamentos\nDestaques da coleção\nCondições de compra",
    copy: "Nova coleção",
    brief: "Criar um catálogo de moda com linguagem editorial. Pesquisar campanhas e catálogos atuais, construir direção fotográfica coerente e destacar cada produto com composição autoral e informações legíveis.",
  },
  bakery: {
    label: "Confeitaria / padaria",
    niche: "confeitaria",
    kind: "catalog",
    format: "square",
    pages: 3,
    palette: "#2B2523, #FFF7F0, #D85B72",
    items: "Bolos\nDoces\nEncomendas",
    copy: "Feito à mão para celebrar",
    brief: "Criar um catálogo profissional para confeitaria. Pesquisar referências contemporâneas, apresentar produtos reais com luz de estúdio e organizar sabores, tamanhos e pedidos com leitura clara.",
  },
  gym: {
    label: "Academia",
    niche: "academia",
    kind: "social_post",
    format: "square",
    pages: 3,
    palette: "#111111, #F4F4F4, #D7FF2F",
    items: "Musculação\nAulas coletivas\nPlanos",
    copy: "Supere o seu próximo limite",
    brief: "Criar campanha visual de alto impacto para academia. Pesquisar referências esportivas atuais, usar movimento, contraste e fotografia realista, mantendo ofertas e chamadas claramente legíveis.",
  },
  pet: {
    label: "Pet shop",
    niche: "pet shop",
    kind: "catalog",
    format: "square",
    pages: 3,
    palette: "#183D3D, #FFF9EE, #F2B84B",
    items: "Banho e tosa\nProdutos\nCuidados",
    copy: "Cuidado que eles sentem",
    brief: "Criar um catálogo acolhedor e profissional para pet shop. Pesquisar referências atuais, usar animais e ambientes realistas e apresentar serviços com clareza e personalidade própria.",
  },
};

const STATUS_STYLE: Record<string, string> = {
  queued: "bg-muted text-muted-foreground",
  running: "bg-primary/15 text-primary",
  review: "bg-sky-500/15 text-sky-300",
  completed: "bg-emerald-500/15 text-emerald-300",
  partial: "bg-amber-500/15 text-amber-300",
  failed: "bg-destructive/15 text-destructive",
};

const STAGE_LABEL: Record<string, string> = {
  queued: "Na fila",
  briefing: "Lendo o pedido",
  references: "Buscando referências",
  direction: "Montando direção de arte",
  awaiting_review: "Aguardando sua revisão",
  generating: "Criando as peças",
  completed: "Entregue",
  partial: "Entregue parcialmente",
  failed: "Falhou",
};

export function DesignStudioPanel() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("new");
  const [selected, setSelected] = useState<string | null>(null);

  const listJobs = useServerFn(designListJobs);
  const getJob = useServerFn(designGetJob);
  const createJob = useServerFn(designCreateJob);
  const runJob = useServerFn(designRunJob);
  const processQueue = useServerFn(designProcessQueue);
  const delJob = useServerFn(designDeleteJob);
  const companiesFn = useServerFn(designCompanies);
  const saveDirection = useServerFn(designSaveDirection);
  const regenerate = useServerFn(designRegeneratePage);
  const generateTest = useServerFn(designGenerateTest);
  const fetchRunnerHealth = useServerFn(designRunnerHealth);

  const jobs = useQuery({ queryKey: ["design-jobs"], queryFn: () => listJobs(), refetchInterval: 8000 });
  const companies = useQuery({ queryKey: ["design-companies"], queryFn: () => companiesFn() });
  const runnerHealth = useQuery({
    queryKey: ["design-runner-health"],
    queryFn: () => fetchRunnerHealth(),
    refetchInterval: 20_000,
  });
  const detail = useQuery({
    queryKey: ["design-job", selected],
    queryFn: () => getJob({ data: { id: String(selected) } }),
    enabled: !!selected,
    refetchInterval: selected ? 3000 : false,
  });

  const [form, setForm] = useState({
    nichePreset: "",
    kind: "catalog",
    brand: "",
    niche: "",
    companyId: "",
    clientRef: "",
    items: "",
    copy: "",
    contacts: "",
    palette: "",
    format: "square",
    pages: 3,
    brief: "",
    intercept: false,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["design-jobs"] });
    qc.invalidateQueries({ queryKey: ["design-job"] });
  };

  const create = useMutation({
    mutationFn: async () => {
      const res = await createJob({
        data: {
          brief: form.brief,
          kind: form.kind,
          niche: form.niche || undefined,
          companyId: form.companyId || null,
          clientRef: form.clientRef || undefined,
          intercept: form.intercept,
          spec: {
            brand: form.brand || undefined,
            items: form.items,
            copy: form.copy,
            contacts: form.contacts,
            palette: form.palette,
            format: form.format,
            pages: form.pages,
          },
        },
      });
      return res.id;
    },
    onSuccess: (id) => {
      toast.success("Pedido recebido. Iniciando criação...");
      setSelected(id);
      setTab("delivery");
      invalidate();
      run.mutate({ id });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao criar pedido"),
  });

  const aiTest = useMutation({
    mutationFn: () => generateTest({ data: { niche: form.niche || "barbearia", kind: form.kind } }),
    onSuccess: (test: any) => {
      setForm((current) => ({
        ...current,
        brand: test.brand ?? current.brand,
        niche: test.niche ?? current.niche,
        brief: test.brief ?? current.brief,
        items: Array.isArray(test.items) ? test.items.join("\n") : current.items,
        copy: Array.isArray(test.copy) ? test.copy.join("\n") : current.copy,
        contacts: Array.isArray(test.contacts) ? test.contacts.join("\n") : current.contacts,
        palette: Array.isArray(test.palette) ? test.palette.join(", ") : current.palette,
      }));
      toast.success("Teste preenchido pela Nexus");
    },
    onError: (error: any) => toast.error(error?.message ?? "Falha ao gerar teste"),
  });

  const run = useMutation({
    mutationFn: (v: { id: string; resume?: boolean }) => runJob({ data: v }),
    onSuccess: (r: any) => {
      if (r.status === "review") toast.success(r.assets?.some((asset: any) => asset.url) ? "Arte final aguardando revisão" : "Direção pronta para revisão");
      else if (r.status === "completed") toast.success("Criação concluída");
      else if (r.status === "partial") toast.warning("Criação parcial: revise as peças entregues");
      else toast.error(r.error ?? "Não foi possível gerar nenhuma peça");
      setSelected(r.jobId);
      setTab("delivery");
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao executar"),
  });

  const approveFinalFn = useServerFn(designApproveFinal);
  const approveFinal = useMutation({
    mutationFn: (id: string) => approveFinalFn({ data: { id } }),
    onSuccess: () => { toast.success("Peças aprovadas por você"); invalidate(); },
    onError: (error: any) => toast.error(error?.message ?? "Falha ao aprovar peças"),
  });

  const processAll = useMutation({
    mutationFn: () => processQueue(),
    onSuccess: (r: any) => { toast.success(`${r.started} pedido(s) processado(s)`); invalidate(); },
    onError: (e: any) => toast.error(e?.message ?? "Falha na fila"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => delJob({ data: { id } }),
    onSuccess: () => { toast.success("Pedido removido"); setSelected(null); invalidate(); },
  });

  const job = detail.data?.job as any;
  const assets = detail.data?.assets ?? [];
  const progress: any[] = Array.isArray(job?.progress) ? job.progress : [];

  // Editor da direção de arte (interceptação manual)
  const [dir, setDir] = useState({ concept: "", palette: "", typography: "", layout: "", notes: "", pages: "" });
  useEffect(() => {
    const ad = job?.art_direction;
    if (!ad) return;
    setDir({
      concept: String(ad.concept ?? ""),
      palette: (ad.palette ?? []).join(", "),
      typography: String(ad.typography ?? ""),
      layout: String(ad.layout ?? ""),
      notes: String(job?.review_notes ?? ""),
      pages: JSON.stringify(ad.pages ?? [], null, 1),
    });
  }, [job?.id, job?.status]);

  const save = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Selecione um pedido");
      let pages: any = [];
      try { pages = JSON.parse(dir.pages || "[]"); } catch { throw new Error("JSON das peças inválido"); }
      return saveDirection({
        data: {
          id: selected,
          direction: {
            ...(job?.art_direction ?? {}),
            concept: dir.concept,
            palette: dir.palette.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
            typography: dir.typography,
            layout: dir.layout,
            pages,
          },
          notes: dir.notes || undefined,
        },
      });
    },
    onSuccess: () => { toast.success("Direção salva"); invalidate(); },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao salvar"),
  });

  const [redoPage, setRedoPage] = useState<{ page: number; prompt: string } | null>(null);
  const redo = useMutation({
    mutationFn: () => {
      if (!selected || !redoPage) throw new Error("Selecione uma peça");
      return regenerate({ data: { id: selected, page: redoPage.page, prompt: redoPage.prompt || undefined } });
    },
    onSuccess: () => { toast.success("Peça recriada"); setRedoPage(null); invalidate(); },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao recriar"),
  });

  const inputCls = "w-full rounded border border-border bg-background p-2 text-xs";

  const applyNichePreset = (presetId: string) => {
    const preset = NICHE_PRESETS[presetId];
    if (!preset) {
      setForm((current) => ({ ...current, nichePreset: presetId, niche: presetId === "custom" ? "" : current.niche }));
      return;
    }
    setForm((current) => ({
      ...current,
      nichePreset: presetId,
      niche: preset.niche,
      kind: preset.kind,
      format: preset.format,
      pages: preset.pages,
      palette: preset.palette,
      items: preset.items,
      copy: preset.copy,
      brief: preset.brief,
    }));
  };

  return (
    <div className="space-y-3">
      <div className="nx-card p-3">
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <Palette className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">Nexus Designer</p>
            <p className="text-xs text-muted-foreground">
              Busca referências reais em cada pedido, monta a direção de arte e só então cria — peça por peça, na ordem da fila.
            </p>
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {([
          { id: "new", label: "Novo pedido", icon: Sparkles },
          { id: "queue", label: "Fila", icon: ListChecks },
          { id: "delivery", label: "Ao vivo / Entregas", icon: Images },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs ${
              tab === t.id ? "border-primary text-primary" : "border-border text-muted-foreground"
            }`}
          >
            <t.icon className="size-3" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "new" && (
        <div className="nx-card space-y-2 p-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-muted-foreground">Escolha o nicho para preencher automaticamente</span>
              <select value={form.nichePreset} onChange={(e) => applyNichePreset(e.target.value)} className={inputCls}>
                <option value="">— selecione —</option>
                {Object.entries(NICHE_PRESETS).map(([id, preset]) => <option key={id} value={id}>{preset.label}</option>)}
                <option value="custom">Outro / personalizado</option>
              </select>
              {form.nichePreset ? <span className="block text-[10px] text-primary">Campos preenchidos. Você pode alterar qualquer informação abaixo.</span> : null}
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Tipo</span>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value, pages: DESIGN_KINDS.find((k) => k.id === e.target.value)?.pages ?? 1 })}
                className={inputCls}
              >
                {DESIGN_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Formato</span>
              <select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })} className={inputCls}>
                <option value="square">Quadrado</option>
                <option value="story">Story 9:16</option>
                <option value="a4">A4 / impresso</option>
                <option value="wide">Wide 16:9</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Empresa (cliente)</span>
              <select value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })} className={inputCls}>
                <option value="">— nenhuma —</option>
                {(companies.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Ref. do cliente</span>
              <input value={form.clientRef} onChange={(e) => setForm({ ...form, clientRef: e.target.value })}
                placeholder="wa-5511999998888" className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Marca</span>
              <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Nicho (editável)</span>
              <input value={form.niche} onChange={(e) => setForm({ ...form, niche: e.target.value })}
                placeholder="pizzaria" className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Paleta</span>
              <input value={form.palette} onChange={(e) => setForm({ ...form, palette: e.target.value })}
                placeholder="#111111, #FFD700" className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Peças</span>
              <input type="number" min={1} max={8} value={form.pages}
                onChange={(e) => setForm({ ...form, pages: Number(e.target.value) })} className={inputCls} />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-muted-foreground">Itens / produtos / pratos (um por linha)</span>
            <textarea rows={3} value={form.items} onChange={(e) => setForm({ ...form, items: e.target.value })} className={inputCls} />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Textos obrigatórios (slogan, chamadas)</span>
            <textarea rows={2} value={form.copy} onChange={(e) => setForm({ ...form, copy: e.target.value })} className={inputCls} />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Contatos</span>
            <input value={form.contacts} onChange={(e) => setForm({ ...form, contacts: e.target.value })}
              placeholder="@marca · (11) 99999-8888" className={inputCls} />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Pedido do cliente (detalhado)</span>
            <textarea rows={4} value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })}
              placeholder="Ex.: catálogo de 3 páginas para pizzaria artesanal, estilo rústico premium, destacar 6 sabores com preço…"
              className={inputCls} />
          </label>

          <button
            type="button"
            disabled={aiTest.isPending || !form.niche.trim()}
            onClick={() => aiTest.mutate()}
            className="flex w-full items-center justify-center gap-1 rounded border border-primary px-3 py-2 font-medium text-primary disabled:opacity-60"
          >
            {aiTest.isPending ? <Loader2 className="size-3 animate-spin" /> : <Wand2 className="size-3" />}
            Gerar teste completo deste nicho com a Nexus
          </button>

          <label className="flex items-center gap-2 rounded border border-border p-2">
            <input type="checkbox" checked={form.intercept} onChange={(e) => setForm({ ...form, intercept: e.target.checked })} />
            <span className="flex items-center gap-1"><Hand className="size-3 text-primary" /> Interceptar: pausar para eu revisar a direção antes de criar</span>
          </label>

          <button
            type="button"
            disabled={create.isPending || !form.brief.trim()}
            onClick={() => create.mutate()}
            className="flex w-full items-center justify-center gap-1 rounded bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-60"
          >
            {create.isPending ? <Loader2 className="size-3 animate-spin" /> : <Search className="size-3" />}
            Pesquisar referências e criar
          </button>
        </div>
      )}

      {tab === "queue" && (
        <div className="nx-card p-3 text-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">Ordem: prioridade → chegada · máx. 2 em execução</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => jobs.refetch()} className="rounded border border-border px-2 py-1">
                <RefreshCw className="inline size-3" />
              </button>
              <button
                type="button"
                onClick={() => processAll.mutate()}
                disabled={processAll.isPending}
                className="flex items-center gap-1 rounded bg-primary px-2 py-1 font-medium text-primary-foreground disabled:opacity-60"
              >
                {processAll.isPending ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                Processar fila
              </button>
            </div>
          </div>
          <div className="space-y-1">
            {(jobs.data ?? []).length === 0 ? (
              <p className="text-muted-foreground">Nenhum pedido ainda.</p>
            ) : (
              (jobs.data ?? []).map((j: any) => (
                <div key={j.id} className="rounded border border-border p-2">
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" onClick={() => { setSelected(j.id); setTab("delivery"); }} className="min-w-0 text-left">
                      <p className="truncate font-medium">{j.kind} · {j.niche ?? "—"}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {j.client_ref ?? "sem ref"} · {new Date(j.created_at).toLocaleString("pt-BR")}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className={`rounded px-1.5 py-0.5 ${STATUS_STYLE[j.status] ?? "bg-muted"}`}>{j.status}</span>
                      {j.status !== "running" && (
                        <button type="button" onClick={() => j.stage === "awaiting_final_review" ? (setSelected(j.id), setTab("delivery")) : run.mutate({ id: j.id, resume: j.status === "review" })} disabled={run.isPending}
                          className="rounded border border-border px-1.5 py-0.5">
                          {run.isPending ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                        </button>
                      )}
                      <button type="button" onClick={() => remove.mutate(j.id)} className="rounded border border-border px-1.5 py-0.5">
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                  {j.error ? <p className="mt-1 text-destructive">{j.error}</p> : null}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "delivery" && (
        <div className="space-y-3 text-xs">
          {!selected ? (
            <div className="space-y-3">
              <DesignerLiveWorkspace job={null} assets={[]} progress={[]} runnerOnline={runnerHealth.data?.online === true} />
              <p className="text-center text-muted-foreground">Escolha um pedido na fila para abrir o trabalho neste ambiente.</p>
            </div>
          ) : (
            <>
              {/* Executor Designer aberto durante toda a criação */}
              <div className="space-y-3">
                <DesignerLiveWorkspace job={job} assets={assets} progress={progress} runnerOnline={runnerHealth.data?.online === true} />
                <div className="nx-card space-y-2 p-3">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 ${STATUS_STYLE[job?.status] ?? "bg-muted"}`}>{job?.status}</span>
                    <span className="truncate text-right text-muted-foreground">{job?.kind} · {job?.client_ref ?? "sem ref"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Activity className={`size-3 ${job?.status === "running" ? "animate-pulse text-primary" : "text-muted-foreground"}`} />
                    <span className="font-medium">{STAGE_LABEL[job?.stage] ?? job?.stage ?? "—"}</span>
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto border-t border-border pt-2">
                    {progress.length === 0 ? (
                      <p className="text-muted-foreground">Sem eventos ainda.</p>
                    ) : (
                      progress.slice().reverse().map((p, i) => (
                        <p key={i} className="text-[11px] text-muted-foreground">
                          <span className="text-primary">{new Date(p.at).toLocaleTimeString("pt-BR")}</span> · {p.message}
                        </p>
                      ))
                    )}
                  </div>
                </div>
                {job?.status === "review" && job?.stage === "awaiting_final_review" && (
                  <Button onClick={() => { if (selected) approveFinal.mutate(selected); }} disabled={approveFinal.isPending} className="w-full">
                    {approveFinal.isPending ? <Loader2 className="size-3 animate-spin" /> : <ListChecks className="size-3" />}
                    Aprovar peças após conferir
                  </Button>
                )}
                {job?.status === "review" && job?.stage !== "awaiting_final_review" && (
                  <button type="button" onClick={() => run.mutate({ id: selected, resume: true })} disabled={run.isPending}
                    className="flex w-full items-center justify-center gap-1 rounded bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-60">
                    {run.isPending ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                    Aprovar direção e criar as peças
                  </button>
                )}
              </div>

              {/* Interceptação: editar a direção de arte */}
              {job?.art_direction ? (
                <div className="nx-card space-y-2 p-3">
                  <p className="flex items-center gap-1 font-medium"><Hand className="size-3 text-primary" /> Direção de arte (editável)</p>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Conceito</span>
                    <textarea rows={3} value={dir.concept} onChange={(e) => setDir({ ...dir, concept: e.target.value })} className={inputCls} />
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="text-muted-foreground">Paleta</span>
                      <input value={dir.palette} onChange={(e) => setDir({ ...dir, palette: e.target.value })} className={inputCls} />
                    </label>
                    <label className="space-y-1">
                      <span className="text-muted-foreground">Tipografia</span>
                      <input value={dir.typography} onChange={(e) => setDir({ ...dir, typography: e.target.value })} className={inputCls} />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {dir.palette.split(/[,\n]/).map((c) => c.trim()).filter(Boolean).map((c) => (
                      <span key={c} className="flex items-center gap-1 rounded border border-border px-1">
                        <span className="inline-block size-2.5 rounded" style={{ background: c }} /> {c}
                      </span>
                    ))}
                  </div>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Layout</span>
                    <input value={dir.layout} onChange={(e) => setDir({ ...dir, layout: e.target.value })} className={inputCls} />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Peças e prompts (JSON)</span>
                    <textarea rows={6} value={dir.pages} onChange={(e) => setDir({ ...dir, pages: e.target.value })}
                      className={`${inputCls} font-mono text-[10px]`} />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-muted-foreground">Notas da revisão</span>
                    <input value={dir.notes} onChange={(e) => setDir({ ...dir, notes: e.target.value })} className={inputCls} />
                  </label>
                  <button type="button" onClick={() => save.mutate()} disabled={save.isPending}
                    className="flex w-full items-center justify-center gap-1 rounded border border-primary px-3 py-2 font-medium text-primary disabled:opacity-60">
                    {save.isPending ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />} Salvar direção
                  </button>
                </div>
              ) : null}

              {/* Referências consultadas */}
              {Array.isArray(job?.refs) && job.refs.length ? (
                <div className="nx-card p-3">
                  <p className="font-medium">Referências consultadas</p>
                  <div className="mt-1 space-y-0.5">
                    {job.refs.slice(0, 8).map((r: any) => (
                      <a key={r.url} href={r.url} target="_blank" rel="noreferrer noopener"
                        className="block truncate text-primary hover:underline">{r.source} — {r.title}</a>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Peças entregues */}
              <div className="nx-card space-y-2 p-3">
                <p className="font-medium">Peças</p>
                {assets.length === 0 ? (
                  <p className="text-muted-foreground">Nenhuma peça gerada ainda.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {assets.map((a: any) => (
                      <div key={a.id} className="overflow-hidden rounded border border-border">
                        {a.url ? (
                          <a href={a.url} target="_blank" rel="noreferrer noopener">
                            <img src={a.url} alt={a.label ?? `peça ${a.page}`} className="w-full object-cover" loading="lazy" />
                          </a>
                        ) : (
                          <div className="grid h-40 place-items-center text-muted-foreground">sem arquivo</div>
                        )}
                        <div className="flex items-center justify-between gap-1 px-1 py-1">
                          <p className="truncate text-[10px] text-muted-foreground">{a.page}. {a.label} · {a.model ?? ""}</p>
                          <button type="button" onClick={() => setRedoPage({ page: a.page, prompt: a.prompt ?? "" })}
                            className="flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px]">
                            <Wand2 className="size-3" /> Refazer
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {redoPage ? (
                  <div className="space-y-2 rounded border border-primary/40 p-2">
                    <p className="font-medium">Refazer peça {redoPage.page}</p>
                    <textarea rows={5} value={redoPage.prompt}
                      onChange={(e) => setRedoPage({ ...redoPage, prompt: e.target.value })}
                      className={`${inputCls} font-mono text-[10px]`} />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => redo.mutate()} disabled={redo.isPending}
                        className="flex flex-1 items-center justify-center gap-1 rounded bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-60">
                        {redo.isPending ? <Loader2 className="size-3 animate-spin" /> : <Wand2 className="size-3" />} Criar novamente
                      </button>
                      <button type="button" onClick={() => setRedoPage(null)} className="rounded border border-border px-3 py-2">Cancelar</button>
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
