// Painel de recursos: por área, o que funciona, o que travou, o motivo e o que fazer.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AudioLines,
  Box,
  Film,
  ImageIcon,
  Languages,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { aiResources } from "@/lib/nexus/ai.functions";

const ICON: Record<string, any> = {
  texto: Languages,
  audio: AudioLines,
  imagem: ImageIcon,
  video: Film,
  "3d": Box,
};

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  ok: {
    label: "Funcionando",
    cls: "border-[oklch(0.74_0.17_150/0.4)] text-[oklch(0.82_0.15_150)]",
    dot: "bg-[oklch(0.74_0.17_150)]",
  },
  sem_uso: {
    label: "Sem uso",
    cls: "border-white/15 text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  travado: {
    label: "Travado",
    cls: "border-destructive/40 text-destructive",
    dot: "bg-destructive",
  },
  bloqueado: {
    label: "Bloqueado",
    cls: "border-[var(--color-warning)]/40 text-[var(--color-warning)]",
    dot: "bg-[var(--color-warning)]",
  },
};

function when(ts: string | null) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ResourcesPanel() {
  const fn = useServerFn(aiResources);
  const q = useQuery({ queryKey: ["ai-resources"], queryFn: () => fn(), staleTime: 30_000 });
  const [area, setArea] = useState<string>("3d");
  if (q.isLoading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Verificando cada recurso…
      </p>
    );
  if (q.error)
    return <p className="text-sm text-destructive">{String((q.error as Error).message)}</p>;
  const d = q.data!;
  const cur = d.areas.find((a) => a.area === area) ?? d.areas[0]!;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {d.areas.map((a) => {
          const Icon = ICON[a.area] ?? Box;
          const active = a.area === cur.area;
          return (
            <button
              key={a.area}
              onClick={() => setArea(a.area)}
              className={`nx-card flex flex-col items-start gap-1 p-3 text-left transition ${active ? "border-primary/60 bg-primary/10" : "hover:border-white/20"}`}
            >
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="size-3.5" strokeWidth={1.75} /> {a.label}
              </span>
              <span className="font-display text-xl font-semibold">
                <span className={a.ok ? "text-[oklch(0.82_0.15_150)]" : "text-destructive"}>
                  {a.ok}
                </span>
                <span className="text-sm text-muted-foreground"> / {a.total} funcionando</span>
              </span>
            </button>
          );
        })}
      </div>

      {cur.area === "texto" && d.securityRoute && (
        <p className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <ShieldCheck className="size-4 text-primary" />
          Security Lab usando <b>{d.securityRoute.model}</b> ({d.securityRoute.provider}) como
          principal.
        </p>
      )}

      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Últimos 7 dias. Funcionando primeiro, travados e bloqueados no fim.
        </p>
        <button
          onClick={() => q.refetch()}
          className="inline-flex items-center gap-1 text-xs text-primary"
          disabled={q.isFetching}
        >
          <RefreshCw className={`size-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      <ul className="space-y-2">
        {cur.items.length === 0 && (
          <li className="nx-card p-4 text-sm text-muted-foreground">Nada cadastrado nesta área.</li>
        )}
        {cur.items.map((it, i) => {
          const s = STATUS[it.status] ?? STATUS.sem_uso!;
          return (
            <li key={`${it.provider}|${it.model}|${i}`} className="nx-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <span className={`size-2 shrink-0 rounded-full ${s.dot}`} />
                    <span className="truncate">{it.name}</span>
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                    {it.provider} · {it.model}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] ${s.cls}`}>
                  {s.label}
                </span>
              </div>
              {(it.ok > 0 || it.fail > 0) && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {it.ok} ok · {it.fail} falha(s)
                  {it.lastTs ? ` · último uso ${when(it.lastTs)}` : ""}
                </p>
              )}
              {it.note && <p className="mt-1 text-[11px] text-primary">{it.note}</p>}
              {it.reason && it.status !== "ok" && (
                <div className="mt-2 rounded-lg bg-black/25 px-2.5 py-2 text-[11.5px]">
                  <p>
                    <b>Motivo:</b> {it.reason}
                  </p>
                  {it.action && (
                    <p className="mt-0.5 text-muted-foreground">
                      <b className="text-foreground">O que fazer:</b> {it.action}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
