import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListProviders } from "@/lib/nexus/admin.functions";
import { StatusBadge } from "@/components/nexus/StatusBadge";

export const Route = createFileRoute("/_authenticated/admin/queue")({
  component: QueuePage,
});

function QueuePage() {
  const list = useServerFn(adminListProviders);
  const { data } = useQuery({ queryKey: ["queue-providers"], queryFn: () => list(), refetchInterval: 5000 });
  const active = (data ?? []).filter((p: any) => p.enabled);
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Fila circular</h1>
      <p className="text-sm text-muted-foreground">Ordem de uso dos provedores.</p>
      <ol className="mt-4 space-y-2">
        {active.map((p: any, i: number) => (
          <li key={p.id} className="nx-card flex items-center gap-3 p-3">
            <span className="grid size-7 place-items-center rounded-md bg-primary/15 font-display text-sm font-bold text-primary">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="truncate text-[11px] text-muted-foreground">{p.avg_response_ms}ms médio · {p.request_count} req</p>
            </div>
            <StatusBadge status={p.status} />
          </li>
        ))}
        {active.length === 0 && <p className="text-sm text-muted-foreground">Nenhum provedor ativo.</p>}
      </ol>
    </div>
  );
}
