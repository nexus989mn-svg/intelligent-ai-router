// Nexus Designer — painel da fila de criação (catálogos, cardápios, logos,
// identidade visual, vídeos). Aditivo: não altera as outras filas.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Palette, ListChecks, Play, Loader2, RefreshCw, Trash2, Images, Sparkles, Search,
} from "lucide-react";
import {
  designCompanies, designCreateJob, designDeleteJob, designGetJob,
  designListJobs, designProcessQueue, designRunJob,
} from "@/lib/nexus/design/design.functions";
import { DESIGN_KINDS } from "@/lib/nexus/design/brief";

type Tab = "new" | "queue" | "delivery";

const STATUS_STYLE: Record<string, string> = {
  queued: "bg-muted text-muted-foreground",
  running: "bg-primary/15 text-primary",
  completed: "bg-emerald-500/15 text-emerald-300",
  partial: "bg-amber-500/15 text-amber-300",
  failed: "bg-destructive/15 text-destructive",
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

  const jobs = useQuery({ queryKey: ["design-jobs"], queryFn: () => listJobs(), refetchInterval: 8000 });
  const companies = useQuery({ queryKey: ["design-companies"], queryFn: () => companiesFn() });
  const detail = useQuery({
    queryKey: ["design-job", selected],
    queryFn: () => getJob({ data: { id: selected! } }),
    enabled: !!selected,
    refetchInterval: selected ? 5000 : false,
  });

  const [form, setForm] = useState({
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
      toast.success("Pedido na fila");
      setSelected(id);
      setTab("queue");
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao criar pedido"),
  });

  const run = useMutation({
    mutationFn: (id: string) => runJob({ data: { id } }),
    onSuccess: (r: any) => {
      toast.success(`Pedido ${r.status === "completed" ? "entregue" : r.status}`);
      setSelected(r.jobId);
      setTab("delivery");
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao executar"),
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

  return (
    <div className="space-y-3">
      <div className="nx-card p-3">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">
            <Palette className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">Nexus Designer</p>
            <p className="text-xs text-muted-foreground">
              Busca referências reais, monta a direção de arte e só então cria — peça por peça, na ordem da fila.
            </p>
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {([
          { id: "new", label: "Novo pedido", icon: Sparkles },
          { id: "queue", label: "Fila", icon: ListChecks },
          { id: "delivery", label: "Entregas", icon: Images },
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
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-muted-foreground">Tipo</span>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value, pages: DESIGN_KINDS.find((k) => k.id === e.target.value)?.pages ?? 1 })}
                className="w-full rounded border border-border bg-background p-2"
              >
                {DESIGN_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Formato</span>
              <select
                value={form.format}
                onChange={(e) => setForm({ ...form, format: e.target.value })}
                className="w-full rounded border border-border bg-background p-2"
              >
                <option value="square">Quadrado</option>
                <option value="story">Story 9:16</option>
                <option value="a4">A4 / impresso</option>
                <option value="wide">Wide 16:9</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Empresa (cliente)</span>
              <select
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                className="w-full rounded border border-border bg-background p-2"
              >
                <option value="">— nenhuma —</option>
                {(companies.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Ref. do cliente</span>
              <input
                value={form.clientRef}
                onChange={(e) => setForm({ ...form, clientRef: e.target.value })}
                placeholder="wa-5511999998888"
                className="w-full rounded border border-border bg-background p-2"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Marca</span>
              <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="w-full rounded border border-border bg-background p-2" />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Nicho</span>
              <input value={form.niche} onChange={(e) => setForm({ ...form, niche: e.target.value })}
                placeholder="pizzaria" className="w-full rounded border border-border bg-background p-2" />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Paleta</span>
              <input value={form.palette} onChange={(e) => setForm({ ...form, palette: e.target.value })}
                placeholder="#111111, #FFD700" className="w-full rounded border border-border bg-background p-2" />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Peças</span>
              <input type="number" min={1} max={8} value={form.pages}
                onChange={(e) => setForm({ ...form, pages: Number(e.target.value) })}
                className="w-full rounded border border-border bg-background p-2" />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-muted-foreground">Itens / produtos / pratos (um por linha)</span>
            <textarea rows={3} value={form.items} onChange={(e) => setForm({ ...form, items: e.target.value })}
              className="w-full rounded border border-border bg-background p-2" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Textos obrigatórios (slogan, chamadas)</span>
            <textarea rows={2} value={form.copy} onChange={(e) => setForm({ ...form, copy: e.target.value })}
              className="w-full rounded border border-border bg-background p-2" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Contatos</span>
            <input value={form.contacts} onChange={(e) => setForm({ ...form, contacts: e.target.value })}
              placeholder="@marca · (11) 99999-8888" className="w-full rounded border border-border bg-background p-2" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted-foreground">Pedido do cliente (detalhado)</span>
            <textarea rows={4} value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })}
              placeholder="Ex.: catálogo de 3 páginas para pizzaria artesanal, estilo rústico premium, destacar 6 sabores com preço…"
              className="w-full rounded border border-border bg-background p-2" />
          </label>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={create.isPending || !form.brief.trim()}
              onClick={() => create.mutate()}
              className="flex items-center gap-1 rounded bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-60"
            >
              {create.isPending ? <Loader2 className="size-3 animate-spin" /> : <Search className="size-3" />}
              Pesquisar referências e criar
            </button>
          </div>
        </div>
      )}

      {tab === "queue" && (
        <div className="nx-card p-3 text-xs">
          <div className="mb-2 flex items-center justify-between">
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
                        <button type="button" onClick={() => run.mutate(j.id)} disabled={run.isPending}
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
        <div className="nx-card space-y-3 p-3 text-xs">
          {!selected ? (
            <p className="text-muted-foreground">Escolha um pedido na fila para ver a entrega.</p>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className={`rounded px-1.5 py-0.5 ${STATUS_STYLE[job?.status] ?? "bg-muted"}`}>{job?.status}</span>
                <span className="text-muted-foreground">{job?.kind} · {job?.client_ref ?? "sem ref"}</span>
              </div>

              {job?.art_direction ? (
                <div className="rounded border border-border p-2">
                  <p className="font-medium">Direção de arte</p>
                  <p className="text-muted-foreground">{job.art_direction.concept}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(job.art_direction.palette ?? []).map((c: string) => (
                      <span key={c} className="flex items-center gap-1 rounded border border-border px-1">
                        <span className="inline-block size-2.5 rounded" style={{ background: c }} /> {c}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1 text-muted-foreground">{job.art_direction.typography} · {job.art_direction.layout}</p>
                </div>
              ) : null}

              {Array.isArray(job?.refs) && job.refs.length ? (
                <div className="rounded border border-border p-2">
                  <p className="font-medium">Referências consultadas</p>
                  <div className="mt-1 space-y-0.5">
                    {job.refs.slice(0, 6).map((r: any) => (
                      <a key={r.url} href={r.url} target="_blank" rel="noreferrer noopener"
                        className="block truncate text-primary hover:underline">{r.source} — {r.title}</a>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                {assets.length === 0 ? (
                  <p className="text-muted-foreground">Nenhuma peça gerada ainda.</p>
                ) : (
                  assets.map((a: any) => (
                    <a key={a.id} href={a.url ?? "#"} target="_blank" rel="noreferrer noopener"
                      className="overflow-hidden rounded border border-border">
                      {a.url ? (
                        <img src={a.url} alt={a.label ?? `peça ${a.page}`} className="h-40 w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="grid h-40 place-items-center text-muted-foreground">sem arquivo</div>
                      )}
                      <p className="truncate px-1 py-0.5 text-[10px] text-muted-foreground">
                        {a.page}. {a.label} · {a.model ?? ""}
                      </p>
                    </a>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
