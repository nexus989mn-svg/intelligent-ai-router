// Media Queue — painel isolado da 3ª fila (imagem + vídeo).
// Aditivo: não altera Gateway, Project Queue, n8n ou Nexus IA.
import { useState } from "react";
import { CopyCheck } from "./MediaRefsPanel";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Image as ImageIcon,
  Film,
  RefreshCw,
  ListChecks,
  Gauge,
  PlugZap,
  Loader2,
  ClipboardCopy,
  CircleCheck,
  CircleX,
  Clock3,
} from "lucide-react";
import {
  mqGenerate,
  mqListJobs,
  mqMetrics,
  mqRefreshQueue,
  mqRotation,
} from "@/lib/nexus/media/media.functions";

type Tab = "run" | "rotation" | "jobs" | "metrics" | "api";

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "run", label: "Gerar", icon: ImageIcon },
  { id: "rotation", label: "Fila circular", icon: RefreshCw },
  { id: "jobs", label: "Jobs", icon: ListChecks },
  { id: "metrics", label: "Métricas", icon: Gauge },
  { id: "api", label: "API / n8n", icon: PlugZap },
];

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: any;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        {Icon && <Icon className="size-[15px] text-primary" strokeWidth={1.75} />}
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Copy({ value }: { value: string }) {
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(value);
        toast.success("Copiado");
      }}
      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
    >
      <ClipboardCopy className="size-[12px]" strokeWidth={1.75} /> Copiar
    </button>
  );
}

export function MediaQueuePanel() {
  const [tab, setTab] = useState<Tab>("run");
  const [kind, setKind] = useState<"image" | "video">("image");
  const [prompt, setPrompt] = useState("");
  const [seconds, setSeconds] = useState(5);
  const [resolution, setResolution] = useState<"360p" | "720p" | "1080p" | "4k">("720p");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16">("9:16");
  const [result, setResult] = useState<any>(null);
  // Motor: false = fila automática (como antes); true = força a GPU do Kaggle.
  // Imagem usa o provedor "kaggle" (notebook 1); vídeo usa "kaggle-hd" (notebook 2).
  const [useKaggle, setUseKaggle] = useState(false);
  const [kaggleModel, setKaggleModel] = useState<"sdxl" | "real" | "flux">("sdxl");
  const [kaggleVideoModel, setKaggleVideoModel] = useState<"ltx" | "cog">("ltx");

  const generate = useServerFn(mqGenerate);
  const listJobs = useServerFn(mqListJobs);
  const rotation = useServerFn(mqRotation);
  const refreshQueue = useServerFn(mqRefreshQueue);
  const metrics = useServerFn(mqMetrics);

  const rot = useQuery({
    queryKey: ["mq-rotation", "media"],
    queryFn: () => rotation({ data: { queue: "media" } }),
    refetchInterval: 15_000,
  });
  const jobs = useQuery({
    queryKey: ["mq-jobs", "media"],
    queryFn: () => listJobs({ data: { queue: "media" } }),
    refetchInterval: 15_000,
  });
  const mtr = useQuery({ queryKey: ["mq-metrics"], queryFn: () => metrics() });

  const run = useMutation({
    mutationFn: () =>
      generate({
        data: {
          kind,
          prompt,
          seconds: kind === "video" ? seconds : undefined,
          resolution: kind === "video" ? resolution : undefined,
          aspectRatio: kind === "video" ? aspectRatio : undefined,
          provider: useKaggle ? (kind === "video" ? "kaggle-hd" : "kaggle") : undefined,
          forceKey: useKaggle
            ? kind === "video"
              ? `kaggle-hd|${kaggleVideoModel}`
              : `kaggle|${kaggleModel}`
            : undefined,
        },
      }),
    onSuccess: (r: any) => {
      setResult(r);
      if (r.ok) toast.success(`Gerado por ${r.model}`);
      else toast.error(r.error ?? "Falhou");
      jobs.refetch();
      rot.refetch();
      mtr.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  const refresh = useMutation({
    mutationFn: () => refreshQueue({ data: { queue: "media" } }),
    onSuccess: (r: any) => {
      toast.success(`Fila atualizada (+${r.added.length} / -${r.removed.length})`);
      rot.refetch();
    },
  });

  const base = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-2 rounded-md border px-3 py-2 text-xs ${
              tab === t.id
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border text-muted-foreground"
            }`}
          >
            <t.icon className="size-[14px]" strokeWidth={1.75} />
            {t.label}
          </button>
        ))}
      </div>

      {tab === "run" && (
        <>
          <Card title="Gerar mídia (fila circular)" icon={kind === "image" ? ImageIcon : Film}>
            <div className="flex gap-2">
              {(["image", "video"] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setKind(k)}
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                    kind === k ? "border-primary/50 bg-primary/15 text-primary" : "border-border"
                  }`}
                >
                  {k === "image" ? (
                    <ImageIcon className="size-[14px]" />
                  ) : (
                    <Film className="size-[14px]" />
                  )}
                  {k === "image" ? "Imagem" : "Vídeo"}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-muted-foreground">Motor:</span>
              {([
                ["auto", "Automático"],
                ["kaggle", kind === "video" ? "Kaggle HD (minha GPU)" : "Kaggle (minha GPU)"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setUseKaggle(id === "kaggle")}
                  className={`rounded-md border px-3 py-1.5 text-xs ${
                    (id === "kaggle") === useKaggle
                      ? "border-primary/50 bg-primary/15 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
              {useKaggle &&
                kind === "image" &&
                (["sdxl", "real", "flux"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setKaggleModel(m)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] ${
                      kaggleModel === m
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              {useKaggle &&
                kind === "video" &&
                (["ltx", "cog"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setKaggleVideoModel(m)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] ${
                      kaggleVideoModel === m
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {m}
                  </button>
                ))}
            </div>
            {useKaggle && (
              <p className="mt-1 text-[10.5px] text-muted-foreground">
                {kind === "video"
                  ? "Vídeo na 2ª GPU do Kaggle (LTX/CogVideoX). Curto e lento; o notebook precisa estar ligado."
                  : "Imagem na sua GPU do Kaggle. O notebook precisa estar ligado."}
              </p>
            )}
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder={
                kind === "image"
                  ? "Ex: logotipo futurista minimalista em preto e amarelo, alta definição"
                  : "Ex: drone sobrevoando cidade neon à noite, cinematográfico"
              }
              className="mt-3 w-full rounded-md border border-border bg-background p-3 text-sm outline-none focus:border-primary/50"
            />
            {kind === "video" && (
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                <label className="space-y-1">
                  <span>Duração</span>
                  <input
                    type="number"
                    min={3}
                    max={10}
                    value={seconds}
                    onChange={(e) => setSeconds(Number(e.target.value))}
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-sm"
                  />
                </label>
                <label className="space-y-1">
                  <span>Qualidade</span>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as typeof resolution)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-sm"
                  >
                    <option value="360p">360p</option>
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                    <option value="4k">4K</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span>Formato</span>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-sm"
                  >
                    <option value="9:16">Vertical</option>
                    <option value="16:9">Horizontal</option>
                  </select>
                </label>
              </div>
            )}
            <button
              onClick={() => run.mutate()}
              disabled={run.isPending || !prompt.trim()}
              className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {run.isPending ? (
                <Loader2 className="size-[14px] animate-spin" />
              ) : (
                <ImageIcon className="size-[14px]" />
              )}
              {run.isPending ? "Gerando..." : "Gerar"}
            </button>
          </Card>

          {result && (
            <Card title="Resultado" icon={result.ok ? CircleCheck : CircleX}>
              {result.ok ? (
                <div className="flex flex-col gap-3">
                  <p className="text-xs text-muted-foreground">
                    {result.provider} · {result.model} · {result.latencyMs}ms · tentativas{" "}
                    {result.attempts}
                  </p>
                  {result.kind === "image" ? (
                    <img
                      src={result.url}
                      alt="Mídia gerada"
                      className="w-full rounded-md border border-border"
                    />
                  ) : (
                    <video
                      src={result.url}
                      controls
                      className="w-full rounded-md border border-border"
                    />
                  )}
                  {(result.kind === "image" || result.kind === "video") && <CopyCheck url={result.url} kind={result.kind} />}
                  <div className="flex items-center gap-2">
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border border-border px-2 py-1 text-[11px]"
                    >
                      Abrir
                    </a>
                    <Copy value={result.url} />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-destructive">{result.error}</p>
              )}
            </Card>
          )}
        </>
      )}

      {tab === "rotation" && (
        <Card title="Fila circular — imagem e vídeo" icon={RefreshCw}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Total {rot.data?.total ?? 0}</span>
            <span className="text-primary">Disponíveis {rot.data?.available ?? 0}</span>
            <span>Em cooldown {rot.data?.cooling ?? 0}</span>
            <button
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-2 py-1"
            >
              {refresh.isPending ? (
                <Loader2 className="size-[12px] animate-spin" />
              ) : (
                <RefreshCw className="size-[12px]" />
              )}
              Atualizar fila
            </button>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {(rot.data?.items ?? []).map((i: any) => (
              <li key={i.key} className="rounded-md border border-border p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">#{i.position}</span>
                  <span className="font-medium">{i.label}</span>
                  <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[10px] uppercase">
                    {i.kind}
                  </span>
                  {i.active && (
                    <span className="inline-flex items-center gap-1 rounded bg-primary/20 px-1.5 py-0.5 text-[10px] text-primary">
                      <Loader2 className="size-[10px] animate-spin" /> ativo
                    </span>
                  )}
                  <span
                    className={`ml-auto ${i.available ? "text-primary" : "text-muted-foreground"}`}
                  >
                    {i.available ? "disponível" : `cooldown (${i.reason ?? "-"})`}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {i.provider} · {i.model} · rotações {i.rotations}
                  {i.cooldownUntil ? ` · libera ${new Date(i.cooldownUntil).toLocaleString()}` : ""}
                </p>
              </li>
            ))}
            {!rot.data?.items?.length && (
              <li className="text-xs text-muted-foreground">
                Nenhum modelo na fila — clique em “Atualizar fila”.
              </li>
            )}
          </ul>
        </Card>
      )}

      {tab === "jobs" && (
        <Card title="Jobs de mídia" icon={ListChecks}>
          <ul className="flex flex-col gap-2">
            {(jobs.data ?? []).map((j: any) => (
              <li key={j.id} className="rounded-md border border-border p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  {j.status === "succeeded" ? (
                    <CircleCheck className="size-[13px] text-primary" />
                  ) : j.status === "failed" ? (
                    <CircleX className="size-[13px] text-destructive" />
                  ) : (
                    <Clock3 className="size-[13px] text-muted-foreground" />
                  )}
                  <span className="uppercase text-[10px]">{j.kind}</span>
                  <span className="truncate text-muted-foreground">{j.prompt}</span>
                  <span className="ml-auto text-muted-foreground">{j.latency_ms ?? 0}ms</span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {j.provider_slug ?? "-"} · {j.model ?? "-"} · {j.source} ·{" "}
                  {new Date(j.created_at).toLocaleString()}
                </p>
                {j.output_url && (
                  <a
                    href={j.output_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[11px] text-primary underline"
                  >
                    abrir mídia
                  </a>
                )}
                {j.error && <p className="mt-1 text-[11px] text-destructive">{j.error}</p>}
              </li>
            ))}
            {!jobs.data?.length && (
              <li className="text-xs text-muted-foreground">Nenhum job ainda.</li>
            )}
          </ul>
        </Card>
      )}

      {tab === "metrics" && (
        <Card title="Métricas da fila de mídia" icon={Gauge}>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-md border border-border p-2.5">
              Total <span className="block text-lg text-primary">{mtr.data?.total ?? 0}</span>
            </div>
            <div className="rounded-md border border-border p-2.5">
              Sucesso <span className="block text-lg text-primary">{mtr.data?.succeeded ?? 0}</span>
            </div>
            <div className="rounded-md border border-border p-2.5">
              Falhas <span className="block text-lg">{mtr.data?.failed ?? 0}</span>
            </div>
            <div className="rounded-md border border-border p-2.5">
              Latência média <span className="block text-lg">{mtr.data?.avgLatencyMs ?? 0}ms</span>
            </div>
          </div>
          <ul className="mt-3 flex flex-col gap-1.5 text-xs">
            {(mtr.data?.modelStats ?? []).map((s: any) => (
              <li
                key={`${s.kind}-${s.model}`}
                className="flex items-center gap-2 rounded-md border border-border p-2"
              >
                <span className="uppercase text-[10px]">{s.kind}</span>
                <span className="truncate">{s.model}</span>
                <span className="ml-auto text-muted-foreground">
                  {s.successes}/{s.runs} · {s.avgLatencyMs}ms
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "api" && (
        <Card title="Integração n8n (imagem e vídeo)" icon={PlugZap}>
          <p className="text-xs text-muted-foreground">
            Use o nó <strong>HTTP Request</strong> (POST, JSON) com o mesmo token do Gateway (
            <code>NEXUS_GATEWAY_TOKEN</code>). A Nexus identifica o chamador e envia automaticamente
            para a fila de mídia.
          </p>
          <div className="mt-3 flex flex-col gap-3 text-xs">
            {[
              { label: "Imagem", url: `${base}/api/public/v1/images/generations` },
              { label: "Vídeo", url: `${base}/api/public/v1/videos/generations` },
              { label: "Unificado", url: `${base}/api/public/v1/media/generations` },
              { label: "Modelos / status", url: `${base}/api/public/v1/media/models` },
            ].map((r) => (
              <div key={r.label} className="rounded-md border border-border p-2.5">
                <p className="text-[11px] uppercase text-muted-foreground">{r.label}</p>
                <p className="mt-1 break-all font-mono text-[11px]">{r.url}</p>
                <div className="mt-1.5">
                  <Copy value={r.url} />
                </div>
              </div>
            ))}
            <pre className="overflow-x-auto rounded-md border border-border bg-background p-3 font-mono text-[11px]">
              {`POST /api/public/v1/media/generations
Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
{
  "kind": "image",          // image | video | tts | voice_clone
  "prompt": "logo futurista",
  "width": 1024, "height": 1024,
  "resolution": "720p", "aspect_ratio": "9:16"
}`}
            </pre>
          </div>
        </Card>
      )}
    </div>
  );
}
