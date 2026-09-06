import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Play, RotateCcw, Ban, RefreshCw, ChevronDown, Camera } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  cancelExecutorTask, createExecutorTask, executorHealth, getExecutorTask,
  listExecutorCompanies, listExecutorTasks, listExecutorWebsites, retryExecutorTask,
} from "@/lib/executor/executor.functions";
import { EXECUTOR_ACTIONS, TERMINAL_STATUSES, type ExecutorStatus } from "@/lib/executor/types";

const STATUS_TONE: Record<string, string> = {
  queued: "bg-muted text-muted-foreground",
  starting: "bg-amber-500/15 text-amber-300",
  running: "bg-primary/15 text-primary",
  waiting: "bg-amber-500/15 text-amber-300",
  needs_customer: "bg-orange-500/15 text-orange-300",
  needs_intervention: "bg-orange-500/15 text-orange-300",
  needs_confirmation: "bg-orange-500/15 text-orange-300",
  completed: "bg-emerald-500/15 text-emerald-300",
  failed: "bg-destructive/15 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

const FILTERS: { id: string; label: string; statuses?: string }[] = [
  { id: "all", label: "Todas" },
  { id: "active", label: "Ativas", statuses: "queued,starting,running,waiting" },
  { id: "attention", label: "Atenção", statuses: "needs_customer,needs_intervention,needs_confirmation" },
  { id: "done", label: "Concluídas", statuses: "completed" },
  { id: "failed", label: "Falhas", statuses: "failed,cancelled" },
];

export function ExecutorTasksPanel() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const fetchTasks = useServerFn(listExecutorTasks);
  const fetchCompanies = useServerFn(listExecutorCompanies);
  const fetchWebsites = useServerFn(listExecutorWebsites);
  const fetchHealth = useServerFn(executorHealth);
  const fetchDetail = useServerFn(getExecutorTask);

  const statuses = FILTERS.find((f) => f.id === filter)?.statuses;

  const tasks = useQuery({
    queryKey: ["executor-tasks", statuses ?? "all"],
    queryFn: () => fetchTasks({ data: statuses ? { status: statuses } : {} }),
    refetchInterval: 8000,
  });
  const companies = useQuery({ queryKey: ["executor-companies"], queryFn: () => fetchCompanies({}) });
  const websites = useQuery({ queryKey: ["executor-websites"], queryFn: () => fetchWebsites({}) });
  const health = useQuery({ queryKey: ["executor-health"], queryFn: () => fetchHealth({}), refetchInterval: 20000 });

  const detail = useQuery({
    queryKey: ["executor-task", open],
    queryFn: () => fetchDetail({ data: { id: open! } }),
    enabled: !!open,
    refetchInterval: open ? 4000 : false,
  });

  // Realtime: atualiza a fila assim que o runner reporta progresso.
  useEffect(() => {
    const ch = supabase
      .channel("executor-ui")
      .on("postgres_changes", { event: "*", schema: "public", table: "executor_tasks" }, () => {
        qc.invalidateQueries({ queryKey: ["executor-tasks"] });
        qc.invalidateQueries({ queryKey: ["executor-task"] });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "executor_logs" }, () => {
        qc.invalidateQueries({ queryKey: ["executor-task"] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const cancelFn = useServerFn(cancelExecutorTask);
  const retryFn = useServerFn(retryExecutorTask);
  const cancel = useMutation({
    mutationFn: (id: string) => cancelFn({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["executor-tasks"] }),
  });
  const retry = useMutation({
    mutationFn: (id: string) => retryFn({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["executor-tasks"] }),
  });

  const rows = tasks.data ?? [];
  const counters = useMemo(() => {
    const c = { active: 0, attention: 0, done: 0, failed: 0 };
    for (const t of rows) {
      const s = t.status as string;
      if (["queued", "starting", "running", "waiting"].includes(s)) c.active++;
      else if (s.startsWith("needs_")) c.attention++;
      else if (s === "completed") c.done++;
      else c.failed++;
    }
    return c;
  }, [rows]);

  return (
    <div className="space-y-3">
      <div className="nx-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className={`rounded px-2 py-1 ${health.data?.online ? "bg-emerald-500/15 text-emerald-300" : "bg-destructive/15 text-destructive"}`}>
              Runner {health.data?.online ? "online" : health.data?.configured ? "offline" : "não configurado"}
            </span>
            <span className="text-muted-foreground">
              {counters.active} ativas · {counters.attention} atenção · {counters.done} ok · {counters.failed} falhas
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => { tasks.refetch(); health.refetch(); }}
              className="rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
              <RefreshCw className="inline size-3" /> Atualizar
            </button>
            <button type="button" onClick={() => setShowForm((v) => !v)}
              className="rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">
              <Play className="inline size-3" /> Nova tarefa
            </button>
          </div>
        </div>

        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setFilter(f.id)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] ${filter === f.id ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>
              {f.label}
            </button>
          ))}
        </div>

        {showForm && (
          <NewTaskForm
            companies={companies.data ?? []}
            websites={websites.data ?? []}
            onDone={() => { setShowForm(false); tasks.refetch(); }}
          />
        )}
      </div>

      <div className="space-y-2">
        {tasks.isLoading && (
          <p className="nx-card p-3 text-xs text-muted-foreground"><Loader2 className="inline size-3 animate-spin" /> Carregando fila…</p>
        )}
        {!tasks.isLoading && rows.length === 0 && (
          <p className="nx-card p-3 text-xs text-muted-foreground">
            Nenhuma tarefa. Crie uma em “Nova tarefa” ou envie pela API <code>/api/executor/tasks</code>.
          </p>
        )}
        {rows.map((t) => {
          const terminal = TERMINAL_STATUSES.includes(t.status as ExecutorStatus);
          return (
            <div key={t.id} className="nx-card p-3">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === t.id ? null : t.id)}>
                  <p className="flex items-center gap-2 text-xs">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] ${STATUS_TONE[t.status] ?? "bg-muted"}`}>{t.status}</span>
                    <span className="font-medium">{t.action}</span>
                    <span className="truncate text-muted-foreground">{t.service ?? "—"}</span>
                    <ChevronDown className={`size-3 shrink-0 transition ${open === t.id ? "rotate-180" : ""}`} />
                  </p>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">{t.url}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {t.requested_date ?? "—"} {t.requested_time ?? ""} · {t.current_action ?? "—"}
                  </p>
                </button>
                <div className="flex shrink-0 flex-col gap-1">
                  {!terminal && (
                    <button type="button" onClick={() => cancel.mutate(t.id)}
                      className="rounded border border-border p-1 text-destructive" title="Cancelar">
                      <Ban className="size-3" />
                    </button>
                  )}
                  {terminal && t.status !== "completed" && (
                    <button type="button" onClick={() => retry.mutate(t.id)}
                      className="rounded border border-border p-1 text-primary" title="Repetir">
                      <RotateCcw className="size-3" />
                    </button>
                  )}
                </div>
              </div>

              {open === t.id && (
                <TaskDetail loading={detail.isLoading} data={detail.data} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TaskDetail({ loading, data }: { loading: boolean; data: any }) {
  if (loading || !data) return <p className="mt-2 text-[11px] text-muted-foreground">Carregando detalhes…</p>;
  const { task, logs, screenshots } = data;
  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      {task.error && <p className="text-[11px] text-destructive">Erro: {task.error}</p>}
      {task.evidence && (
        <pre className="max-h-40 overflow-auto rounded bg-muted/30 p-2 text-[10px] text-muted-foreground">
          {JSON.stringify(task.evidence, null, 2)}
        </pre>
      )}
      <div>
        <p className="mb-1 text-[11px] font-medium">Logs</p>
        <div className="max-h-56 space-y-0.5 overflow-auto rounded bg-black/40 p-2 font-mono text-[10px]">
          {logs.map((l: any) => (
            <p key={l.id} className={l.level === "error" ? "text-destructive" : l.level === "warn" ? "text-amber-300" : "text-muted-foreground"}>
              {new Date(l.created_at).toLocaleTimeString("pt-BR", { hour12: false })} [{l.level}] {l.message}
            </p>
          ))}
          {logs.length === 0 && <p className="text-muted-foreground">sem logs</p>}
        </div>
      </div>
      {screenshots.length > 0 && (
        <div>
          <p className="mb-1 flex items-center gap-1 text-[11px] font-medium"><Camera className="size-3" /> Evidências</p>
          <div className="flex gap-2 overflow-x-auto">
            {screenshots.map((s: any) => s.url && (
              <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="shrink-0">
                <img src={s.url} alt={s.label ?? "screenshot"} className="h-24 rounded border border-border" loading="lazy" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function NewTaskForm({ companies, websites, onDone }: { companies: any[]; websites: any[]; onDone: () => void }) {
  const createFn = useServerFn(createExecutorTask);
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? "");
  const [websiteId, setWebsiteId] = useState("");
  const [action, setAction] = useState<string>("book");
  const [form, setForm] = useState({ service: "", date: "", time: "", name: "", phone: "", email: "", instructions: "" });
  const [error, setError] = useState<string | null>(null);

  const siteOptions = websites.filter((w) => w.company_id === companyId);

  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          company_id: companyId,
          website_id: websiteId || undefined,
          action: action as any,
          service: form.service || null,
          date: form.date || null,
          time: form.time || null,
          customer: {
            ...(form.name ? { name: form.name } : {}),
            ...(form.phone ? { phone: form.phone } : {}),
            ...(form.email ? { email: form.email } : {}),
          },
          instructions: form.instructions || null,
        } as any,
      }),
    onSuccess: onDone,
    onError: (e: Error) => setError(e.message),
  });

  const input = "w-full rounded border border-border bg-background px-2 py-1.5 text-xs";

  if (companies.length === 0) {
    return (
      <p className="mt-3 rounded border border-border p-2 text-[11px] text-muted-foreground">
        Cadastre uma empresa e o site dela antes de criar tarefas — o endereço do site nunca vem do pedido, só do cadastro.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      <div className="grid grid-cols-2 gap-2">
        <select className={input} value={companyId} onChange={(e) => { setCompanyId(e.target.value); setWebsiteId(""); }}>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className={input} value={websiteId} onChange={(e) => setWebsiteId(e.target.value)}>
          <option value="">Site padrão</option>
          {siteOptions.map((w) => <option key={w.id} value={w.id}>{w.label ?? w.url}</option>)}
        </select>
        <select className={input} value={action} onChange={(e) => setAction(e.target.value)}>
          {EXECUTOR_ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <input className={input} placeholder="Serviço" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} />
        <input className={input} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <input className={input} type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
        <input className={input} placeholder="Nome do cliente" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className={input} placeholder="Telefone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <input className={`${input} col-span-2`} placeholder="E-mail (opcional)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <textarea className={`${input} col-span-2`} rows={2} placeholder="Instruções extras" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
      </div>
      {error && <p className="text-[11px] text-destructive">{error}</p>}
      <button type="button" disabled={create.isPending} onClick={() => { setError(null); create.mutate(); }}
        className="w-full rounded bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-60">
        {create.isPending ? <Loader2 className="inline size-3 animate-spin" /> : <Play className="inline size-3" />} Enviar para a fila
      </button>
    </div>
  );
}
