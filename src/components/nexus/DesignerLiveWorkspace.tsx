import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ExternalLink,
  Maximize2,
  Minimize2,
  MonitorUp,
  RotateCw,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type ProgressEvent = { at?: string; stage?: string; message?: string };
type DesignAsset = { id: string; url?: string | null; label?: string | null; page?: number };
type Reference = { source?: string; url?: string; title?: string };
type DesignJob = {
  status?: string;
  stage?: string;
  kind?: string;
  niche?: string | null;
  client_ref?: string | null;
  brief?: string;
  refs?: Reference[];
  art_direction?: { concept?: string; palette?: string[]; pages?: unknown[] } | null;
};

interface DesignerLiveWorkspaceProps {
  job: DesignJob | null | undefined;
  assets: DesignAsset[];
  progress: ProgressEvent[];
}

const ACTIVE = new Set(["queued", "running", "review"]);

export function DesignerLiveWorkspace({ job, assets, progress }: DesignerLiveWorkspaceProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [assetIndex, setAssetIndex] = useState(0);

  useEffect(() => {
    setAssetIndex(Math.max(0, assets.length - 1));
  }, [assets.length]);

  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded]);

  const latest = progress.at(-1);
  const currentAsset = assets[assetIndex] ?? assets.at(-1);
  const references = Array.isArray(job?.refs) ? job.refs : [];
  const active = ACTIVE.has(String(job?.status));
  const stage = String(job?.stage ?? latest?.stage ?? "ready");
  const sourceLabel = stage.includes("research") || stage === "references"
    ? "Pesquisa de referências"
    : stage.includes("direction") || stage === "awaiting_review"
      ? "Direção de arte"
      : stage.includes("produc")
        ? "Criação da peça"
        : "Nexus Designer";

  const content = useMemo(() => {
    if (currentAsset?.url) {
      return (
        <div className="relative flex h-full min-h-0 items-center justify-center overflow-hidden bg-background p-2">
          <img
            src={currentAsset.url}
            alt={currentAsset.label ?? "Arte em criação"}
            className="max-h-full max-w-full object-contain"
          />
          <span className="absolute bottom-2 left-2 rounded bg-card/90 px-2 py-1 text-[10px] text-muted-foreground">
            {currentAsset.label ?? `Peça ${currentAsset.page ?? assetIndex + 1}`}
          </span>
        </div>
      );
    }

    if (references.length > 0) {
      return (
        <div className="h-full min-h-0 overflow-y-auto bg-background p-3">
          <div className="mb-3 flex items-center gap-2 text-xs font-medium">
            <Search className="size-4 text-primary" /> Referências abertas
          </div>
          <div className="grid grid-cols-2 gap-2">
            {references.slice(0, 8).map((reference, index) => (
              <a
                key={`${reference.url ?? "ref"}-${index}`}
                href={reference.url}
                target="_blank"
                rel="noreferrer noopener"
                className="min-w-0 rounded border border-border bg-card p-2"
              >
                <p className="truncate text-[10px] font-medium">{reference.source ?? "Referência"}</p>
                <p className="mt-1 line-clamp-3 text-[9px] text-muted-foreground">{reference.title ?? reference.url}</p>
                <ExternalLink className="mt-2 size-3 text-primary" />
              </a>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="grid h-full min-h-0 place-items-center bg-background p-5 text-center">
        <div>
          <span className="mx-auto grid size-12 place-items-center rounded-full border border-primary/40 bg-primary/10 text-primary">
            {active ? <Activity className="size-5 animate-pulse" /> : <Sparkles className="size-5" />}
          </span>
          <p className="mt-3 text-sm font-medium">{active ? sourceLabel : "Executor pronto"}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            {latest?.message ?? "O ambiente continuará aberto para o próximo pedido."}
          </p>
        </div>
      </div>
    );
  }, [active, assetIndex, currentAsset, latest?.message, references, sourceLabel]);

  return (
    <div
      ref={shellRef}
      className={expanded ? "fixed inset-0 z-[80] flex flex-col bg-background p-2 sm:p-4" : "space-y-2"}
      role="region"
      aria-label="Tela ao vivo do Nexus Designer"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${active ? "nx-pulse-dot bg-success text-success" : "bg-muted-foreground"}`} />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">Ambiente ao vivo · Moto G84</p>
            <p className="truncate text-[10px] text-muted-foreground">{sourceLabel} · {landscape ? "horizontal" : "vertical"}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => setLandscape((value) => !value)}
            aria-label="Virar tela"
            title="Virar tela"
          >
            <RotateCw />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => setExpanded((value) => !value)}
            aria-label={expanded ? "Fechar tela cheia" : "Expandir tela"}
            title={expanded ? "Fechar tela cheia" : "Expandir tela"}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </div>

      <div className={`flex min-h-0 w-full items-center justify-center ${expanded ? "flex-1" : ""}`}>
        <div
          className={`relative overflow-hidden rounded-[1.4rem] border-4 border-foreground/80 bg-card shadow-2xl transition-[width,height] duration-300 ${
            expanded
              ? landscape
                ? "h-auto w-[min(96vw,calc(92vh*2.222))] aspect-[20/9]"
                : "h-[min(92vh,915px)] w-auto max-w-[96vw] aspect-[9/20]"
              : landscape
                ? "w-full aspect-[20/9]"
                : "w-full max-w-[412px] aspect-[9/20]"
          }`}
        >
          <div className="grid h-full min-h-0 grid-rows-[28px_34px_minmax(0,1fr)_34px]">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center bg-card px-3 text-[9px] text-muted-foreground">
              <span>{new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
              <span className="h-3 w-16 rounded-full bg-foreground/80" />
              <span className="text-right">5G · 100%</span>
            </div>
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-y border-border bg-card px-2">
              <MonitorUp className="size-3.5 shrink-0 text-primary" />
              <span className="truncate rounded bg-background px-2 py-1 text-[9px] text-muted-foreground">
                nexus.design/{job?.client_ref ?? "workspace"}
              </span>
              <span className={`size-2 rounded-full ${active ? "bg-success" : "bg-muted-foreground"}`} />
            </div>
            {content}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border bg-card px-3">
              <p className="truncate text-[9px] text-muted-foreground">{latest?.message ?? "Ambiente aberto"}</p>
              {assets.length > 1 ? (
                <div className="flex gap-1">
                  {assets.slice(0, 6).map((asset, index) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setAssetIndex(index)}
                      aria-label={`Abrir peça ${index + 1}`}
                      className={`size-2 rounded-full ${index === assetIndex ? "bg-primary" : "bg-muted"}`}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
