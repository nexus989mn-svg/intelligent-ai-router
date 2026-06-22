import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  adminListProviders, adminToggleProvider, adminTestProvider,
  adminReorderProvider, adminDeleteProvider,
} from "@/lib/nexus/admin.functions";
import { StatusBadge } from "@/components/nexus/StatusBadge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/providers")({
  component: ProvidersPage,
});

function ProvidersPage() {
  const list = useServerFn(adminListProviders);
  const { data, refetch } = useQuery({ queryKey: ["admin-providers"], queryFn: () => list() });

  const toggle = useServerFn(adminToggleProvider);
  const test = useServerFn(adminTestProvider);
  const reorder = useServerFn(adminReorderProvider);
  const del = useServerFn(adminDeleteProvider);

  const mToggle = useMutation({ mutationFn: (v: { id: string; enabled: boolean }) => toggle({ data: v }), onSuccess: () => refetch() });
  const mTest = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r: any) => { r.ok ? toast.success("Ativo") : toast.error(r.message); refetch(); },
  });
  const mMove = useMutation({
    mutationFn: (v: { id: string; direction: "up" | "down" }) => reorder({ data: v }),
    onSuccess: () => refetch(),
  });
  const mDel = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Removido"); refetch(); },
  });

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Provedores</h1>
      <p className="text-sm text-muted-foreground">Gerencie ativação, fila e estado.</p>

      <ul className="mt-4 space-y-2">
        {(data ?? []).map((p: any) => (
          <li key={p.id} className="nx-card p-3">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">{p.secret_name} · fila #{p.queue_position}</p>
              </div>
              <StatusBadge status={p.status} />
            </div>
            {p.last_error ? (
              <p className="mt-2 truncate text-[11px] text-destructive/90">⚠ {p.last_error}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button onClick={() => mToggle.mutate({ id: p.id, enabled: !p.enabled })}
                className={`rounded-md px-2.5 py-1 text-xs ${p.enabled ? "bg-primary text-primary-foreground" : "border border-border"}`}>
                {p.enabled ? "Ativo" : "Inativo"}
              </button>
              <button onClick={() => mTest.mutate(p.id)} className="rounded-md border border-border px-2.5 py-1 text-xs">Testar</button>
              <button onClick={() => mMove.mutate({ id: p.id, direction: "up" })} className="rounded-md border border-border px-2 py-1 text-xs">↑</button>
              <button onClick={() => mMove.mutate({ id: p.id, direction: "down" })} className="rounded-md border border-border px-2 py-1 text-xs">↓</button>
              <button onClick={() => { if (confirm(`Remover ${p.name}?`)) mDel.mutate(p.id); }}
                className="ml-auto rounded-md px-2.5 py-1 text-xs text-destructive">Remover</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
