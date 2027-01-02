// Agente de video: manda o roteiro, escolhe o estilo; ele quebra em cenas, gera cada uma no Kaggle HD
// e junta tudo num video so. Roda no GitHub Actions (ver nexus-videoagent.yml).
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Clapperboard, Loader2, RefreshCw, Upload, X } from "lucide-react";
import { videoAgentCreate, videoAgentList } from "@/lib/nexus/video-agent.functions";

const STYLES: { slug: string; name: string; line: string }[] = [
  { slug: "anime", name: "Anime / Mangá (JP)", line: "Traço de anime japonês, cores vivas, ação shonen." },
  { slug: "manhwa", name: "Manhwa (Coreano)", line: "Webtoon coreano: sombreado suave, rostos limpos." },
  { slug: "ghibli", name: "Ghibli", line: "Aquarela, cenários naturais, luz nostálgica." },
  { slug: "comic", name: "Herói (Marvel/DC estilo)", line: "HQ ocidental: contorno forte, poses heroicas. Só o estilo, sem personagem com direitos." },
  { slug: "cinematic", name: "Cinema (realista)", line: "Filme realista, luz dramática, cor de cinema." },
  { slug: "3d", name: "3D (Pixar estilo)", line: "Render 3D estilizado, personagens carismáticos." },
];
const STAGE: Record<string, string> = {
  "na fila": "na fila do GitHub",
  roteirizando: "a IA está dividindo o roteiro em cenas",
  "gerando cena": "gerando as cenas no Kaggle",
  montando: "juntando as cenas",
  enviando: "enviando o vídeo",
  pronto: "pronto",
  falhou: "falhou",
};

function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 0) return "agora";
  return s < 60 ? `há ${s}s` : `há ${Math.round(s / 60)}min`;
}

export function VideoAgentPanel() {
  const list = useServerFn(videoAgentList);
  const create = useServerFn(videoAgentCreate);
  const q = useQuery({ queryKey: ["nexus-video-agent"], queryFn: () => list(), refetchInterval: 15_000 });
  const [style, setStyle] = useState("anime");
  const [roteiro, setRoteiro] = useState("");
  const [seconds, setSeconds] = useState(24);
  const [model, setModel] = useState<"ltx" | "cog">("ltx");
  const [refUrl, setRefUrl] = useState<string | null>(null);
  const [smooth, setSmooth] = useState(true);
  const [upscale, setUpscale] = useState(false);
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
        data: { style: style as any, roteiro, seconds, model, referenceUrl: refUrl ?? undefined, smooth, upscale },
      }),
    onSuccess: () => {
      toast.success("Vídeo pedido. O Kaggle HD precisa estar ligado — leva uns minutos.");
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
          <Clapperboard className="size-5 text-primary" /> Agente de vídeo
        </h2>
        <p className="text-sm text-muted-foreground">
          Escreva o roteiro: o agente divide em cenas (mantendo o mesmo personagem e cenário), gera cada
          cena no Kaggle HD e junta tudo num vídeo só. Na GPU grátis a qualidade é bruta — serve pra
          rascunho/ideia; depois dá pra plugar um motor pago.
        </p>
        {q.data && !(q.data as any).ready ? (
          <p className="rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300">
            Falta o segredo GITHUB_FILM_TOKEN na Nexus (token do GitHub com permissão de Actions). Veja o
            LEIA-ME.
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
            rows={5}
            placeholder="Ex.: Um guerreiro acorda numa cidade em ruínas, encontra uma garota perdida, juntos enfrentam um monstro gigante e escapam no fim."
            className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
          />
        </label>
        {/* Referência de personagem (opcional) → vira o 1º frame de cada cena */}
        <div className="rounded-md border border-border/60 p-3">
          <span className="text-xs text-muted-foreground">
            Referência do personagem (opcional) — vira o 1º frame e mantém o personagem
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
        </div>

        {/* Truques de qualidade */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSmooth((v) => !v)}
            className={`rounded-md px-3 py-1 text-xs font-medium ${smooth ? "bg-primary text-primary-foreground" : "bg-input/70 text-muted-foreground"}`}
          >
            {smooth ? "✓ " : ""}Suavizar movimento (24fps)
          </button>
          <button
            onClick={() => setUpscale((v) => !v)}
            className={`rounded-md px-3 py-1 text-xs font-medium ${upscale ? "bg-primary text-primary-foreground" : "bg-input/70 text-muted-foreground"}`}
          >
            {upscale ? "✓ " : ""}Dobrar resolução (mais lento)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Motor de vídeo:</span>
          {(["ltx", "cog"] as const).map((mm) => (
            <button
              key={mm}
              onClick={() => setModel(mm)}
              className={`rounded-md px-3 py-1 text-xs font-medium ${model === mm ? "bg-primary text-primary-foreground" : "bg-input/70 text-muted-foreground"}`}
            >
              {mm === "ltx" ? "LTX-Video (rápido)" : "CogVideoX (mais lento)"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-sm">
          <span className="text-xs text-muted-foreground">Duração</span>
          <input
            type="range"
            min={8}
            max={60}
            step={4}
            value={seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
            className="flex-1"
          />
          <span className="w-12 text-right">{seconds}s</span>
        </label>
        <button
          disabled={roteiro.trim().length < 5 || createM.isPending}
          onClick={() => createM.mutate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {createM.isPending ? <Loader2 className="size-4 animate-spin" /> : <Clapperboard className="size-4" />}
          Fazer vídeo
        </button>
      </div>

      <div className="flex items-center justify-between">
        <p className="nx-eyebrow">Seus vídeos</p>
        <button onClick={() => q.refetch()} aria-label="Atualizar" className="text-muted-foreground">
          <RefreshCw className="size-4" />
        </button>
      </div>
      {!rows.length ? <p className="text-sm text-muted-foreground">Nenhum vídeo ainda.</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((r) => (
          <article key={r.id} className="nx-glass space-y-2 p-3">
            <p className="line-clamp-2 text-sm">{r.prompt}</p>
            <p className="text-xs text-muted-foreground">
              {STYLES.find((s) => s.slug === r.meta?.style)?.name ?? r.meta?.style} · {r.meta?.seconds}s
            </p>
            {r.status === "failed" ? (
              <p className="text-xs text-red-400">falhou: {r.error ?? ""}</p>
            ) : r.status === "succeeded" ? (
              <p className="text-xs text-emerald-400">pronto</p>
            ) : (
              <p className="text-xs text-amber-300">
                ⏳ {STAGE[r.meta?.stage] ?? r.meta?.stage ?? "na fila"}
                {r.meta?.total ? ` · cena ${r.meta?.attempt ?? 0} de ${r.meta.total}` : ""}
                {r.meta?.stage_at ? ` · atualizado ${ago(r.meta.stage_at)}` : ""}
              </p>
            )}
            {r.output_url ? (
              <video src={r.output_url} controls playsInline className="w-full rounded-md" />
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
