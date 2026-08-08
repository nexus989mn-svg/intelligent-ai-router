// Smart Routing — painel isolado (fila exclusiva Project Queue).
// Aditivo: não altera gateway, fila principal, n8n, Bolt DLY ou dashboard atual.
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Target,
  Play,
  Gauge,
  Brain,
  Settings,
  RefreshCw,
  ListChecks,
  PlugZap,
  Trash2,
  Save,
  ClipboardCopy,
  Loader2,
  CircleCheck,
  CircleX,
  Clock3,
  Package,
} from "lucide-react";
import { Markdown } from "@/components/nexus/Markdown";
import {
  srListJobs,
  srMetrics,
  srListModels,
  srRun,
  srGetConfig,
  srUpdateConfig,
  srMaintenance,
  srRotation,
  srRefreshQueue,
} from "@/lib/nexus/smart/smart.functions";
import { TASK_LABELS } from "@/lib/nexus/smart/free-models";

type Tab = "run" | "rotation" | "queue" | "metrics" | "models" | "bolt" | "settings";

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "run", label: "Executar", icon: Play },
  { id: "rotation", label: "Fila circular", icon: RefreshCw },
  { id: "queue", label: "Project Queue", icon: ListChecks },
  { id: "metrics", label: "Métricas", icon: Gauge },
  { id: "models", label: "Modelos free", icon: Brain },
  { id: "bolt", label: "Bolt DLY", icon: PlugZap },
  { id: "settings", label: "Configurações", icon: Settings },
];

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: any;
  children: React.ReactNode;
}) {
  return (
    <div className="nx-card rounded-xl border border-border bg-card p-4">
      <p className="flex items-center gap-2 font-display text-sm font-semibold">
        {Icon && <Icon className="size-[16px] text-primary opacity-90" strokeWidth={1.75} />}
        {title}
      </p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border bg-background/40 p-2.5">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-display text-base font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export function SmartRoutingPanel() {
  const [tab, setTab] = useState<Tab>("run");
  return (
    <section className="flex flex-col gap-4">
      <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 scrollbar-none">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] transition ${
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-accent/10"
              }`}
            >
              <Icon className="size-3.5" strokeWidth={1.75} />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "run" && <RunTab />}
      {tab === "rotation" && <RotationTab />}
      {tab === "queue" && <QueueTab />}

      {tab === "metrics" && <MetricsTab />}
      {tab === "models" && <ModelsTab />}
      {tab === "bolt" && <BoltTab />}
      {tab === "settings" && <SettingsTab />}
    </section>
  );
}

function RunTab() {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<any>(null);
  const run = useServerFn(srRun);
  const qc = useQueryClient();

  const m = useMutation({
    mutationFn: (p: string) => run({ data: { prompt: p } }),
    onSuccess: (res: any) => {
      setResult(res);
      qc.invalidateQueries({ queryKey: ["sr.jobs"] });
      qc.invalidateQueries({ queryKey: ["sr.metrics"] });
      if (res?.ok) toast.success(`${res.model} · ${res.latencyMs}ms`);
      else toast.error(res?.error ?? "Falhou");
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  return (
    <div className="flex flex-col gap-4">
      <Card title="Gerar código / projeto" icon={Target}>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={6}
          placeholder="Ex.: Crie uma API FastAPI com CRUD de produtos, autenticação JWT e testes."
          className="w-full resize-y rounded-lg border border-border bg-background/60 p-3 text-[13px] outline-none focus:border-primary"
        />
        <button
          disabled={m.isPending || !prompt.trim()}
          onClick={() => m.mutate(prompt.trim())}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-primary bg-primary/10 py-2.5 text-[13px] font-medium text-primary disabled:opacity-50"
        >
          {m.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Play className="size-4" strokeWidth={1.75} />
          )}
          {m.isPending ? "Na Project Queue…" : "Executar na Project Queue"}
        </button>
        <p className="mt-2 text-[11px] text-muted-foreground">
          O Smart Routing classifica a tarefa e escolhe automaticamente o melhor modelo gratuito
          disponível. Fila exclusiva — não interfere na fila principal.
        </p>
      </Card>

      {result && (
        <Card title="Resultado" icon={result.ok ? CircleCheck : CircleX}>
          <div className="grid grid-cols-2 gap-2">
            <Stat
              label="Tarefa"
              value={TASK_LABELS[result.taskKind as keyof typeof TASK_LABELS] ?? result.taskKind}
            />
            <Stat label="Tamanho" value={result.taskSize} />
            <Stat label="Modelo" value={result.model ?? "—"} />
            <Stat label="Provedor" value={result.providerName ?? result.provider ?? "—"} />
            <Stat label="Latência" value={result.latencyMs ? `${result.latencyMs} ms` : "—"} />
            <Stat label="Fallbacks" value={result.fallbacks ?? 0} />
          </div>
          {result.ok ? (
            <div className="mt-3 max-h-[60svh] overflow-auto rounded-lg border border-border bg-background/40 p-3">
              <Markdown>{result.text ?? ""}</Markdown>
            </div>
          ) : (
            <p className="mt-3 text-[12px] text-destructive">{result.error}</p>
          )}
          {result.ok && (
            <button
              onClick={() => {
                navigator.clipboard.writeText(result.text ?? "");
                toast.success("Copiado");
              }}
              className="mt-3 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[12px]"
            >
              <ClipboardCopy className="size-3.5" strokeWidth={1.75} /> Copiar resposta
            </button>
          )}
        </Card>
      )}
    </div>
  );
}

function statusIcon(s: string) {
  if (s === "succeeded")
    return <CircleCheck className="size-3.5 text-primary" strokeWidth={1.75} />;
  if (s === "failed") return <CircleX className="size-3.5 text-destructive" strokeWidth={1.75} />;
  return <Clock3 className="size-3.5 text-muted-foreground" strokeWidth={1.75} />;
}

function QueueTab() {
  const list = useServerFn(srListJobs);
  const {
    data = [],
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["sr.jobs"],
    queryFn: () => list(),
    refetchInterval: 5000,
  });
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Card title="Project Queue (fila exclusiva)" icon={ListChecks}>
      <button
        onClick={() => refetch()}
        className="mb-3 flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[12px]"
      >
        <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} strokeWidth={1.75} />{" "}
        Atualizar
      </button>
      {data.length === 0 && (
        <p className="text-[12px] text-muted-foreground">Nenhum job na fila ainda.</p>
      )}
      <div className="flex flex-col gap-2">
        {data.map((j: any) => (
          <div key={j.id} className="rounded-lg border border-border bg-background/40 p-3">
            <button
              className="flex w-full items-start gap-2 text-left"
              onClick={() => setOpen(open === j.id ? null : j.id)}
            >
              {statusIcon(j.status)}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px]">{j.prompt}</span>
                <span className="mt-0.5 block text-[10px] text-muted-foreground">
                  {TASK_LABELS[j.task_kind as keyof typeof TASK_LABELS] ?? j.task_kind} ·{" "}
                  {j.model ?? "—"} · {j.latency_ms ? `${j.latency_ms}ms` : j.status}
                  {j.cached ? " · cache" : ""} {j.source === "bolt" ? " · Bolt DLY" : ""}
                </span>
              </span>
            </button>
            {open === j.id && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Stat label="Tentativas" value={j.attempts} />
                <Stat label="Fallbacks" value={j.fallbacks} />
                <Stat label="Tokens" value={j.est_tokens ?? 0} />
                <Stat
                  label="Qualidade"
                  value={j.quality != null ? Number(j.quality).toFixed(2) : "—"}
                />
                {j.error && <p className="col-span-2 text-[11px] text-destructive">{j.error}</p>}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

function MetricsTab() {
  const get = useServerFn(srMetrics);
  const { data, refetch, isFetching } = useQuery({
    queryKey: ["sr.metrics"],
    queryFn: () => get(),
    refetchInterval: 10000,
  });
  if (!data)
    return (
      <Card title="Métricas" icon={Gauge}>
        <p className="text-[12px] text-muted-foreground">Carregando…</p>
      </Card>
    );
  return (
    <div className="flex flex-col gap-4">
      <Card title="Métricas do Smart Routing" icon={Gauge}>
        <button
          onClick={() => refetch()}
          className="mb-3 flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[12px]"
        >
          <RefreshCw
            className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
            strokeWidth={1.75}
          />{" "}
          Atualizar
        </button>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Projetos gerados" value={data.succeeded} />
          <Stat label="Total de jobs" value={data.totalJobs} />
          <Stat label="Taxa de sucesso" value={`${Math.round(data.successRate * 100)}%`} />
          <Stat label="Tempo médio" value={`${data.avgLatencyMs} ms`} />
          <Stat label="Tempo total" value={`${(data.totalLatencyMs / 1000).toFixed(1)} s`} />
          <Stat label="Fallbacks" value={data.fallbacks} />
          <Stat label="Na fila / em execução" value={data.queued} />
          <Stat label="Tokens estimados" value={data.totalTokens} />
          <Stat label="Entradas em cache" value={data.cacheEntries} />
          <Stat label="Falhas" value={data.failed} />
        </div>
      </Card>

      <Card title="Modelos mais usados" icon={Package}>
        {data.topModels.length === 0 && (
          <p className="text-[12px] text-muted-foreground">Sem histórico ainda.</p>
        )}
        <div className="flex flex-col gap-1.5">
          {data.topModels.map((m: any) => (
            <div
              key={m.model}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2"
            >
              <span className="truncate text-[12px]">{m.model}</span>
              <span className="shrink-0 text-[12px] tabular-nums text-primary">{m.count}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Distribuição por tarefa" icon={Target}>
        {data.byTask.length === 0 && (
          <p className="text-[12px] text-muted-foreground">Sem histórico ainda.</p>
        )}
        <div className="flex flex-col gap-1.5">
          {data.byTask.map((t: any) => (
            <div
              key={t.task}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2"
            >
              <span className="truncate text-[12px]">
                {TASK_LABELS[t.task as keyof typeof TASK_LABELS] ?? t.task}
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-primary">{t.count}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Memória de performance" icon={Brain}>
        {data.modelStats.length === 0 && (
          <p className="text-[12px] text-muted-foreground">Nenhuma execução registrada.</p>
        )}
        <div className="flex flex-col gap-1.5">
          {data.modelStats.map((s: any, i: number) => (
            <div key={i} className="rounded-lg border border-border bg-background/40 px-3 py-2">
              <p className="truncate text-[12px]">{s.model}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {s.provider} · {TASK_LABELS[s.taskKind as keyof typeof TASK_LABELS] ?? s.taskKind} ·{" "}
                {s.runs} exec · {s.successes} ok / {s.failures} erro · {s.avgLatencyMs}ms · q{" "}
                {s.avgQuality.toFixed(2)}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ModelsTab() {
  const [probe, setProbe] = useState("");
  const list = useServerFn(srListModels);
  const { data, refetch, isFetching } = useQuery({
    queryKey: ["sr.models", probe],
    queryFn: () => list({ data: { prompt: probe } }),
  });
  return (
    <div className="flex flex-col gap-4">
      <Card title="Simular classificação" icon={Target}>
        <input
          value={probe}
          onChange={(e) => setProbe(e.target.value)}
          placeholder="Descreva a tarefa para ver o ranking"
          className="w-full rounded-lg border border-border bg-background/60 px-3 py-2 text-[13px] outline-none focus:border-primary"
        />
        <button
          onClick={() => refetch()}
          className="mt-3 flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-[12px]"
        >
          <RefreshCw
            className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
            strokeWidth={1.75}
          />{" "}
          Recalcular
        </button>
        {data && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Tarefa detectada:{" "}
            <span className="text-primary">
              {TASK_LABELS[data.taskKind as keyof typeof TASK_LABELS] ?? data.taskKind}
            </span>{" "}
            · tamanho {data.taskSize}
          </p>
        )}
      </Card>

      <Card title="Modelos gratuitos disponíveis" icon={Brain}>
        {!data && <p className="text-[12px] text-muted-foreground">Carregando…</p>}
        {data && data.models.length === 0 && (
          <p className="text-[12px] text-muted-foreground">
            Nenhum provedor cadastrado com chave ativa expõe modelos gratuitos.
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          {data?.models.map((m: any, i: number) => (
            <div
              key={m.provider + m.model}
              className="flex items-start justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2"
            >
              <span className="min-w-0">
                <span className="block truncate text-[12px]">
                  {i === 0 ? "★ " : ""}
                  {m.label}
                </span>
                <span className="block truncate text-[10px] text-muted-foreground">
                  {m.providerName} · {m.model}
                </span>
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-primary">
                {m.score.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function BoltTab() {
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const smartBase = `${base}/api/public/v1/smart`;
  const copy = (v: string, msg: string) => {
    navigator.clipboard.writeText(v);
    toast.success(msg);
  };
  return (
    <div className="flex flex-col gap-4">
      <Card title="Bolt DLY → Project Queue" icon={PlugZap}>
        <p className="text-[12px] text-muted-foreground">
          Endpoint isolado do Smart Routing. As rotas existentes do Bolt DLY continuam intactas —
          use esta Base URL apenas quando quiser que a geração de projetos passe pela Project Queue.
        </p>
        <div className="mt-3 flex flex-col gap-2">
          {[
            ["Base URL", smartBase],
            ["Models URL", `${smartBase}/models`],
            ["Chat URL", `${smartBase}/chat/completions`],
            ["Modelo", "nexus-code"],
          ].map(([k, v]) => (
            <button
              key={k}
              onClick={() => copy(v!, `${k} copiada`)}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2 text-left"
            >
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{v}</span>
              <ClipboardCopy className="size-3.5 shrink-0 text-primary" strokeWidth={1.75} />
            </button>
          ))}
        </div>
        <ol className="mt-3 list-decimal space-y-1 pl-4 text-[12px] text-muted-foreground">
          <li>No Bolt DLY, escolha o provider OpenAI-compatible (custom).</li>
          <li>Cole a Base URL acima.</li>
          <li>Use a mesma API Key do Nexus (NEXUS_GATEWAY_TOKEN).</li>
          <li>
            Selecione o modelo <span className="font-mono">nexus-code</span>.
          </li>
          <li>
            Toda chamada entra na Project Queue e escolhe automaticamente o melhor modelo gratuito.
          </li>
        </ol>
      </Card>
    </div>
  );
}

function SettingsTab() {
  const get = useServerFn(srGetConfig);
  const save = useServerFn(srUpdateConfig);
  const maint = useServerFn(srMaintenance);
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["sr.config"], queryFn: () => get() });
  const [form, setForm] = useState<any>(null);
  const cfg = useMemo(() => form ?? data, [form, data]);

  const m = useMutation({
    mutationFn: (v: any) => save({ data: v }),
    onSuccess: () => {
      toast.success("Configurações salvas");
      qc.invalidateQueries({ queryKey: ["sr.config"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });
  const mm = useMutation({
    mutationFn: (op: any) => maint({ data: { op } }),
    onSuccess: () => {
      toast.success("Concluído");
      qc.invalidateQueries({ queryKey: ["sr.jobs"] });
      qc.invalidateQueries({ queryKey: ["sr.metrics"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  if (!cfg)
    return (
      <Card title="Configurações" icon={Settings}>
        <p className="text-[12px] text-muted-foreground">Carregando…</p>
      </Card>
    );

  const set = (k: string, v: any) => setForm({ ...cfg, [k]: v });

  return (
    <div className="flex flex-col gap-4">
      <Card title="Smart Routing" icon={Settings}>
        <button
          onClick={() => {
            const next = { ...cfg, enabled: !cfg.enabled };
            setForm(next);
            m.mutate(next);
          }}
          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-[13px] ${cfg.enabled ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
        >
          <span>{cfg.enabled ? "Ativado" : "Desativado"}</span>
          <span
            className={`size-2.5 rounded-full ${cfg.enabled ? "bg-primary" : "bg-muted-foreground"}`}
          />
        </button>

        <div className="mt-3 flex flex-col gap-3">
          {[
            ["Timeout (ms)", "timeoutMs", 5000, 300000],
            ["Concorrência da fila", "concurrency", 1, 10],
            ["Máximo de tentativas", "maxAttempts", 1, 10],
            ["TTL do cache (ms)", "cacheTtlMs", 0, 86400000],
          ].map(([label, key, min, max]) => (
            <label key={key as string} className="block">
              <span className="text-[11px] text-muted-foreground">{label}</span>
              <input
                type="number"
                min={min as number}
                max={max as number}
                value={cfg[key as string]}
                onChange={(e) => set(key as string, Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-border bg-background/60 px-3 py-2 text-[13px] tabular-nums outline-none focus:border-primary"
              />
            </label>
          ))}
        </div>

        <button
          onClick={() => m.mutate(cfg)}
          disabled={m.isPending}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-primary bg-primary/10 py-2.5 text-[13px] font-medium text-primary disabled:opacity-50"
        >
          <Save className="size-4" strokeWidth={1.75} /> Salvar
        </button>
      </Card>

      <Card title="Manutenção" icon={Trash2}>
        <div className="flex flex-col gap-2">
          {[
            ["Limpar cache", "clear_cache"],
            ["Limpar histórico", "clear_history"],
            ["Resetar estatísticas", "reset_stats"],
          ].map(([label, op]) => (
            <button
              key={op as string}
              onClick={() => mm.mutate(op)}
              disabled={mm.isPending}
              className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[12px] disabled:opacity-50"
            >
              <Trash2 className="size-3.5 text-primary" strokeWidth={1.75} /> {label}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function RotationTab() {
  const load = useServerFn(srRotation);
  const refresh = useServerFn(srRefreshQueue);
  const qc = useQueryClient();
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["sr.rotation"],
    queryFn: () => load(),
    refetchInterval: 15000,
  });

  const m = useMutation({
    mutationFn: () => refresh(),
    onSuccess: (r: any) => {
      qc.invalidateQueries({ queryKey: ["sr.rotation"] });
      toast.success(`Fila atualizada · +${r?.added?.length ?? 0} / -${r?.removed?.length ?? 0}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  const queue = (data?.queue ?? []) as any[];

  return (
    <div className="flex flex-col gap-4">
      <Card title="Rotação circular de modelos gratuitos" icon={RefreshCw}>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Na fila" value={data?.total ?? 0} />
          <Stat label="Disponíveis" value={data?.available ?? 0} />
          <Stat label="Em espera" value={data?.cooling ?? 0} />
        </div>
        <div className="mt-2 grid grid-cols-1 gap-2">
          <Stat
            label="Ativo agora"
            value={(queue.find((q) => q.active)?.model as string) ?? "—"}
          />
        </div>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-primary bg-primary/10 py-2 text-[12px] font-medium text-primary disabled:opacity-50"
          >
            {m.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Package className="size-4" strokeWidth={1.75} />
            )}
            Atualizar fila (modelos disponíveis)
          </button>
          <button
            onClick={() => refetch()}
            className="flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-[12px] text-muted-foreground"
          >
            <RefreshCw
              className={`size-4 ${isFetching ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Quando um modelo atinge o limite gratuito, o Transition Validator protege a troca, o
          modelo vai para o fim da fila e o próximo assume automaticamente — de forma transparente
          para o usuário.
        </p>
      </Card>

      <Card title="Ordem atual da fila" icon={ListChecks}>
        {queue.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">
            Fila vazia. Toque em “Atualizar fila” para carregar os modelos gratuitos disponíveis.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {queue.map((q) => (
              <li
                key={q.key}
                className="flex items-center gap-2 rounded-lg border border-border bg-background/40 px-2.5 py-2"
              >
                <span className="w-6 shrink-0 text-center font-display text-[11px] tabular-nums text-muted-foreground">
                  {q.position}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium">{q.model}</p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {q.provider}
                    {q.rotations ? ` · ${q.rotations} rotação(ões)` : ""}
                    {q.reason && !q.available ? ` · ${q.reason}` : ""}
                  </p>
                </div>
                {q.active ? (
                  <span className="flex items-center gap-1 rounded-md border border-primary bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                    <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} /> ativo
                  </span>
                ) : q.available ? (
                  <span className="flex items-center gap-1 text-[10px] text-primary">
                    <CircleCheck className="size-3.5" strokeWidth={1.75} /> pronto
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Clock3 className="size-3.5" strokeWidth={1.75} />
                    {q.cooldownUntil
                      ? new Date(q.cooldownUntil).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "espera"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
