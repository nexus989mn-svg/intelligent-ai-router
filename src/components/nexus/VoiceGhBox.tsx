// Voz clonada em português com o OmniVoice pt-BR (roda numa máquina do GitHub, sem GPU). Demora alguns minutos.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Languages, Loader2 } from "lucide-react";
import { voiceGhCreate, voiceGhList } from "@/lib/nexus/film.functions";

const STAGE: Record<string, string> = {
  "na fila": "na fila do GitHub",
  começando: "preparando a máquina",
  "baixando a voz": "lendo a amostra",
  "carregando o modelo": "carregando o modelo",
  "gerando a fala": "gerando a fala",
  enviando: "enviando",
};

export function VoiceGhBox({ voiceId, text }: { voiceId: string; text: string }) {
  const create = useServerFn(voiceGhCreate);
  const list = useServerFn(voiceGhList);
  const q = useQuery({ queryKey: ["voice-gh"], queryFn: () => list(), refetchInterval: 10_000 });
  const m = useMutation({
    mutationFn: () => create({ data: { voiceId, text, language: "pt" } }),
    onSuccess: () => {
      toast.success("Pedido enviado. Leva alguns minutos.");
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const rows = ((q.data as any)?.rows ?? []) as any[];
  return (
    <div className="mt-3 space-y-2 rounded-md border border-border p-3">
      <p className="text-xs text-muted-foreground">
        <b className="text-foreground">Português mais fiel (OmniVoice pt-BR):</b> clona melhor sotaque e entonação
        brasileiros. Roda numa máquina do GitHub, por isso leva de 2 a 5 minutos.
      </p>
      {q.data && !(q.data as any).ready ? (
        <p className="text-[11px] text-amber-300">Falta o segredo GITHUB_FILM_TOKEN na Nexus (o mesmo dos filmes).</p>
      ) : null}
      <button
        onClick={() => m.mutate()}
        disabled={!voiceId || !text.trim() || m.isPending}
        className="inline-flex items-center gap-2 rounded-md border border-primary/50 px-3 py-1.5 text-xs text-primary disabled:opacity-50"
      >
        {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Languages className="size-3.5" />}
        Gerar em português (OmniVoice)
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
