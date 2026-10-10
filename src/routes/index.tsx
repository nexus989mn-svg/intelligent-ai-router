import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Logo } from "@/components/nexus/Logo";
import { supabase } from "@/integrations/supabase/client";
import { publicGetStatus, publicRunTest } from "@/lib/nexus/public.functions";
import { toast } from "sonner";
import { Calendar, Globe, Send, LogOut, Settings as SettingsIcon } from "lucide-react";

const NX_ICON = "size-[18px] text-primary opacity-90 shrink-0";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nexus IA — Central Operacional" },
      { name: "description", content: "Gateway inteligente de IA para n8n." },
      { property: "og:title", content: "Nexus IA — Central Operacional" },
      { property: "og:description", content: "Gateway inteligente, Executor e Designer para fluxos n8n." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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

function useLiveClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const tz = now ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
  return {
    date: now ? now.toLocaleDateString("pt-BR") : "--/--/----",
    time: now ? now.toLocaleTimeString("pt-BR", { hour12: false }) : "--:--:--",
    tz,
  };
}

function Splash() {
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-background nx-splash-fade" style={{ animationDelay: "0.9s" }}>
      <div className="flex flex-col items-center gap-5">
        <div className="relative">
          <div className="absolute -inset-3 rounded-full border border-primary/30 nx-spin-slow" />
          <Logo size={56} showText={false} />
        </div>
        <p className="font-display text-xl font-semibold">Nexus<span className="text-primary"> IA</span></p>
        <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">carregando</p>
      </div>
    </div>
  );
}

function Home() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [bootDone, setBootDone] = useState(false);
  const clock = useLiveClock();

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      setUserEmail(data.user?.email ?? null);
      if (data.user) {
        const { data: r } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
        setIsAdmin(!!r?.some((x) => x.role === "admin"));
      }
      setTimeout(() => setBootDone(true), 1400);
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
    <>
      {!bootDone && <Splash />}
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-5">
        <header className="flex items-center justify-between gap-3">
          <Logo />
          <div className="flex items-center gap-2">
            {userEmail ? (
              <>
                {isAdmin ? (
                  <Link to="/admin" className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent/10">
                    <SettingsIcon className="size-[14px]" strokeWidth={1.75} />
                    Admin
                  </Link>
                ) : null}
                <button
                  onClick={async () => { await supabase.auth.signOut(); setUserEmail(null); setIsAdmin(false); }}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                  aria-label="Sair"
                >
                  <LogOut className="size-[14px]" strokeWidth={1.75} />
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

        <section className="mt-5 nx-card p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Agora</p>
              <p className="mt-0.5 font-display text-2xl font-semibold tabular-nums">{clock.time}</p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                <Calendar className={NX_ICON} strokeWidth={1.75} />
                <span>{clock.date}</span>
                <span className="opacity-50">·</span>
                <Globe className={NX_ICON} strokeWidth={1.75} />
                <span className="truncate">{clock.tz}</span>
              </p>
            </div>
            <div className={`relative size-3 shrink-0 rounded-full ${online ? "bg-[oklch(0.72_0.17_145)] nx-pulse-dot text-[oklch(0.72_0.17_145)]" : "bg-destructive"}`} />
          </div>
        </section>

        <section className="mt-3 grid grid-cols-2 gap-3">
          <Stat label="Status" value={online ? "Operacional" : "Offline"} />
          <Stat label="Provedor ativo" value={status?.currentProvider ?? "—"} />
          <Stat label="Online" value={`${status?.activeCount ?? 0}/${status?.totalProviders ?? 0}`} />
          <Stat label="Requisições" value={(status?.totalRequests ?? 0).toLocaleString("pt-BR")} />
        </section>

        <section className="mt-3">
          <p className="text-[11px] text-muted-foreground">Última atividade: {timeAgo(status?.lastActivity ?? null)}</p>
        </section>

        <section className="mt-5">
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
              <p className="text-[11px] text-muted-foreground">{prompt.length}/1000</p>
              <button
                disabled={!prompt.trim() || test.isPending || !online}
                onClick={() => test.mutate(prompt.trim())}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition disabled:opacity-50"
              >
                <Send className="size-[16px]" strokeWidth={2} />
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
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="nx-card p-3">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-display text-base font-semibold">{value}</p>
    </div>
  );
}
