import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Logo } from "@/components/nexus/Logo";
import { NexoMascot, type NexoState } from "@/components/nexus/NexoMascot";
import { NexusCosmos } from "@/components/nexus/NexusCosmos";
import { NexusCore3D } from "@/components/nexus/NexusCore3D";
import { supabase } from "@/integrations/supabase/client";
import { publicGetStatus } from "@/lib/nexus/public.functions";
import {
  Activity,
  Calendar,
  Globe,
  LogOut,
  MessageSquareText,
  Radio,
  Server,
  Settings as SettingsIcon,
  Timer,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nexus IA — Central Operacional" },
      {
        name: "description",
        content: "Central operacional da Nexus IA.",
      },
      { property: "og:title", content: "Nexus IA — Central Operacional" },
      {
        property: "og:description",
        content: "Central operacional da Nexus IA.",
      },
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
  if (s < 60) return `${Math.max(0, s)}s atrás`;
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
  return {
    date: now ? now.toLocaleDateString("pt-BR") : "--/--/----",
    time: now ? now.toLocaleTimeString("pt-BR", { hour12: false }) : "--:--:--",
    tz: now ? Intl.DateTimeFormat().resolvedOptions().timeZone : "",
  };
}

/** V39: o relógio é o único pedaço que muda a cada segundo; antes, a página inteira era redesenhada junto. */
function LiveClock() {
  const clock = useLiveClock();
  return (
    <div className="min-w-0">
      <p className="nx-eyebrow">Agora</p>
      <p className="mt-0.5 font-display text-3xl font-semibold tabular-nums">{clock.time}</p>
      <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
        <Calendar className="size-[14px] text-primary" strokeWidth={1.75} />
        {clock.date}
        <span className="opacity-40">·</span>
        <Globe className="size-[14px] text-primary" strokeWidth={1.75} />
        <span className="truncate">{clock.tz}</span>
      </p>
    </div>
  );
}

function Splash() {
  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-background nx-splash-fade"
      style={{ animationDelay: "1.1s" }}
    >
      <div className="flex flex-col items-center gap-4">
        <NexoMascot size={132} state="thinking" />
        <p className="font-display text-2xl font-semibold">
          <span className="nx-gold-text">Nexus</span> IA
        </p>
        <div className="h-[2px] w-40 overflow-hidden rounded-full bg-border">
          <div className="h-full w-1/2 bg-primary nx-load" />
        </div>
      </div>
    </div>
  );
}

function Home() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [bootDone, setBootDone] = useState(false);

  const navigate = useNavigate();
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    supabase.auth.getUser().then(async ({ data }) => {
      setUserEmail(data.user?.email ?? null);
      if (data.user) {
        const { data: r } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", data.user.id);
        const admin = !!r?.some((x) => x.role === "admin");
        setIsAdmin(admin);
        // Logado: a Nexus abre direto no chat (a Central Operacional é a tela de quem está fora).
        if (admin) {
          navigate({ to: "/nexus" });
          return;
        }
      }
      setTimeout(() => setBootDone(true), reduce ? 0 : 1500);
    });
  }, [navigate]);

  const getStatus = useServerFn(publicGetStatus);
  const { data: status } = useQuery({
    queryKey: ["public-status"],
    queryFn: () => getStatus(),
    refetchInterval: 10_000,
  });

  const online = status?.online ?? false;
  const recent = status?.lastActivity
    ? Date.now() - new Date(status.lastActivity).getTime() < 20_000
    : false;
  const mood: NexoState = status && !online ? "error" : recent ? "working" : "idle";

  return (
    <>
      {!bootDone && <Splash />}
      <div className="fixed inset-0 z-0 overflow-hidden">
        <NexusCosmos
          className="absolute inset-0 h-full w-full opacity-50"
          cx={0.5}
          cy={0.3}
          intensity={0.45}
        />
        <NexusCore3D
          className="absolute inset-x-0 top-0 h-[62vh] w-full lg:hidden"
          pulseKey={status?.totalRequests}
          intensity={1}
          zoom={1.35}
        />
        <NexusCore3D
          className="absolute inset-0 hidden h-full w-full lg:block"
          pulseKey={status?.totalRequests}
          intensity={1}
          offsetX={-0.95}
          offsetY={0.05}
          zoom={1.1}
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_25%,oklch(0.11_0.004_250/0.8)_100%)]" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-5 md:max-w-3xl lg:max-w-6xl lg:px-10">
        <header className="flex items-center justify-between gap-3">
          <Logo />
          <nav className="flex items-center gap-2" aria-label="Principal">
            {userEmail ? (
              <>
                {isAdmin ? (
                  <>
                    <Link
                      to="/nexus"
                      className="hidden items-center gap-1.5 rounded-md border border-primary/30 px-3 py-1.5 text-xs font-medium hover:bg-primary/10 sm:inline-flex"
                    >
                      <MessageSquareText className="size-[14px] text-primary" strokeWidth={1.75} />
                      Conversar
                    </Link>
                    <Link
                      to="/admin"
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/40 px-3 py-1.5 text-xs font-medium hover:bg-accent/10"
                    >
                      <SettingsIcon className="size-[14px]" strokeWidth={1.75} />
                      Admin
                    </Link>
                  </>
                ) : null}
                <button
                  onClick={async () => {
                    await supabase.auth.signOut();
                    setUserEmail(null);
                    setIsAdmin(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <LogOut className="size-[14px]" strokeWidth={1.75} />
                  Sair
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                Entrar
              </Link>
            )}
          </nav>
        </header>

        <main className="mt-6 grid flex-1 gap-6 lg:mt-10 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-12">
          {/* Herói */}
          <section className="nx-rise flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="relative">
              <div className="absolute inset-0 -z-10 rounded-full bg-primary/10 blur-3xl" />
              <NexoMascot size={168} state={mood} className="lg:hidden" />
              <NexoMascot size={240} state={mood} className="hidden lg:block" />
            </div>
            <p className="nx-eyebrow mt-3">Central operacional</p>
            <h1 className="mt-2 font-display text-4xl font-bold leading-[1.05] md:text-5xl lg:text-6xl">
              <span className="nx-gold-text">Nexus</span> IA
            </h1>
            <div
              className={`mt-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
                !status
                  ? "border-border text-muted-foreground"
                  : online
                    ? "border-[oklch(0.72_0.17_145/0.4)] text-[oklch(0.82_0.15_145)]"
                    : "border-destructive/40 text-destructive"
              }`}
              role="status"
            >
              <span
                className={`relative size-2 rounded-full ${!status ? "bg-muted-foreground" : online ? "bg-[oklch(0.72_0.17_145)] nx-pulse-dot text-[oklch(0.72_0.17_145)]" : "bg-destructive"}`}
              />
              {status ? (online ? "Operacional" : "Sem provedores ativos") : "Verificando…"}
            </div>
          </section>

          {/* Painel */}
          <section className="nx-rise space-y-3" style={{ animationDelay: "120ms" }}>
            <div className="nx-glass nx-hud p-4">
              <div className="flex items-center justify-between gap-3">
                <LiveClock />
                <div className="text-right">
                  <p className="nx-eyebrow">Última atividade</p>
                  <p className="mt-1 font-mono text-xs text-[var(--color-cyan)]">
                    {timeAgo(status?.lastActivity ?? null)}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Stat icon={Radio} label="Status" value={online ? "Operacional" : "Offline"} />
              <Stat icon={Server} label="Provedor ativo" value={status?.currentProvider ?? "—"} />
              <Stat
                icon={Activity}
                label="Online"
                value={`${status?.activeCount ?? 0}/${status?.totalProviders ?? 0}`}
              />
              <Stat
                icon={Timer}
                label="Requisições"
                value={(status?.totalRequests ?? 0).toLocaleString("pt-BR")}
              />
            </div>

            <div className="nx-stripe h-1.5 rounded-full opacity-70" aria-hidden="true" />
          </section>
        </main>

        <footer className="mt-10 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground lg:text-left">
          Nexus IA · gateway de provedores para n8n
        </footer>
      </div>
    </>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Radio }) {
  return (
    <div className="nx-glass p-3">
      <p className="flex items-center gap-1.5 nx-eyebrow">
        <Icon className="size-[12px] text-primary" strokeWidth={2} />
        {label}
      </p>
      <p className="mt-1.5 truncate font-display text-base font-semibold">{value}</p>
    </div>
  );
}
