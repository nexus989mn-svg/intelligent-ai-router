import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListProviders, adminTestAllProviders } from "@/lib/nexus/admin.functions";
import { StatusBadge } from "@/components/nexus/StatusBadge";
import { toast } from "sonner";
import { useState } from "react";

export const Route = createFileRoute("/_authenticated/admin/setup")({
  component: SetupPage,
});

function SetupPage() {
  const list = useServerFn(adminListProviders);
  const { data, refetch } = useQuery({ queryKey: ["setup-providers"], queryFn: () => list() });
  const [results, setResults] = useState<any[] | null>(null);

  const testAll = useServerFn(adminTestAllProviders);
  const m = useMutation({
    mutationFn: () => testAll(),
    onSuccess: (r: any) => {
      setResults(r.results);
      const ok = r.results.filter((x: any) => x.status === "active").length;
      toast.success(`${ok}/${r.results.length} provedores ativos`);
      refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Configuração inicial</h1>
      <p className="text-sm text-muted-foreground">
        Descobre modelos, identifica os gratuitos, escolhe o melhor e executa um teste real.
      </p>

      <button
        disabled={m.isPending}
        onClick={() => m.mutate()}
        className="mt-4 w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {m.isPending ? "Validando todas as chaves…" : "Validar e ativar todos os provedores"}
      </button>

      {results && (
        <div className="mt-5 space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">Resultados</h2>
          {results.map((r) => (
            <div key={r.slug} className="nx-card p-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{r.name}</p>
                <span className={
                  r.status === "active" ? "text-emerald-400" :
                  r.status === "no_credit" ? "text-orange-400" : "text-red-400"
                }>
                  {r.status === "active" ? (r.is_limited ? "🟡 LIMITADO" : "🟢 ATIVO") :
                   r.status === "no_credit" ? "🟠 SEM CRÉDITO" : "🔴 ERRO"}
                </span>
              </div>
              <p className="mt-1 text-muted-foreground">
                {r.models_total} modelos • {r.models_free} gratuitos • {r.models_paid} pagos
              </p>
              {r.picked_model && (
                <p className="mt-1 font-mono text-[11px] text-primary">
                  ➜ {r.picked_model} {r.latency_ms ? `(${r.latency_ms}ms)` : ""}
                </p>
              )}
              {r.pick_reason && <p className="text-[11px] text-muted-foreground">Motivo: {r.pick_reason}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">{r.message}</p>
            </div>
          ))}
        </div>
      )}

      {!results && (
        <ul className="mt-5 space-y-2">
          {(data ?? []).map((p: any) => (
            <li key={p.id} className="nx-card flex items-center justify-between p-3">
              <div>
                <p className="text-sm font-medium">{p.name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{p.secret_name}</p>
                {p.notes && <p className="text-[11px] text-muted-foreground">{p.notes}</p>}
              </div>
              <StatusBadge status={p.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
