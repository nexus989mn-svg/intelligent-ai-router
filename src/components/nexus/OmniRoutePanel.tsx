// Atalho para a interface web do OmniRoute. Abre em aba nova (o OmniRoute bloqueia ser
// embutido em outra página e o login dele quebra dentro de iframe). A chave nunca vem pra cá.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, Power, Route as RouteIcon } from "lucide-react";
import { aiOmniPanel, aiWakeOmniRoute } from "@/lib/nexus/ai.functions";
import { Panel, StatusDot } from "./ui-kit";

export function OmniRoutePanel() {
  const getPanel = useServerFn(aiOmniPanel);
  const wake = useServerFn(aiWakeOmniRoute);
  const q = useQuery({ queryKey: ["omni-panel"], queryFn: () => getPanel(), staleTime: 60_000 });
  const w = useMutation({ mutationFn: () => wake() });
  const d = q.data;

  const open = () => {
    if (!d?.url) return;
    // Abre já no clique (senão o navegador bloqueia) e acorda o servidor em paralelo.
    window.open(d.url, "_blank", "noopener");
    w.mutate();
  };

  const tone: "info" | "warn" | "ok" | "default" = !d
    ? "info"
    : !d.url
      ? "warn"
      : w.data?.awake
        ? "ok"
        : "default";

  return (
    <div className="space-y-4">
      <Panel title="Painel do OmniRoute" icon={RouteIcon}>
        {q.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : !d?.url ? (
          <div className="space-y-2 text-xs text-muted-foreground">
            <p className="flex items-center gap-2 text-foreground">
              <StatusDot tone="warn" /> OmniRoute ainda não configurado
            </p>
            {d?.localhost ? (
              <p>
                O endereço em <code>NEXUS_AI_BASE_URL</code> é local (localhost). Use o endereço
                público do servidor.
              </p>
            ) : (
              <p>
                Falta em Lovable → Cloud → Secrets:{" "}
                <b className="text-foreground">
                  {(d?.missing ?? []).join(", ") || "NEXUS_AI_BASE_URL"}
                </b>
                .
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={open}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_0_24px_-6px_var(--color-primary)]"
              >
                <ExternalLink className="size-4" />
                Abrir painel do OmniRoute
              </button>
              <button
                onClick={() => w.mutate()}
                disabled={w.isPending}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-4 py-3 text-xs hover:bg-white/5 disabled:opacity-50"
              >
                {w.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Power className="size-3.5" />
                )}
                Acordar
              </button>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <StatusDot tone={tone} pulse={w.isPending} />
                {w.isPending
                  ? "chamando o servidor…"
                  : w.data
                    ? w.data.awake
                      ? `no ar (${w.data.ms} ms)`
                      : "acordando — se a página não abrir, espere uns segundos e tente de novo"
                    : "abre em uma aba nova"}
              </span>
            </div>
            <p className="break-all font-mono text-[11px] text-muted-foreground">{d.url}</p>
            <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              <li>Entre com a senha do próprio painel do OmniRoute (a Nexus não guarda).</li>
              <li>
                Conecte lá os provedores. Depois, em{" "}
                <b className="text-foreground">Modelos e especialidades → Modelos</b>, toque em
                "Buscar modelos" para eles aparecerem na Nexus.
              </li>
              <li>A chave da API do OmniRoute fica só no servidor; ela não aparece aqui.</li>
            </ul>
          </div>
        )}
      </Panel>
    </div>
  );
}
