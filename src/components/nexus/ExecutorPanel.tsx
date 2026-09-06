import { useEffect, useRef, useState } from "react";
import {
  Activity, Cpu, MemoryStick, HardDrive, Clock3, Wifi, WifiOff, CircleDot,
  RefreshCw, Maximize2, X, ZoomIn, ZoomOut, Maximize, Square, RotateCw,
} from "lucide-react";
import { ExecutorTasksPanel } from "./ExecutorTasksPanel";

const EXECUTOR_BASE = "https://nexus900.duckdns.org";
// scale=true é o parâmetro real suportado pelo vnc_lite do noVNC: encaixa o
// framebuffer inteiro dentro do tamanho disponível sem distorcer nem cortar.
const EXECUTOR_URL = `${EXECUTOR_BASE}/vnc_lite.html?autoconnect=true&reconnect=true&scale=true&quality=8&compression=2&show_dot=true`;

/**
 * Executor module — embeds the existing noVNC session of the remote Playwright/Chromium
 * Executor running on the VPS. Viewer + side panel. View-only. Now with a mobile-first
 * fullscreen mode with pan + zoom (buttons & pinch) for comfortable phone usage.
 */
export function ExecutorPanel() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [busy] = useState(false);
  const [connectedAt] = useState<Date>(() => new Date());
  const [lastActivity, setLastActivity] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [reloadKey, setReloadKey] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [isLandscape, setIsLandscape] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth > window.innerHeight : false,
  );
  const [viewportSize, setViewportSize] = useState(() => {
    if (typeof window === "undefined") return { width: 390, height: 844 };
    const vv = window.visualViewport;
    return {
      width: Math.round(vv?.width ?? window.innerWidth),
      height: Math.round(vv?.height ?? window.innerHeight),
    };
  });

  // Detect orientation changes without reloading the iframe / reconnecting.
  // Combine matchMedia (most reliable on mobile), screen.orientation, resize and
  // orientationchange so rotation is caught across every browser/OS combo.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => {
      const mql = window.matchMedia("(orientation: landscape)");
      const byMql = mql.matches;
      const bySize = window.innerWidth > window.innerHeight;
      setIsLandscape(byMql || bySize);
    };
    update();

    const mql = window.matchMedia("(orientation: landscape)");
    const mqlHandler = () => update();
    mql.addEventListener?.("change", mqlHandler);

    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    const so = (screen as any).orientation;
    so?.addEventListener?.("change", update);

    // Some mobile browsers delay layout metrics after rotation; re-check.
    const t1 = window.setTimeout(update, 150);
    const t2 = window.setTimeout(update, 500);

    return () => {
      mql.removeEventListener?.("change", mqlHandler);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      so?.removeEventListener?.("change", update);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const vv = window.visualViewport;
      setViewportSize({
        width: Math.round(vv?.width ?? window.innerWidth),
        height: Math.round(vv?.height ?? window.innerHeight),
      });
    };
    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(update);
    };
    schedule();

    const vv = window.visualViewport;
    vv?.addEventListener?.("resize", schedule);
    vv?.addEventListener?.("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    const so: any = (screen as any).orientation;
    so?.addEventListener?.("change", schedule);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      vv?.removeEventListener?.("resize", schedule);
      vv?.removeEventListener?.("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      so?.removeEventListener?.("change", schedule);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 6000);
      try {
        await fetch(`${EXECUTOR_BASE}/`, { mode: "no-cors", cache: "no-store", signal: ctrl.signal });
        if (cancelled) return;
        setOnline((prev) => {
          if (prev === false) setReloadKey((k) => k + 1);
          return true;
        });
        setLastActivity(new Date());
      } catch {
        if (cancelled) return;
        setOnline(false);
      } finally {
        window.clearTimeout(timer);
      }
    };

    check();
    const id = setInterval(check, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // ── Auto screen adaptation (additive layer) ───────────────────────────────
  // Observes the user's real viewport (VisualViewport, ResizeObserver,
  // orientation, matchMedia, resize) and notifies the Executor iframe of the
  // desired remote screen size via postMessage. The remote side may consume
  // this hint to resize the Playwright browser without restarting the session.
  // Purely additive: does not change endpoints, URL, auth, or session.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const iframe = iframeRef.current;
    const container = iframe?.parentElement ?? null;

    const dpr = () => (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

    const measure = () => {
      const vv = (window as any).visualViewport as VisualViewport | undefined;
      const rect = container?.getBoundingClientRect();
      const w = Math.max(
        1,
        Math.round(rect?.width ?? vv?.width ?? window.innerWidth),
      );
      const h = Math.max(
        1,
        Math.round(rect?.height ?? vv?.height ?? window.innerHeight),
      );
      const orientation =
        (screen as any).orientation?.type ??
        (window.matchMedia("(orientation: landscape)").matches ? "landscape-primary" : "portrait-primary");
      return { width: w, height: h, dpr: dpr(), orientation };
    };

    let raf = 0;
    let last = "";
    const post = () => {
      raf = 0;
      const target = iframeRef.current?.contentWindow;
      if (!target) return;
      const payload = measure();
      const key = `${payload.width}x${payload.height}@${payload.dpr}:${payload.orientation}`;
      if (key === last) return;
      last = key;
      const messages = [
        { type: "nexus:executor:resize", ...payload },
        { type: "viewport", ...payload },
        { type: "resize", ...payload },
      ];
      try {
        for (const m of messages) target.postMessage(m, "*");
      } catch { /* iframe origin may reject — best-effort hint only */ }
    };
    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(post);
    };

    schedule();

    const vv = (window as any).visualViewport as VisualViewport | undefined;
    vv?.addEventListener?.("resize", schedule);
    vv?.addEventListener?.("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    const mql = window.matchMedia("(orientation: landscape)");
    mql.addEventListener?.("change", schedule);
    const so: any = (screen as any).orientation;
    so?.addEventListener?.("change", schedule);

    let ro: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(schedule);
      ro.observe(container);
    }

    // Re-send when iframe finishes loading (handshake with remote side).
    const onLoad = () => schedule();
    iframe?.addEventListener("load", onLoad);

    // Periodic safety re-sync in case the remote side missed an event.
    const interval = window.setInterval(schedule, 4000);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      vv?.removeEventListener?.("resize", schedule);
      vv?.removeEventListener?.("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      mql.removeEventListener?.("change", schedule);
      so?.removeEventListener?.("change", schedule);
      ro?.disconnect();
      iframe?.removeEventListener("load", onLoad);
      window.clearInterval(interval);
    };
  }, [reloadKey, fullscreen, isLandscape]);

  // Lock body scroll while in fullscreen and allow ESC to exit
  useEffect(() => {
    if (!fullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFullscreen(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [fullscreen]);

  const uptime = formatDuration(now.getTime() - connectedAt.getTime());

  const viewer = (
    <ExecutorViewer
      iframeRef={iframeRef}
      reloadKey={reloadKey}
      fullscreen={fullscreen}
      zoom={zoom}
      setZoom={setZoom}
      onReload={() => setReloadKey((k) => k + 1)}
      online={online}
      onToggleFullscreen={() => { setFullscreen((v) => !v); setZoom(1); }}
      isLandscape={isLandscape}
      viewportSize={viewportSize}
    />
  );

  return (
    <div className="space-y-3">
      <div
        className={
          fullscreen
            ? ""
            : isLandscape
              ? "grid gap-3 grid-cols-1"
              : "grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]"
        }
      >
        {!fullscreen && viewer}

        {!fullscreen && !isLandscape && (
          <aside className="space-y-3">
            <PanelGroup title="Status">
              <Row
                icon={online ? Wifi : WifiOff}
                label={online === null ? "Verificando…" : online ? "Online" : "Offline"}
                tone={online ? "ok" : online === false ? "err" : "muted"}
              />
            </PanelGroup>
            <PanelGroup title="Executor">
              <Row icon={CircleDot} label={busy ? "Ocupado" : "Livre"} tone={busy ? "warn" : "ok"} />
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
        )}
      </div>

      {!fullscreen && <ExecutorTasksPanel />}

      {fullscreen && (
        <div className="fixed inset-0 z-[100] bg-black p-1 sm:p-2">
          {viewer}
        </div>
      )}
    </div>
  );
}

function ExecutorViewer({
  iframeRef, reloadKey, fullscreen, zoom, setZoom, onReload, online, onToggleFullscreen, isLandscape, viewportSize,
}: {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  reloadKey: number;
  fullscreen: boolean;
  zoom: number;
  setZoom: (z: number | ((p: number) => number)) => void;
  onReload: () => void;
  online: boolean | null;
  onToggleFullscreen: () => void;
  isLandscape: boolean;
  viewportSize: { width: number; height: number };
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // pinch-to-zoom state
  const pinch = useRef<{ d: number; z: number } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinch.current = { d: Math.hypot(dx, dy), z: zoom };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinch.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      const next = clamp(pinch.current.z * (d / pinch.current.d), 0.25, 4);
      setZoom(next);
      e.preventDefault();
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) pinch.current = null;
  };

  const fit = () => {
    const el = scrollRef.current;
    if (!el) return setZoom(1);
    // Base size of the iframe is 100%/100% of viewport; fit means zoom=1
    setZoom(1);
  };

  const isMobileViewport = viewportSize.width < 768;
  const mobileViewerHeight = Math.max(
    isLandscape ? 320 : 480,
    viewportSize.height - (isLandscape ? 78 : 128),
  );

  return (
    <div className={`nx-card overflow-hidden p-0 ${fullscreen ? "h-full flex flex-col" : ""}`}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <CircleDot
            className={`size-[12px] shrink-0 ${online ? "text-emerald-400" : "text-destructive"}`}
            strokeWidth={2.5}
          />
          <span className="truncate">Sessão ao vivo</span>
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          {fullscreen && (
            <>
              <IconBtn label="Zoom -" onClick={() => setZoom((z) => clamp(z - 0.1, 0.25, 4))}>
                <ZoomOut className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              </IconBtn>
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <IconBtn label="Zoom +" onClick={() => setZoom((z) => clamp(z + 0.1, 0.25, 4))}>
                <ZoomIn className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              </IconBtn>
              <IconBtn label="Ajustar" onClick={fit}>
                <Maximize className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              </IconBtn>
              <IconBtn label="100%" onClick={() => setZoom(1)}>
                <Square className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              </IconBtn>
            </>
          )}
          <IconBtn label="Reconectar" onClick={onReload}>
            <RefreshCw className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          </IconBtn>
          <IconBtn label={fullscreen ? "Fechar" : "Expandir"} onClick={onToggleFullscreen}>
            {fullscreen
              ? <X className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              : <Maximize2 className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />}
          </IconBtn>
        </div>
      </div>

      <div
        ref={scrollRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        className={
          fullscreen
            ? `relative flex-1 w-full bg-black touch-pan-x touch-pan-y overscroll-contain ${zoom > 1.01 ? "overflow-auto" : "overflow-hidden"}`
            : isLandscape
              ? "relative w-full overflow-hidden bg-black h-[92svh]"
              : "relative w-full overflow-hidden bg-black h-[72svh] md:h-[70vh]"
        }
        style={
          fullscreen
            ? { WebkitOverflowScrolling: "touch" }
            : isMobileViewport
              ? { height: `${mobileViewerHeight}px`, maxHeight: `${mobileViewerHeight}px` }
              : undefined
        }
      >
        <div
          style={
            fullscreen
              ? {
                  width: `${100 * zoom}%`,
                  height: `${100 * zoom}%`,
                  minWidth: "100%",
                  minHeight: "100%",
                }
              : { width: "100%", height: "100%" }
          }
        >
          <iframe
            key={reloadKey}
            ref={iframeRef}
            src={EXECUTOR_URL}
            title="Executor — sessão remota"
            className="block size-full border-0"
            allow="clipboard-read; clipboard-write; fullscreen"
            allowFullScreen
            scrolling="no"
          />
        </div>
        {online === false && (
          <div className="absolute inset-0 z-20 grid place-items-center bg-background/92 p-5 text-center backdrop-blur-sm">
            <div className="max-w-[280px] space-y-3">
              <WifiOff className="mx-auto size-6 text-destructive" strokeWidth={1.75} />
              <p className="text-sm font-medium">Sessão ao vivo indisponível</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                A máquina do Executor não está respondendo em <span className="text-foreground">{EXECUTOR_BASE.replace("https://", "")}</span>.
                Ligue a máquina (ou o túnel) e a imagem volta sozinha em alguns segundos.
              </p>
              <button
                type="button"
                onClick={() => { setOnline(null); setReloadKey((k) => k + 1); }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[11px] text-primary hover:bg-accent/10"
              >
                <RefreshCw className="size-[13px]" strokeWidth={2} />
                Tentar novamente
              </button>
            </div>
          </div>
        )}
        {online === null && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-background/70 text-[11px] text-muted-foreground">
            Conectando à sessão ao vivo…
          </div>
        )}

        {!isLandscape && (
          <button
            type="button"
            onClick={async () => {
              try {
                const el: any = scrollRef.current?.parentElement ?? scrollRef.current;
                if (el && !document.fullscreenElement) {
                  await (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.());
                }
                const so: any = (screen as any).orientation;
                await so?.lock?.("landscape").catch(() => {});
              } catch {}
            }}
            aria-label="Girar tela"
            title="Girar tela"
            className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-border bg-background/85 px-3 py-2 text-[11px] text-primary shadow-lg backdrop-blur hover:bg-background active:scale-[0.98]"
          >
            <RotateCw className="size-[14px]" strokeWidth={2} />
            Girar tela
          </button>
        )}
      </div>
    </div>
  );
}

function IconBtn({
  children, onClick, label,
}: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] hover:bg-muted/40 active:scale-[0.98]"
    >
      {children}
    </button>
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

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}
