import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminGetStats, adminTestAllProviders } from "@/lib/nexus/admin.functions";
import { StatusBadge } from "@/components/nexus/StatusBadge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: Dashboard,
});

function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}min`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function Dashboard() {
  const getStats = useServerFn(adminGetStats);
  const { data, refetch } = useQuery({ queryKey: ["admin-stats"], queryFn: () => getStats(), refetchInterval: 8000 });

  const testAll = useServerFn(adminTestAllProviders);
  const m = useMutation({
    mutationFn: () => testAll(),
    onSuccess: (r: any) => {
      const ok = r.results.filter((x: any) => x.status === "active").length;
      toast.success(`${ok}/${r.results.length} provedores ativos`);
      refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Painel</h1>
      <p className="text-sm text-muted-foreground">Visão geral da Nexus IA.</p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Card label="Provedor ativo" value={data?.currentProvider ?? "—"} />
        <Card label="Ativos" value={`${data?.activeCount ?? 0}/${data?.totalProviders ?? 0}`} />
        <Card label="Requisições" value={(data?.totalRequests ?? 0).toLocaleString("pt-BR")} />
        <Card label="Última atividade" value={timeAgo(data?.lastActivity ?? null)} />
      </div>

      <button
        disabled={m.isPending}
        onClick={() => m.mutate()}
        className="mt-4 w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {m.isPending ? "Testando todos…" : "Testar todos os provedores"}
      </button>

      <h2 className="mt-6 mb-2 text-xs uppercase tracking-wider text-muted-foreground">Provedores</h2>
      <ul className="space-y-2">
        {(data?.providers ?? []).map((p: any) => (
          <li key={p.id} className="nx-card flex items-center justify-between p-3">
            <div>
              <p className="text-sm font-medium">{p.name}</p>
              <p className="text-[11px] text-muted-foreground">#{p.queue_position} · {p.request_count} req</p>
            </div>
            <StatusBadge status={p.status} pulse={p.status === "active" && p.id === data?.providers?.find((x: any) => x.enabled && x.status === "active")?.id} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="nx-card p-3">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-display text-base font-semibold">{value}</p>
    </div>
  );
}
