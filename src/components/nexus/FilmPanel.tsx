// Filmes em código: escolhe estilo e tema; o GitHub Actions desenha o filme quadro a quadro e devolve o MP4.
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Clapperboard, Loader2, RefreshCw } from "lucide-react";
import { filmCreate, filmList } from "@/lib/nexus/film.functions";
import styles from "@/lib/nexus/film-styles.json";

type Style = { slug: string; name: string; category: string; line: string };
const STAGE: Record<string, string> = {
  "na fila": "na fila do GitHub",
  começando: "preparando a máquina",
  escrevendo: "a IA está escrevendo o filme",
  testando: "testando os quadros",
  renderizando: "renderizando o vídeo",
  enviando: "enviando o vídeo",
  pronto: "pronto",
};

export function FilmPanel() {
  const list = useServerFn(filmList);
  const create = useServerFn(filmCreate);
  const q = useQuery({ queryKey: ["nexus-films"], queryFn: () => list(), refetchInterval: 15_000 });
  const all = styles as Style[];
  const [style, setStyle] = useState(all.find((s) => s.slug === "swiss-motion")?.slug ?? all[0]!.slug);
  const [topic, setTopic] = useState("");
  const [seconds, setSeconds] = useState(30);
  const groups = useMemo(() => {
    const m = new Map<string, Style[]>();
    for (const s of all) m.set(s.category, [...(m.get(s.category) ?? []), s]);
    return [...m.entries()];
  }, [all]);
  const chosen = all.find((s) => s.slug === style);
  const createM = useMutation({
    mutationFn: () => create({ data: { style, topic, seconds } }),
    onSuccess: () => {
      toast.success("Filme pedido. Leva uns 10 a 20 minutos.");
      setTopic("");
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const rows = ((q.data as any)?.rows ?? []) as any[];

  return (
    <div className="space-y-4">
      <div className="nx-glass space-y-3 p-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Clapperboard className="size-5 text-primary" /> Filmes em código
        </h2>
        <p className="text-sm text-muted-foreground">
          A IA escreve o filme no estilo escolhido e uma máquina do GitHub desenha quadro a quadro. Sem
          áudio. Gasta bastante token: use quando precisar.
        </p>
        {q.data && !(q.data as any).ready ? (
          <p className="rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300">
            Falta o segredo GITHUB_FILM_TOKEN na Nexus (token do GitHub com permissão de Actions). Veja o
            LEIA-ME.
          </p>
        ) : null}
        <label className="block">
          <span className="text-xs text-muted-foreground">Estilo</span>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
          >
            {groups.map(([cat, items]) => (
              <optgroup key={cat} label={cat}>
                {items.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {chosen ? <span className="mt-1 block text-xs text-muted-foreground">{chosen.line}</span> : null}
        </label>
        <label className="block">
          <span className="text-xs text-muted-foreground">Tema do filme</span>
          <textarea
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            rows={3}
            placeholder="Ex.: apresentação da TW Design Studio, landing pages cinematográficas"
            className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
          />
        </label>
        <label className="flex items-center gap-3 text-sm">
          <span className="text-xs text-muted-foreground">Duração</span>
          <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
            className="flex-1"
          />
          <span className="w-12 text-right">{seconds}s</span>
        </label>
        <button
          disabled={topic.trim().length < 5 || createM.isPending}
          onClick={() => createM.mutate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {createM.isPending ? <Loader2 className="size-4 animate-spin" /> : <Clapperboard className="size-4" />}
          Fazer filme
        </button>
      </div>

      <div className="flex items-center justify-between">
        <p className="nx-eyebrow">Seus filmes</p>
        <button onClick={() => q.refetch()} aria-label="Atualizar" className="text-muted-foreground">
          <RefreshCw className="size-4" />
        </button>
      </div>
      {!rows.length ? <p className="text-sm text-muted-foreground">Nenhum filme ainda.</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((r) => (
          <article key={r.id} className="nx-glass space-y-2 p-3">
            <p className="line-clamp-2 text-sm">{r.prompt}</p>
            <p className="text-xs text-muted-foreground">
              {all.find((s) => s.slug === r.meta?.style)?.name ?? r.meta?.style} · {r.meta?.seconds}s ·{" "}
              {r.status === "failed"
                ? `falhou: ${r.error ?? ""}`
                : r.status === "succeeded"
                  ? "pronto"
                  : (STAGE[r.meta?.stage] ?? r.meta?.stage ?? "na fila") +
                    (r.meta?.attempt > 1 ? ` (tentativa ${r.meta.attempt})` : "")}
            </p>
            {r.output_url ? (
              <video src={r.output_url} controls playsInline className="w-full rounded-md" />
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
