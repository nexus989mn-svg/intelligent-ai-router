import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Logo } from "@/components/nexus/Logo";
import { supabase } from "@/integrations/supabase/client";
import { publicGetStatus, publicRunTest } from "@/lib/nexus/public.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nexus IA — Central Operacional" },
      { name: "description", content: "Gateway inteligente de IA para n8n." },
    ],
  }),
  component: Home,
});

function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s atrás`;
  if (s < 3600) return `${Math.floor(s / 60)}min atrás`;
  if (s < 86400) return `${Math.floor(s / 3600)}h atrás`;
  return new Date(iso).toLocaleString("pt-BR");
}

function Home() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      setUserEmail(data.user?.email ?? null);
      if (data.user) {
        const { data: r } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
        setIsAdmin(!!r?.some((x) => x.role === "admin"));
      }
    });
  }, []);

  const getStatus = useServerFn(publicGetStatus);
  const { data: status, refetch } = useQuery({
    queryKey: ["public-status"],
    queryFn: () => getStatus(),
    refetchInterval: 10_000,
  });

  const runTest = useServerFn(publicRunTest);
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState<string | null>(null);
  const [responseMeta, setResponseMeta] = useState<string | null>(null);

  const test = useMutation({
    mutationFn: (p: string) => runTest({ data: { prompt: p } }),
    onSuccess: (res: any) => {
      if (res?.ok) {
        setResponse(res.text);
        setResponseMeta(`${res.provider_name} · ${res.latency_ms}ms · ${res.attempts} tentativa(s)`);
        refetch();
      } else {
        setResponse(null);
        toast.error(res?.error ?? "Falha");
      }
    },
    onError: (e: any) => toast.error(e.message),
  });

  const online = status?.online ?? false;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-6">
      <header className="flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          {userEmail ? (
            <>
              {isAdmin ? (
                <Link to="/admin" className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent/10">
                  Admin
                </Link>
              ) : null}
              <button
                onClick={async () => { await supabase.auth.signOut(); setUserEmail(null); setIsAdmin(false); }}
                className="rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Sair
              </button>
            </>
          ) : (
            <Link to="/auth" className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
              Entrar
            </Link>
          )}
        </div>
      </header>

      <section className="mt-8">
        <div className="nx-card p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Status do sistema</p>
              <p className="mt-1 font-display text-2xl font-semibold">
                {online ? "Operacional" : "Offline"}
              </p>
            </div>
            <div className={`relative size-3 rounded-full ${online ? "bg-[oklch(0.72_0.17_145)] nx-pulse-dot text-[oklch(0.72_0.17_145)]" : "bg-destructive"}`} />
          </div>
        </div>
      </section>

      <section className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Provedor ativo" value={status?.currentProvider ?? "—"} />
        <Stat label="Provedores online" value={`${status?.activeCount ?? 0}/${status?.totalProviders ?? 0}`} />
        <Stat label="Requisições" value={(status?.totalRequests ?? 0).toLocaleString("pt-BR")} />
        <Stat label="Última atividade" value={timeAgo(status?.lastActivity ?? null)} />
      </section>

      <section className="mt-6">
        <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">Teste rápido</p>
        <div className="nx-card p-4">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Digite uma mensagem para testar a Nexus IA…"
            className="w-full resize-none rounded-md bg-input/60 px-3 py-2 text-sm outline-none ring-0 placeholder:text-muted-foreground/60 focus:bg-input"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[11px] text-muted-foreground">
              {prompt.length}/1000
            </p>
            <button
              disabled={!prompt.trim() || test.isPending || !online}
              onClick={() => test.mutate(prompt.trim())}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition disabled:opacity-50"
            >
              {test.isPending ? "Enviando…" : "Enviar"}
            </button>
          </div>
          {response ? (
            <div className="mt-4 rounded-md border border-border bg-background/40 p-3 text-sm">
              <p className="whitespace-pre-wrap leading-relaxed">{response}</p>
              {responseMeta ? <p className="mt-2 text-[11px] text-muted-foreground">{responseMeta}</p> : null}
            </div>
          ) : null}
        </div>
      </section>

      <footer className="mt-auto pt-10 text-center text-[11px] text-muted-foreground">
        Nexus IA · gateway de provedores para n8n
      </footer>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="nx-card p-4">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-display text-lg font-semibold">{value}</p>
    </div>
  );
}
