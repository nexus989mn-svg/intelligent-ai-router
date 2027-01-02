// Agente de imagem: roteiro + estilo (+ referência de personagem) → quebra em cenas e gera cada imagem
// no Kaggle (notebook 1) com o mesmo personagem (IP-Adapter). Roda no GitHub Actions (nexus-imageagent.yml).
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Images, Loader2, RefreshCw, Upload, X } from "lucide-react";
import { imageAgentCreate, imageAgentList } from "@/lib/nexus/image-agent.functions";

const STYLES: { slug: string; name: string; line: string }[] = [
  { slug: "anime", name: "Anime / Mangá (JP)", line: "Traço de anime japonês, cores vivas." },
  { slug: "manhwa", name: "Manhwa (Coreano)", line: "Webtoon coreano: sombreado suave, rostos limpos." },
  { slug: "ghibli", name: "Ghibli", line: "Aquarela, cenários naturais, luz nostálgica." },
  { slug: "comic", name: "Herói (Marvel/DC estilo)", line: "HQ ocidental: contorno forte, poses heroicas. Só o estilo." },
  { slug: "cinematic", name: "Cinema (realista)", line: "Fotorrealista, luz dramática, cor de cinema." },
  { slug: "3d", name: "3D (Pixar estilo)", line: "Render 3D estilizado, personagens carismáticos." },
];
const STAGE: Record<string, string> = {
  "na fila": "na fila do GitHub",
  roteirizando: "a IA está dividindo o roteiro em cenas",
  "gerando cena": "gerando no Kaggle",
  pronto: "pronto",
  falhou: "falhou",
};

function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 0) return "agora";
  return s < 60 ? `há ${s}s` : `há ${Math.round(s / 60)}min`;
}

export function ImageAgentPanel() {
  const list = useServerFn(imageAgentList);
  const create = useServerFn(imageAgentCreate);
  const q = useQuery({ queryKey: ["nexus-image-agent"], queryFn: () => list(), refetchInterval: 12_000 });
  const [style, setStyle] = useState("anime");
  const [roteiro, setRoteiro] = useState("");
  const [count, setCount] = useState(4);
  const [model, setModel] = useState<"sdxl" | "real" | "flux">("sdxl");
  const [refUrl, setRefUrl] = useState<string | null>(null);
  const [scale, setScale] = useState(0.65);
  const chosen = STYLES.find((s) => s.slug === style);

  function onFile(file?: File) {
    if (!file) return;
    if (file.size > 6_000_000) {
      toast.error("Imagem muito grande (máx ~6MB). Usa uma foto menor.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setRefUrl(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  const createM = useMutation({
    mutationFn: () =>
      create({
        data: {
          style: style as any,
          roteiro,
          count,
          model,
          referenceUrl: refUrl ?? undefined,
          scale,
        },
      }),
    onSuccess: () => {
      toast.success("Imagens pedidas. O Kaggle precisa estar ligado — leva alguns minutos.");
      setRoteiro("");
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const rows = ((q.data as any)?.rows ?? []) as any[];

  return (
    <div className="space-y-4">
      <div className="nx-glass space-y-3 p-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Images className="size-5 text-primary" /> Agente de imagem
        </h2>
        <p className="text-sm text-muted-foreground">
          Escreve o roteiro: o agente divide em cenas (mesmo personagem e cenário) e gera uma imagem por
          cena no Kaggle. Com uma referência de personagem, ele copia o personagem (IP-Adapter).
        </p>
        {q.data && !(q.data as any).ready ? (
          <p className="rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300">
            Falta o segredo GITHUB_FILM_TOKEN na Nexus (token do GitHub com permissão de Actions).
          </p>
        ) : null}
        <label className="block">
          <span className="text-xs text-muted-foreground">Estilo (skill)</span>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
          >
            {STYLES.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
          {chosen ? <span className="mt-1 block text-xs text-muted-foreground">{chosen.line}</span> : null}
        </label>
        <label className="block">
          <span className="text-xs text-muted-foreground">Roteiro</span>
          <textarea
            value={roteiro}
            onChange={(e) => setRoteiro(e.target.value)}
            rows={4}
            placeholder="Ex.: Um guerreiro numa cidade em ruínas, encontra uma garota, enfrentam um monstro e escapam."
            className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
          />
        </label>

        {/* Referência de personagem (opcional) */}
        <div className="rounded-md border border-border/60 p-3">
          <span className="text-xs text-muted-foreground">
            Referência do personagem (opcional) — ele copia o personagem da imagem
          </span>
          {refUrl ? (
            <div className="mt-2 flex items-center gap-3">
              <img src={refUrl} alt="referência" className="size-16 rounded-md object-cover" />
              <button
                onClick={() => setRefUrl(null)}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground"
              >
                <X className="size-3" /> remover
              </button>
            </div>
          ) : (
            <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-input/70 px-3 py-2 text-xs">
              <Upload className="size-4" /> Enviar imagem
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          )}
          {refUrl ? (
            <label className="mt-3 block">
              <span className="text-xs text-muted-foreground">
                Força da cópia do personagem: {scale.toFixed(2)}
              </span>
              <input
                type="range"
                min={0.3}
                max={1}
                step={0.05}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="mt-1 w-full"
              />
              <span className="text-xs text-muted-foreground">
                Mais alto = mais fiel ao personagem; mais baixo = mais liberdade na cena.
              </span>
            </label>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Modelo:</span>
          {(["sdxl", "real", "flux"] as const).map((mm) => (
            <button
              key={mm}
              onClick={() => setModel(mm)}
              className={`rounded-md px-3 py-1 text-xs font-medium ${model === mm ? "bg-primary text-primary-foreground" : "bg-input/70 text-muted-foreground"}`}
            >
              {mm === "sdxl" ? "SDXL (rápido)" : mm === "real" ? "RealVisXL (realista)" : "FLUX (qualidade)"}
            </button>
          ))}
          {refUrl && model === "flux" ? (
            <span className="w-full text-xs text-amber-300">
              Com referência, o FLUX cai pro RealVisXL (só o SDXL copia personagem).
            </span>
          ) : null}
        </div>
        <label className="flex items-center gap-3 text-sm">
          <span className="text-xs text-muted-foreground">Nº de imagens</span>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="flex-1"
          />
          <span className="w-8 text-right">{count}</span>
        </label>
        <button
          disabled={roteiro.trim().length < 5 || createM.isPending}
          onClick={() => createM.mutate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {createM.isPending ? <Loader2 className="size-4 animate-spin" /> : <Images className="size-4" />}
          Gerar imagens
        </button>
      </div>

      <div className="flex items-center justify-between">
        <p className="nx-eyebrow">Seus pedidos</p>
        <button onClick={() => q.refetch()} aria-label="Atualizar" className="text-muted-foreground">
          <RefreshCw className="size-4" />
        </button>
      </div>
      {!rows.length ? <p className="text-sm text-muted-foreground">Nenhum pedido ainda.</p> : null}
      <div className="space-y-3">
        {rows.map((r) => {
          const imgs = Array.isArray(r.meta?.images) ? r.meta.images : [];
          return (
            <article key={r.id} className="nx-glass space-y-2 p-3">
              <p className="line-clamp-2 text-sm">{r.prompt}</p>
              <p className="text-xs text-muted-foreground">
                {STYLES.find((s) => s.slug === r.meta?.style)?.name ?? r.meta?.style}
              </p>
              {r.status === "failed" ? (
                <p className="text-xs text-red-400">falhou: {r.error ?? ""}</p>
              ) : r.status === "succeeded" ? (
                <p className="text-xs text-emerald-400">pronto · {imgs.length} imagem(ns)</p>
              ) : (
                <p className="text-xs text-amber-300">
                  ⏳ {STAGE[r.meta?.stage] ?? r.meta?.stage ?? "na fila"}
                  {r.meta?.total ? ` · cena ${r.meta?.attempt ?? 0} de ${r.meta.total}` : ""}
                  {imgs.length ? ` · ${imgs.length} prontas` : ""}
                  {r.meta?.stage_at ? ` · atualizado ${ago(r.meta.stage_at)}` : ""}
                </p>
              )}
              {imgs.length ? (
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {imgs.map((u: string, i: number) => (
                    <a key={i} href={u} target="_blank" rel="noreferrer">
                      <img src={u} alt={`cena ${i + 1}`} className="w-full rounded-md object-cover" />
                    </a>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
