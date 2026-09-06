import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Cpu, Loader2, Play, RefreshCw, Radio, ShieldCheck, Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ExecutorTasksPanel } from "./ExecutorTasksPanel";
import {
  executorHealth, getExecutorTask, listExecutorTasks, processExecutorQueue,
} from "@/lib/executor/executor.functions";

const ACTIVE = ["queued", "starting", "running", "waiting"];

/**
 * Módulo Executor — agora com motor interno do Nexus (sem VPS/VNC).
 * Este espaço mostra a sessão ao vivo do executor interno: passo atual,
 * URL visitada, logs em tempo real e evidências coletadas do site.
 */
export function ExecutorPanel() {
  const qc = useQueryClient();
  const fetchTasks = useServerFn(listExecutorTasks);
  const fetchDetail = useServerFn(getExecutorTask);
  const fetchHealth = useServerFn(executorHealth);
  const runQueue = useServerFn(processExecutorQueue);
  const [selected, setSelected] = useState<string | null>(null);
  const [frameIdx, setFrameIdx] = useState<number | null>(null);

  const health = useQuery({ queryKey: ["executor-health"], queryFn: () => fetchHealth({}), refetchInterval: 30_000 });
  const recent = useQuery({
    queryKey: ["executor-live-tasks"],
    queryFn: () => fetchTasks({ data: { limit: 10 } }),
    refetchInterval: 6000,
  });

  const liveId = useMemo(() => {
    const rows = recent.data ?? [];
    return selected ?? rows.find((t) => ACTIVE.includes(t.status as string))?.id ?? rows[0]?.id ?? null;
  }, [recent.data, selected]);

  const detail = useQuery({
    queryKey: ["executor-live-detail", liveId],
    queryFn: () => fetchDetail({ data: { id: liveId! } }),
    enabled: !!liveId,
    refetchInterval: liveId ? 3000 : false,
  });

  useEffect(() => { setFrameIdx(null); }, [liveId]);

  useEffect(() => {

    const ch = supabase
      .channel("executor-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "executor_tasks" }, () => {
        qc.invalidateQueries({ queryKey: ["executor-live-tasks"] });
        qc.invalidateQueries({ queryKey: ["executor-live-detail"] });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "executor_logs" }, () => {
        qc.invalidateQueries({ queryKey: ["executor-live-detail"] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const process = useMutation({
    mutationFn: () => runQueue({}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["executor-live-tasks"] });
      qc.invalidateQueries({ queryKey: ["executor-tasks"] });
    },
  });

  const task = detail.data?.task as Record<string, unknown> | undefined;
  const logs = detail.data?.logs ?? [];
  const shots = (detail.data?.screenshots ?? []) as { id: string; label: string | null; url: string | null; created_at: string }[];
  const frames = shots.filter((s) => !!s.url);
  
  const activeFrame = frames.length ? frames[Math.min(frameIdx ?? frames.length - 1, frames.length - 1)] : null;
  const evidence = (task?.evidence ?? null) as Record<string, unknown> | null;
  const engineInternal = (health.data as { engine?: string } | undefined)?.engine === "internal";


  return (
    <div className="space-y-3">
      {/* Estado do motor */}
      <div className="nx-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">
              <Cpu className="size-4" />
            </span>
            <div>
              <p className="text-sm font-medium">Executor Nexus</p>
              <p className="text-xs text-muted-foreground">
                {engineInternal ? "Motor interno ativo — nenhuma máquina externa necessária" : "Runner externo configurado"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-1 text-xs text-emerald-300">
              <ShieldCheck className="size-3" /> pronto
            </span>
            <button
              type="button"
              onClick={() => process.mutate()}
              disabled={process.isPending}
              className="flex items-center gap-1 rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground disabled:opacity-60"
            >
              {process.isPending ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
              Processar fila
            </button>
          </div>
        </div>
      </div>

      {/* Sessão ao vivo (interna) */}
      <div className="nx-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <div className="flex items-center gap-2 text-sm">
            <Radio className={`size-4 ${ACTIVE.includes(String(task?.status)) ? "animate-pulse text-primary" : "text-muted-foreground"}`} />
            Sessão ao vivo
          </div>
          <button
            type="button"
            onClick={() => { recent.refetch(); detail.refetch(); }}
            className="rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className="inline size-3" /> Atualizar
          </button>
        </div>

        {!liveId ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            Nenhuma execução ainda. Crie uma tarefa abaixo e o executor roda aqui mesmo.
          </div>
        ) : (
          <div className="space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-primary/15 px-2 py-1 text-primary">{String(task?.action ?? "")}</span>
              <span className="rounded bg-muted px-2 py-1 text-muted-foreground">{String(task?.status ?? "")}</span>
              {typeof task?.current_action === "string" && task.current_action ? (
                <span className="text-muted-foreground">{task.current_action}</span>
              ) : null}
            </div>

            {typeof task?.url === "string" ? (
              <a
                href={task.url}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-center gap-1 truncate text-xs text-primary underline-offset-2 hover:underline"
              >
                <Link2 className="size-3 shrink-0" /> {task.url}
              </a>
            ) : null}

            {/* Tela de reprodução — quadros reais capturados durante a execução */}
            <div className="overflow-hidden rounded-lg border border-border bg-black/60">
              <div className="flex items-center justify-between border-b border-border/60 px-2 py-1 text-[11px] text-muted-foreground">
                <span>Tela do executor</span>
                <span>{frames.length ? `quadro ${(frameIdx ?? frames.length - 1) + 1}/${frames.length}` : "aguardando"}</span>
              </div>
              {activeFrame?.url ? (
                <a href={activeFrame.url} target="_blank" rel="noreferrer noopener">
                  <img
                    src={activeFrame.url}
                    alt={activeFrame.label ?? "tela capturada"}
                    className="max-h-72 w-full object-contain"
                    loading="lazy"
                  />
                </a>
              ) : (
                <div className="grid h-40 place-items-center text-xs text-muted-foreground">
                  {ACTIVE.includes(String(task?.status)) ? "Capturando a tela do site…" : "Nenhuma tela capturada nesta execução."}
                </div>
              )}
              {frames.length > 1 ? (
                <div className="flex gap-1 overflow-x-auto border-t border-border/60 p-1">
                  {frames.map((f, i) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFrameIdx(i)}
                      className={`shrink-0 rounded border px-1 py-0.5 text-[10px] ${
                        i === (frameIdx ?? frames.length - 1) ? "border-primary text-primary" : "border-border text-muted-foreground"
                      }`}
                    >
                      {f.label ?? `#${i + 1}`}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>


            {/* Passos / logs */}
            <div className="max-h-56 overflow-y-auto rounded-lg bg-background/60 p-2 font-mono text-[11px] leading-relaxed">
              {logs.length === 0 ? (
                <p className="text-muted-foreground">Aguardando primeiros passos…</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="flex gap-2">
                    <span className="shrink-0 text-muted-foreground">
                      {new Date(l.created_at as string).toLocaleTimeString("pt-BR", { hour12: false })}
                    </span>
                    <span className={l.level === "error" ? "text-destructive" : l.level === "warn" ? "text-amber-300" : "text-foreground"}>
                      {l.message}
                    </span>
                  </div>
                ))
              )}
            </div>

            {/* Evidências */}
            {evidence ? (
              <div className="rounded-lg border border-border p-2 text-xs">
                <p className="mb-1 flex items-center gap-1 font-medium">
                  <Activity className="size-3 text-primary" /> Evidência coletada
                </p>
                {Array.isArray(evidence.slots) && evidence.slots.length ? (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {(evidence.slots as string[]).slice(0, 40).map((s) => (
                      <span key={s} className="rounded bg-primary/15 px-1.5 py-0.5 text-primary">{s}</span>
                    ))}
                  </div>
                ) : null}
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-[10px] text-muted-foreground">
                  {JSON.stringify(evidence, null, 2).slice(0, 4000)}
                </pre>
              </div>
            ) : null}

            {/* Selecionar outra execução */}
            {(recent.data ?? []).length > 1 ? (
              <div className="flex gap-1 overflow-x-auto pb-1">
                {(recent.data ?? []).slice(0, 8).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelected(t.id)}
                    className={`shrink-0 rounded border px-2 py-1 text-[11px] ${
                      t.id === liveId ? "border-primary text-primary" : "border-border text-muted-foreground"
                    }`}
                  >
                    {String(t.action)} · {String(t.status)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <ExecutorTasksPanel />
    </div>
  );
}
