import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type ProgressEvent = { at?: string; stage?: string; message?: string };
type DesignAsset = { id: string; url?: string | null; label?: string | null; page?: number };
type Reference = { source?: string; url?: string; title?: string };
type ArtDirection = {
  concept?: string;
  palette?: string[];
  typography?: string;
  layout?: string;
  pages?: { page?: number; label?: string; prompt?: string }[];
};
type DesignJob = {
  status?: string;
  stage?: string;
  kind?: string;
  niche?: string | null;
  client_ref?: string | null;
  brief?: string;
  refs?: Reference[];
  art_direction?: ArtDirection | null;
};

interface DesignerLiveWorkspaceProps {
  job: DesignJob | null | undefined;
  assets: DesignAsset[];
  progress: ProgressEvent[];
  runnerOnline: boolean;
}

const ACTIVE = new Set(["queued", "running", "review"]);
const STAGES = [
  { ids: ["queued", "briefing"], label: "Pedido" },
  { ids: ["researching", "references"], label: "Pesquisa" },
  { ids: ["art_direction", "awaiting_review", "resumed"], label: "Direção" },
  { ids: ["producing", "produced"], label: "Criação" },
  { ids: ["completed", "partial"], label: "Entrega" },
];

function stagePosition(stage: string) {
  const index = STAGES.findIndex((item) => item.ids.includes(stage));
  return index < 0 ? 0 : index;
}

export function DesignerLiveWorkspace({ job, assets, progress, runnerOnline }: DesignerLiveWorkspaceProps) {
  const [expanded, setExpanded] = useState(false);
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
  const stage = String(job?.stage ?? latest?.stage ?? "queued");
  const currentStage = stagePosition(stage);
  const active = ACTIVE.has(String(job?.status));
  const currentAsset = assets[assetIndex] ?? assets.at(-1);
  const references = Array.isArray(job?.refs) ? job.refs : [];
  const direction = job?.art_direction;

  const workspace = useMemo(() => {
    if (currentAsset?.url) {
      return (
        <div className="relative flex h-full min-h-0 items-center justify-center overflow-hidden bg-background p-3 sm:p-5">
          <img
            src={currentAsset.url}
            alt={currentAsset.label ?? "Peça criada pelo Nexus Designer"}
            className="max-h-full max-w-full object-contain"
          />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 border-t border-border bg-card/95 px-3 py-2">
            <p className="truncate text-[11px] text-muted-foreground">
              {currentAsset.label ?? `Peça ${currentAsset.page ?? assetIndex + 1}`}
            </p>
            {assets.length > 1 ? (
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  disabled={assetIndex === 0}
                  onClick={() => setAssetIndex((value) => Math.max(0, value - 1))}
                  aria-label="Peça anterior"
                >
                  <ChevronLeft />
                </Button>
                <span className="min-w-10 text-center text-[10px] text-muted-foreground">{assetIndex + 1}/{assets.length}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  disabled={assetIndex >= assets.length - 1}
                  onClick={() => setAssetIndex((value) => Math.min(assets.length - 1, value + 1))}
                  aria-label="Próxima peça"
                >
                  <ChevronRight />
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      );
    }

    if (stage === "art_direction" || stage === "awaiting_review" || direction) {
      return (
        <div className="h-full min-h-0 overflow-y-auto bg-background p-4 sm:p-6">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary/15 text-primary">
                <Palette className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold">{direction?.concept ?? "Construindo a direção de arte"}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{job?.brief}</p>
              </div>
            </div>
            {direction?.palette?.length ? (
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {direction.palette.slice(0, 8).map((color) => (
                  <div key={color} className="overflow-hidden rounded border border-border bg-card">
                    <span className="block h-12" style={{ backgroundColor: color }} />
                    <span className="block px-2 py-1.5 font-mono text-[10px] text-muted-foreground">{color}</span>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="border-l-2 border-primary pl-3">
                <p className="text-[10px] uppercase text-muted-foreground">Tipografia</p>
                <p className="mt-1 text-sm">{direction?.typography ?? "Em definição"}</p>
              </div>
              <div className="border-l-2 border-primary pl-3">
                <p className="text-[10px] uppercase text-muted-foreground">Composição</p>
                <p className="mt-1 text-sm">{direction?.layout ?? "Em definição"}</p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (references.length > 0 || stage === "researching" || stage === "references") {
      return (
        <div className="h-full min-h-0 overflow-y-auto bg-background p-3 sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-medium">
            <Search className="size-4 text-primary" /> Pesquisa aberta
            {active ? <Loader2 className="ml-auto size-3 animate-spin text-primary" /> : null}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {references.slice(0, 12).map((reference, index) => (
              <a
                key={`${reference.url ?? "ref"}-${index}`}
                href={reference.url}
                target="_blank"
                rel="noreferrer noopener"
                className="group min-w-0 border border-border bg-card p-3 transition-colors hover:border-primary/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-medium">{reference.source ?? "Referência"}</p>
                  <ExternalLink className="size-3 shrink-0 text-muted-foreground group-hover:text-primary" />
                </div>
                <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">{reference.title ?? reference.url}</p>
              </a>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="grid h-full min-h-0 place-items-center bg-background p-6 text-center">
        <div className="max-w-sm">
          <span className="mx-auto grid size-12 place-items-center rounded-md border border-primary/40 bg-primary/10 text-primary">
            {active ? <Activity className="size-5 animate-pulse" /> : <Sparkles className="size-5" />}
          </span>
          <p className="mt-3 text-sm font-medium">Runner do Designer {runnerOnline ? "online" : "offline"}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {latest?.message ?? "Aguardando o próximo pedido da fila."}
          </p>
        </div>
      </div>
    );
  }, [active, assetIndex, assets.length, currentAsset, direction, job?.brief, latest?.message, references, stage]);

  return (
    <section
      className={expanded ? "fixed inset-0 z-[80] flex min-h-0 flex-col bg-background" : "overflow-hidden border border-border bg-card"}
      aria-label="Executor ao vivo do Nexus Designer"
    >
      <header className="flex min-h-12 items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${runnerOnline ? "nx-pulse-dot bg-success text-success" : "bg-destructive"}`} />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">Runner do Designer · {runnerOnline ? "online" : "offline"}</p>
            <p className="truncate text-[10px] text-muted-foreground">{latest?.message ?? "Aguardando pedido"}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8 shrink-0"
          onClick={() => setExpanded((value) => !value)}
          aria-label={expanded ? "Fechar tela cheia" : "Abrir tela cheia"}
          title={expanded ? "Fechar tela cheia" : "Abrir tela cheia"}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Button>
      </header>

      <div className="grid grid-cols-5 border-b border-border bg-background/60">
        {STAGES.map((item, index) => {
          const done = index < currentStage || String(job?.status) === "completed";
          const current = index === currentStage;
          return (
            <div key={item.label} className={`flex min-w-0 items-center justify-center gap-1 border-b-2 px-1 py-2 text-[9px] ${current ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>
              {done ? <Check className="size-2.5 shrink-0" /> : current && active ? <Loader2 className="size-2.5 shrink-0 animate-spin" /> : null}
              <span className="truncate">{item.label}</span>
            </div>
          );
        })}
      </div>

      <div className={expanded ? "min-h-0 flex-1" : "h-[min(64dvh,620px)] min-h-[360px]"}>
        {workspace}
      </div>
    </section>
  );
}