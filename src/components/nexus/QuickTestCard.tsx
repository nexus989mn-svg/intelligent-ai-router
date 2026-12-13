// Teste rápido da fila principal (somente admin).
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FlaskConical, Send } from "lucide-react";
import { publicRunTest } from "@/lib/nexus/public.functions";

export function QuickTestCard({ onDone }: { onDone?: () => void }) {
  const runTest = useServerFn(publicRunTest);
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState<string | null>(null);
  const [meta, setMeta] = useState<string | null>(null);
  const test = useMutation({
    mutationFn: (p: string) => runTest({ data: { prompt: p } }),
    onSuccess: (res: any) => {
      if (res?.ok) {
        setResponse(res.text);
        setMeta(`${res.provider_name} · ${res.latency_ms}ms · ${res.attempts} tentativa(s)`);
        onDone?.();
      } else {
        setResponse(null);
        toast.error(res?.error ?? "Falha");
      }
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="nx-glass p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <FlaskConical className="size-4 text-primary" /> Teste rápido da fila
      </p>
      <label htmlFor="nx-quick-test" className="sr-only">
        Mensagem de teste
      </label>
      <textarea
        id="nx-quick-test"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value.slice(0, 1000))}
        rows={3}
        placeholder="Digite uma mensagem para testar a fila…"
        className="mt-3 w-full resize-none rounded-md bg-input/60 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground/60 focus:bg-input focus-visible:ring-1 focus-visible:ring-primary"
      />
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">{prompt.length}/1000</p>
        <button
          disabled={!prompt.trim() || test.isPending}
          onClick={() => test.mutate(prompt.trim())}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          <Send className="size-[16px]" strokeWidth={2} />
          {test.isPending ? "Enviando…" : "Enviar"}
        </button>
      </div>
      {response ? (
        <div className="mt-4 rounded-md border border-border bg-background/50 p-3 text-sm">
          <p className="whitespace-pre-wrap leading-relaxed">{response}</p>
          {meta ? <p className="mt-2 font-mono text-[11px] text-muted-foreground">{meta}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
