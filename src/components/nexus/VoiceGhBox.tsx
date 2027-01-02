// Voz clonada em português com o OmniVoice pt-BR (roda numa máquina do GitHub, sem GPU). Demora alguns minutos.
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Languages, Loader2 } from "lucide-react";
import { voiceGhCreate, voiceGhList, voicePrepAll } from "@/lib/nexus/film.functions";

const STAGE: Record<string, string> = {
  "na fila": "na fila do GitHub",
  começando: "preparando a máquina",
  "baixando a voz": "lendo a amostra",
  "limpando a amostra": "tirando música e ruído da amostra",
  "carregando o modelo": "carregando o modelo",
  "gerando a fala": "gerando a fala",
  enviando: "enviando",
};

export function VoiceGhBox({ voiceId, text }: { voiceId: string; text: string }) {
  const create = useServerFn(voiceGhCreate);
  const list = useServerFn(voiceGhList);
  const q = useQuery({ queryKey: ["voice-gh"], queryFn: () => list(), refetchInterval: 10_000 });
  const [engine, setEngine] = useState<"base" | "pt">("base");
  const [refText, setRefText] = useState("");
  const [clean, setClean] = useState(true);
  const m = useMutation({
    mutationFn: () => create({ data: { voiceId, text, language: "pt", engine, refText, clean } }),
    onSuccess: () => {
      toast.success("Pedido enviado. Leva alguns minutos.");
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const allRows = ((q.data as any)?.rows ?? []) as any[];
  // Aqui mostra só os recentes (últimas 24h) + os que ainda estão rodando.
  // O histórico completo fica na aba Jobs, então não fica acumulando pra sempre.
  const DAY = 24 * 3600 * 1000;
  const rows = allRows.filter((r) => {
    const running = r.status !== "succeeded" && r.status !== "failed";
    const t = new Date(r.created_at ?? 0).getTime();
    return running || Date.now() - t < DAY;
  });
  const prepAll = useServerFn(voicePrepAll);
  const prepM = useMutation({
    mutationFn: () => prepAll(),
    onSuccess: (r: any) => toast.success(r.started ? `Limpando ${r.started} voz(es) em segundo plano` : "Todas as vozes já foram conferidas"),
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <div className="mt-3 space-y-2 rounded-md border border-border p-3">
      <p className="text-xs text-muted-foreground">
        <b className="text-foreground">Clone mais fiel (OmniVoice):</b> roda numa máquina do GitHub, por isso leva
        alguns minutos.
      </p>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {(
          [
            ["base", "Original: timbre mais fiel"],
            ["pt", "pt-BR: pronúncia melhor"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={engine === id}
            onClick={() => setEngine(id)}
            className={`rounded-full border px-2.5 py-1 ${engine === id ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} />
        Tirar música e ruído da amostra antes de clonar
      </label>
      <label className="block text-[11px] text-muted-foreground">
        O que é falado nos primeiros 10 segundos da amostra (opcional, ajuda a copiar a voz)
        <textarea
          value={refText}
          onChange={(e) => setRefText(e.target.value)}
          rows={2}
          maxLength={600}
          className="mt-1 w-full rounded-md bg-input/70 px-2 py-1.5 text-xs text-foreground outline-none"
        />
      </label>
      {q.data && !(q.data as any).ready ? (
        <p className="text-[11px] text-amber-300">Falta o segredo GITHUB_FILM_TOKEN na Nexus (o mesmo dos filmes).</p>
      ) : null}
      <button
        onClick={() => m.mutate()}
        disabled={!voiceId || !text.trim() || m.isPending}
        className="inline-flex items-center gap-2 rounded-md border border-primary/50 px-3 py-1.5 text-xs text-primary disabled:opacity-50"
      >
        {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Languages className="size-3.5" />}
        Gerar com OmniVoice
      </button>
      <button
        type="button"
        onClick={() => prepM.mutate()}
        disabled={prepM.isPending}
        className="block text-[11px] text-muted-foreground underline disabled:opacity-50"
      >
        Conferir e limpar todas as vozes (tira música e ruído das amostras)
      </button>
      {rows.map((r) => (
        <div key={r.id} className="space-y-1 border-t border-border/60 pt-2 text-[11px]">
          <p className="line-clamp-1">
            {r.meta?.voice_name ? `${r.meta.voice_name}: ` : ""}
            {r.prompt}
          </p>
          <p className="text-muted-foreground">
            {r.status === "failed"
              ? `falhou: ${r.error ?? ""}`
              : r.status === "succeeded"
                ? `pronto${r.meta?.seconds ? ` em ${r.meta.seconds}s` : ""}`
                : (STAGE[r.meta?.stage] ?? r.meta?.stage ?? "na fila") +
                  (r.meta?.stage === "gerando a fala" && r.meta?.attempt ? ` (frase ${r.meta.attempt})` : "")}
          </p>
          {r.output_url ? <audio src={r.output_url} controls className="w-full" /> : null}
        </div>
      ))}
    </div>
  );
}
