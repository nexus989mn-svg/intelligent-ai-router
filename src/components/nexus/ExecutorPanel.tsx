import { useEffect, useRef, useState } from "react";
import { Activity, Cpu, MemoryStick, HardDrive, Clock3, Wifi, WifiOff, CircleDot, RefreshCw } from "lucide-react";

const EXECUTOR_BASE = "https://instruction-functionality-conditional-secret.trycloudflare.com";
const EXECUTOR_URL = `${EXECUTOR_BASE}/vnc_lite.html?autoconnect=1&reconnect=1&resize=remote`;

/**
 * Executor module — embeds the existing noVNC session of the remote Playwright/Chromium
 * Executor running on the VPS. No new browser/runtime is created here, this is only a
 * viewer + side panel. Architecture left ready for future API-driven control & a shared
 * queue between agents (Atendimento, Designer, Marketing, Freelancer, Operacional,
 * Monitoramento). Currently view-only.
 */
export function ExecutorPanel() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [busy] = useState(false); // placeholder for future queue integration
  const [connectedAt] = useState<Date>(() => new Date());
  const [lastActivity, setLastActivity] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [reloadKey, setReloadKey] = useState(0);

  // Heartbeat clock for "tempo conectado"
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Liveness probe — pings the noVNC host. If the request resolves (even as opaque),
  // we consider the executor reachable. On failure we trigger an automatic reload.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        await fetch(`${EXECUTOR_BASE}/`, { mode: "no-cors", cache: "no-store" });
        if (cancelled) return;
        setOnline(true);
        setLastActivity(new Date());
      } catch {
        if (cancelled) return;
        setOnline(false);
        // auto reconnect
        setReloadKey((k) => k + 1);
      }
    };
    check();
    const id = setInterval(check, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const uptime = formatDuration(now.getTime() - connectedAt.getTime());

  return (
    <div className="space-y-3">
      {/* Side panel — stacked on top on mobile, side-by-side on larger screens */}
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
        {/* Live view */}
        <div className="nx-card overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <CircleDot
                className={`size-[12px] ${online ? "text-emerald-400" : "text-destructive"}`}
                strokeWidth={2.5}
              />
              <span>Sessão ao vivo</span>
            </p>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px]"
              aria-label="Reconectar"
            >
              <RefreshCw className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              Reconectar
            </button>
          </div>
          <div className="relative aspect-[16/10] w-full bg-black md:aspect-auto md:h-[70vh]">
            <iframe
              key={reloadKey}
              ref={iframeRef}
              src={EXECUTOR_URL}
              title="Executor — sessão remota"
              className="absolute inset-0 size-full border-0"
              allow="clipboard-read; clipboard-write; fullscreen"
            />
          </div>
        </div>

        {/* Side panel */}
        <aside className="space-y-3">
          <PanelGroup title="Status">
            <Row
              icon={online ? Wifi : WifiOff}
              label={online === null ? "Verificando…" : online ? "Online" : "Offline"}
              tone={online ? "ok" : online === false ? "err" : "muted"}
            />
          </PanelGroup>

          <PanelGroup title="Executor">
            <Row
              icon={CircleDot}
              label={busy ? "Ocupado" : "Livre"}
              tone={busy ? "warn" : "ok"}
            />
          </PanelGroup>

          <PanelGroup title="Monitoramento">
            <Row icon={Cpu} label="CPU" value="—" />
            <Row icon={MemoryStick} label="RAM" value="—" />
            <Row icon={HardDrive} label="Swap" value="—" />
            <p className="px-1 pt-1 text-[10px] text-muted-foreground">
              Métricas detalhadas via API (em preparação).
            </p>
          </PanelGroup>

          <PanelGroup title="Atividade">
            <Row icon={Activity} label="Última atividade" value={lastActivity.toLocaleTimeString("pt-BR", { hour12: false })} />
            <Row icon={Clock3} label="Tempo conectado" value={uptime} />
            <Row icon={Clock3} label="Última conexão" value={connectedAt.toLocaleTimeString("pt-BR", { hour12: false })} />
          </PanelGroup>
        </aside>
      </div>
    </div>
  );
}

function PanelGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="nx-card p-3">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{title}</p>
      <div className="mt-2 space-y-1.5">{children}</div>
    </div>
  );
}

function Row({
  icon: Icon, label, value, tone = "muted",
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number | string }>;
  label: string;
  value?: string;
  tone?: "ok" | "warn" | "err" | "muted";
}) {
  const toneCls =
    tone === "ok" ? "text-emerald-400"
    : tone === "warn" ? "text-amber-400"
    : tone === "err" ? "text-destructive"
    : "text-primary opacity-90";
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="inline-flex items-center gap-2 truncate">
        <Icon className={`size-[14px] shrink-0 ${toneCls}`} strokeWidth={1.75} />
        <span className="truncate">{label}</span>
      </span>
      {value !== undefined && <span className="font-mono text-[11px] text-muted-foreground">{value}</span>}
    </div>
  );
}

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}
