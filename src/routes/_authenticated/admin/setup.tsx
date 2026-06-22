import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListProviders, adminTestAllProviders } from "@/lib/nexus/admin.functions";
import { StatusBadge } from "@/components/nexus/StatusBadge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/setup")({
  component: SetupPage,
});

function SetupPage() {
  const list = useServerFn(adminListProviders);
  const { data, refetch } = useQuery({ queryKey: ["setup-providers"], queryFn: () => list() });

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
      <h1 className="font-display text-2xl font-semibold">Configuração inicial</h1>
      <p className="text-sm text-muted-foreground">
        As chaves de API ficam armazenadas de forma segura no backend. Para alterar uma chave,
        use a área de Segredos do projeto.
      </p>

      <button
        disabled={m.isPending}
        onClick={() => m.mutate()}
        className="mt-4 w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {m.isPending ? "Validando todas as chaves…" : "Validar e ativar todos os provedores"}
      </button>

      <ul className="mt-5 space-y-2">
        {(data ?? []).map((p: any) => (
          <li key={p.id} className="nx-card flex items-center justify-between p-3">
            <div>
              <p className="text-sm font-medium">{p.name}</p>
              <p className="font-mono text-[11px] text-muted-foreground">{p.secret_name}</p>
            </div>
            <StatusBadge status={p.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}
