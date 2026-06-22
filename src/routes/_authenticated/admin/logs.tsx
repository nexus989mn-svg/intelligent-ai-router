import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListLogs } from "@/lib/nexus/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/logs")({
  component: LogsPage,
});

function LogsPage() {
  const list = useServerFn(adminListLogs);
  const { data } = useQuery({ queryKey: ["admin-logs"], queryFn: () => list(), refetchInterval: 5000 });
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Logs</h1>
      <p className="text-sm text-muted-foreground">Últimas 200 requisições.</p>
      <ul className="mt-4 space-y-2">
        {(data ?? []).map((l: any) => (
          <li key={l.id} className="nx-card p-3">
            <div className="flex items-center justify-between text-xs">
              <span className={l.success ? "text-[oklch(0.85_0.17_145)]" : "text-destructive"}>
                {l.success ? "OK" : "ERR"} · {l.provider_slug ?? "—"}
              </span>
              <span className="text-muted-foreground">{new Date(l.ts).toLocaleString("pt-BR")}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{l.model ?? "—"}</span>
              <span>{l.latency_ms}ms · {l.est_tokens ?? 0} tk</span>
            </div>
            {l.error ? <p className="mt-1 truncate text-[11px] text-destructive/80">{l.error}</p> : null}
          </li>
        ))}
        {(data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Sem registros.</p>}
      </ul>
    </div>
  );
}
