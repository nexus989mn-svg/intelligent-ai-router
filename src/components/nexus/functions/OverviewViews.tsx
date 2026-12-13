// Dashboard, Monitoramento e Logs — redesenhados com dados reais das últimas 24h.
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  FileText,
  FlaskConical,
  Gauge,
  Layers,
  Radio,
  Search,
  Server,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { adminClearLogs, adminListLogs, adminOverview, adminTestAllProviders } from "@/lib/nexus/admin.functions";
import { NexusCore3D } from "@/components/nexus/NexusCore3D";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import { EmptyState, HourlyBars, Meter, Panel, Ring, StatTile, StatusDot, ms, providerTone, type Tone } from "@/components/nexus/ui-kit";
import { reasonLabel } from "@/lib/nexus/overview";

function useOverview() {
  const fn = useServerFn(adminOverview);
  return useQuery({ queryKey: ["admin-overview"], queryFn: () => fn(), refetchInterval: 15_000 });
}

function ago(iso?: string | null) {
  if (!iso) return "—";
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s atrás`;
  if (s < 3600) return `${Math.floor(s / 60)}min atrás`;
  if (s < 86400) return `${Math.floor(s / 3600)}h atrás`;
  return new Date(iso).toLocaleString("pt-BR");
}

const STATUS_PT: Record<string, string> = { active: "Ativo", no_credit: "Sem crédito", error: "Com erro", rate_limited: "Limitado", unknown: "—" };

/* ================================ DASHBOARD ================================ */
export function DashboardView() {
  const q = useOverview();
  const testAll = useServerFn(adminTestAllProviders);
  const m = useMutation({
    mutationFn: () => testAll(),
    onSuccess: (r: any) => {
      const ok = r.results.filter((x: any) => x.status === "active").length;
      toast.success(`${ok}/${r.results.length} provedores responderam`);
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const d: any = q.data;
  const k = d?.kpis;
  const healthy = k ? k.activeProviders > 0 : null;
  const tone: Tone = !k ? "default" : k.successRate >= 80 ? "ok" : k.successRate >= 50 ? "warn" : "bad";

  return (
    <div className="space-y-4">
      {/* núcleo 3D com o estado geral */}
      <section className="nx-card nx-scan relative min-h-[260px] overflow-hidden p-0 lg:min-h-[300px]">
        <NexusCore3D className="absolute inset-0 h-full w-full" intensity={1} zoom={1.7} offsetX={0.4} pulseKey={d?.totalRequests} />
        <div className="absolute inset-0 bg-gradient-to-r from-[oklch(0.12_0.005_250/0.92)] via-[oklch(0.12_0.005_250/0.55)] to-transparent" />
        <div className="relative flex h-full min-h-[260px] flex-col justify-between gap-5 p-5 lg:min-h-[300px] lg:p-7">
          <div className="flex items-center gap-3">
            <NexoMascot size={52} state={healthy === false ? "error" : q.isFetching ? "thinking" : "idle"} />
            <div>
              <p className="nx-eyebrow">Estado da Nexus</p>
              <p className={`font-display text-2xl font-semibold lg:text-3xl ${healthy === false ? "text-destructive" : ""}`}>
                {healthy === null ? "Verificando…" : healthy ? "Operacional" : "Sem provedores ativos"}
              </p>
            </div>
          </div>
          <div className="grid max-w-xl grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            <div>
              <p className="nx-eyebrow">Respondendo agora</p>
              <p className="mt-0.5 truncate font-semibold text-primary">{k?.currentProvider ?? "—"}</p>
            </div>
            <div>
              <p className="nx-eyebrow">Última resposta</p>
              <p className="mt-0.5 font-mono text-[var(--color-cyan)]">{ago(d?.lastActivity)}</p>
            </div>
            <div>
              <p className="nx-eyebrow">Total histórico</p>
              <p className="mt-0.5 font-semibold tabular-nums">{(d?.totalRequests ?? 0).toLocaleString("pt-BR")}</p>
            </div>
          </div>
          <button
            disabled={m.isPending}
            onClick={() => m.mutate()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-primary)] disabled:opacity-60 sm:w-auto sm:self-start"
          >
            <FlaskConical className="size-4" />
            {m.isPending ? "Testando cada provedor…" : "Validar todos os provedores"}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Activity} label="Chamadas 24h" value={(k?.total24h ?? 0).toLocaleString("pt-BR")} hint={`${k?.last1h ?? 0} na última hora`} />
        <StatTile icon={CheckCircle2} label="Taxa de sucesso" value={`${k?.successRate ?? 0}%`} tone={tone} hint={`${k?.failures24h ?? 0} falhas em 24h`} />
        <StatTile icon={Gauge} label="Tempo médio" value={ms(k?.avgMs)} hint={`95% abaixo de ${ms(k?.p95Ms)}`} tone="info" />
        <StatTile
          icon={Server}
          label="Ativos"
          value={`${k?.activeProviders ?? 0}/${k?.totalProviders ?? 0}`}
          hint={`${k?.limited ?? 0} sem crédito · ${k?.errored ?? 0} com erro`}
          tone={k && k.activeProviders === 0 ? "bad" : "ok"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Chamadas nas últimas 24h" icon={Activity} action={<Legend />}>
          {d ? <HourlyBars buckets={d.hourly} /> : <div className="h-36 animate-pulse rounded-lg bg-white/[0.04]" />}
        </Panel>
        <Panel title="Por que falhou" icon={AlertTriangle}>
          <Reasons reasons={d?.reasons ?? []} total={k?.failures24h ?? 0} />
        </Panel>
      </div>

      <Panel title="Provedores na rotação" icon={Layers}>
        <ProviderHealth rows={(d?.providers ?? []).slice(0, 8)} compact />
      </Panel>
    </div>
  );
}

function Legend() {
  return (
    <span className="flex items-center gap-3 text-[10px] text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <span className="size-2 rounded-sm bg-primary" /> ok
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2 rounded-sm bg-destructive" /> falha
      </span>
    </span>
  );
}

function Reasons({ reasons, total }: { reasons: { reason: string; count: number }[]; total: number }) {
  if (!reasons.length) return <EmptyState icon={CheckCircle2} title="Nenhuma falha em 24h" />;
  return (
    <ul className="space-y-3">
      {reasons.slice(0, 6).map((r) => (
        <li key={r.reason}>
          <div className="flex items-center justify-between text-xs">
            <span>{r.reason}</span>
            <span className="tabular-nums text-muted-foreground">
              {r.count} · {total ? Math.round((r.count / total) * 100) : 0}%
            </span>
          </div>
          <div className="mt-1.5">
            <Meter value={total ? (r.count / total) * 100 : 0} tone={/crédito|Limite/.test(r.reason) ? "warn" : "bad"} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ProviderHealth({ rows, compact = false }: { rows: any[]; compact?: boolean }) {
  if (!rows.length) return <EmptyState icon={Server} title="Nenhum provedor ainda" hint="Cadastre em Funções → Provedores." />;
  return (
    <div className={`grid gap-2 ${compact ? "sm:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}>
      {rows.map((p) => {
        const tone = providerTone(p.status, p.enabled);
        const rate = p.successRate;
        return (
          <div key={p.slug} className="rounded-xl border border-white/[0.07] bg-black/25 p-3 transition hover:border-primary/30">
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
                <StatusDot tone={tone} pulse={tone === "ok"} />
                <span className="truncate">{p.name}</span>
              </p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${!p.enabled ? "bg-white/5 text-muted-foreground" : tone === "ok" ? "bg-[oklch(0.74_0.17_150/0.12)] text-[oklch(0.8_0.16_150)]" : tone === "warn" ? "bg-[var(--color-warning)]/10 text-[var(--color-warning)]" : tone === "bad" ? "bg-destructive/10 text-destructive" : "bg-white/5 text-muted-foreground"}`}>
                {p.enabled ? (STATUS_PT[p.status] ?? p.status) : "Desligado"}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
              <div>
                <p className="text-muted-foreground">Chamadas</p>
                <p className="font-semibold tabular-nums">{p.req}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Sucesso</p>
                <p className="font-semibold tabular-nums">{rate == null ? "—" : `${rate}%`}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Tempo</p>
                <p className="font-semibold tabular-nums">{ms(p.avgMs)}</p>
              </div>
            </div>
            <div className="mt-2">
              <Meter value={rate ?? 0} tone={rate == null ? "default" : rate >= 80 ? "ok" : rate >= 50 ? "warn" : "bad"} />
            </div>
            {!compact && p.lastError ? (
              <p className="mt-2 line-clamp-2 break-all text-[10.5px] text-destructive/90" title={p.lastError}>
                {p.lastError}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* ============================== MONITORAMENTO ============================== */
export function MonitoringView() {
  const q = useOverview();
  const d: any = q.data;
  const k = d?.kpis;
  const [filter, setFilter] = useState<"all" | "ok" | "problem">("all");
  const rows = useMemo(() => {
    const all = (d?.providers ?? []) as any[];
    if (filter === "ok") return all.filter((p) => p.enabled && p.status === "active");
    if (filter === "problem") return all.filter((p) => p.enabled && p.status !== "active");
    return all;
  }, [d, filter]);
  const maxQueue = Math.max(1, ...((d?.queues ?? []) as any[]).map((x) => x.count));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="Disponibilidade 24h" icon={Radio} scan>
          <div className="flex items-center gap-5">
            <Ring value={k?.successRate ?? 0} size={108} label="Sucesso" />
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Chamadas:</span> <strong className="tabular-nums">{k?.total24h ?? 0}</strong>
              </p>
              <p>
                <span className="text-muted-foreground">Falhas:</span> <strong className="tabular-nums text-destructive">{k?.failures24h ?? 0}</strong>
              </p>
              <p>
                <span className="text-muted-foreground">Última hora:</span> <strong className="tabular-nums">{k?.last1h ?? 0}</strong>
              </p>
            </div>
          </div>
        </Panel>
        <div className="grid content-start grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          <StatTile icon={Gauge} label="Tempo médio" value={ms(k?.avgMs)} tone="info" />
          <StatTile icon={Clock3} label="95% abaixo de" value={ms(k?.p95Ms)} />
          <StatTile icon={CheckCircle2} label="Ativos" value={k?.activeProviders ?? 0} tone="ok" />
          <StatTile icon={XCircle} label="Com problema" value={(k?.limited ?? 0) + (k?.errored ?? 0)} tone={(k?.limited ?? 0) + (k?.errored ?? 0) ? "warn" : "default"} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Chamadas por hora" icon={Activity} action={<Legend />}>
          {d ? <HourlyBars buckets={d.hourly} /> : <div className="h-36 animate-pulse rounded-lg bg-white/[0.04]" />}
        </Panel>
        <Panel title="Por fila" icon={Layers}>
          {(d?.queues ?? []).length ? (
            <ul className="space-y-3">
              {(d.queues as any[]).map((x) => (
                <li key={x.queue}>
                  <div className="flex justify-between text-xs">
                    <span className="capitalize">{x.queue === "midia" ? "Mídia" : x.queue}</span>
                    <span className="tabular-nums text-muted-foreground">{x.count}</span>
                  </div>
                  <div className="mt-1.5">
                    <Meter value={(x.count / maxQueue) * 100} tone="info" />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Layers} title="Sem chamadas em 24h" />
          )}
        </Panel>
      </div>

      <Panel
        title="Cada provedor"
        icon={Server}
        action={
          <div className="flex gap-1 rounded-lg border border-white/10 p-0.5 text-[11px]">
            {(
              [
                ["all", "Todos"],
                ["ok", "Ativos"],
                ["problem", "Com problema"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} onClick={() => setFilter(id)} className={`rounded-md px-2 py-1 ${filter === id ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
                {label}
              </button>
            ))}
          </div>
        }
      >
        <ProviderHealth rows={rows} />
      </Panel>
    </div>
  );
}

/* ================================== LOGS ================================== */
const QUEUES = [
  ["all", "Todas"],
  ["gateway", "Gateway"],
  ["executor", "Executor"],
  ["designer", "Designer"],
  ["midia", "Mídia"],
] as const;

export function LogsView() {
  const list = useServerFn(adminListLogs);
  const clear = useServerFn(adminClearLogs);
  const { data, refetch } = useQuery({ queryKey: ["admin-logs"], queryFn: () => list(), refetchInterval: 5000 });
  const [fProvider, setFProvider] = useState("");
  const [fStatus, setFStatus] = useState<"all" | "ok" | "err">("all");
  const [fDate, setFDate] = useState("");
  const [fQueue, setFQueue] = useState<(typeof QUEUES)[number][0]>("all");
  const [open, setOpen] = useState<string | null>(null);

  const mClear = useMutation({
    mutationFn: () => clear(),
    onSuccess: () => {
      toast.success("Logs limpos");
      refetch();
    },
  });

  const rows = ((data ?? []) as any[]).filter((l) => {
    if (fQueue !== "all" && (l.queue ?? "gateway") !== fQueue) return false;
    if (fProvider && !(l.provider_slug ?? "").includes(fProvider.toLowerCase())) return false;
    if (fStatus === "ok" && !l.success) return false;
    if (fStatus === "err" && l.success) return false;
    if (fDate && !new Date(l.ts).toISOString().startsWith(fDate)) return false;
    return true;
  });
  const okCount = rows.filter((l) => l.success).length;

  function exportLogs() {
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexus-logs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="nx-card space-y-3 p-3">
        <div className="flex flex-wrap gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-black/30 px-3">
            <Search className="size-4 text-muted-foreground" />
            <span className="sr-only">Filtrar por provedor</span>
            <input value={fProvider} onChange={(e) => setFProvider(e.target.value)} placeholder="Provedor" className="h-9 w-full min-w-0 bg-transparent text-sm outline-none" />
          </label>
          <input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} aria-label="Data" className="h-9 rounded-lg bg-black/30 px-3 text-sm outline-none" />
          <div className="flex rounded-lg border border-white/10 p-0.5 text-xs" role="group" aria-label="Resultado">
            {(
              [
                ["all", "Todos"],
                ["ok", "Sucesso"],
                ["err", "Erros"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} onClick={() => setFStatus(id)} className={`rounded-md px-2.5 py-1.5 ${fStatus === id ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Fila">
            {QUEUES.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setFQueue(id)}
                className={`rounded-full border px-3 py-1 text-xs ${fQueue === id ? "border-primary bg-primary text-primary-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={exportLogs} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5">
              <Download className="size-3.5" /> Exportar
            </button>
            <button
              onClick={() => window.confirm("Apagar todos os logs?") && mClear.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/40 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="size-3.5" /> Limpar
            </button>
          </div>
        </div>
      </div>

      <p className="px-1 text-xs text-muted-foreground">
        {rows.length} registros · <span className="text-[oklch(0.8_0.16_150)]">{okCount} ok</span> · <span className="text-destructive">{rows.length - okCount} erros</span>
      </p>

      <div className="nx-card divide-y divide-white/[0.06] overflow-hidden p-0">
        {rows.map((l) => {
          const id = String(l.id ?? `${l.ts}-${l.provider_slug}-${l.model}`);
          const expanded = open === id;
          return (
            <div key={id} className={`min-w-0 ${l.success ? "" : "bg-destructive/[0.04]"}`}>
              <button onClick={() => setOpen(expanded ? null : id)} className="flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left hover:bg-white/[0.03]" aria-expanded={expanded}>
                {l.success ? <CheckCircle2 className="size-4 shrink-0 text-[oklch(0.78_0.16_150)]" /> : <XCircle className="size-4 shrink-0 text-destructive" />}
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-2 text-sm">
                    <span className="truncate font-medium">{l.provider_slug ?? "—"}</span>
                    <span className="shrink-0 rounded-full border border-primary/30 px-1.5 text-[10px] text-primary">{l.queue ?? "gateway"}</span>
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {l.model ?? "—"}
                    {!l.success && (l.switch_reason || l.error) ? <span className="text-destructive"> · {reasonLabel(l.switch_reason)}</span> : null}
                  </p>
                </div>
                <div className="shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                  <p>{new Date(l.ts).toLocaleTimeString("pt-BR")}</p>
                  <p>{ms(l.latency_ms)}</p>
                </div>
                <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded ? (
                <div className="space-y-1.5 px-3 pb-3 pl-10 text-[11px]">
                  <p className="text-muted-foreground">
                    {new Date(l.ts).toLocaleString("pt-BR")} · HTTP {l.http_status ?? "—"} · {l.caller ?? "sem origem"}
                  </p>
                  {l.error ? (
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-destructive/25 bg-black/40 p-2 font-mono text-[10.5px] text-destructive/90">
                      {l.error}
                    </pre>
                  ) : (
                    <p className="text-[oklch(0.8_0.16_150)]">Sem erro.</p>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
        {!rows.length ? <EmptyState icon={FileText} title="Nenhum log com esses filtros" /> : null}
      </div>
      <p className="flex items-center gap-1.5 px-1 text-[10.5px] text-muted-foreground">
        <Zap className="size-3" /> Atualiza sozinho a cada 5 segundos · mostra os últimos 200 registros
      </p>
    </div>
  );
}
