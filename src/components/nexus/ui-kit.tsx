// Kit visual compartilhado por todas as abas do painel (padrão Nexus cinematográfico).
import { useRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Cartão que inclina em 3D seguindo o dedo/mouse (desliga com "menos movimento"). */
export function Tilt({
  children,
  className = "",
  strength = 6,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reset = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--glow", "0");
  };
  return (
    <div
      ref={ref}
      className={`nx-tilt ${className}`}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || e.pointerType === "touch") return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--ry", `${(x - 0.5) * strength}deg`);
        el.style.setProperty("--rx", `${(0.5 - y) * strength}deg`);
        el.style.setProperty("--mx", `${x * 100}%`);
        el.style.setProperty("--my", `${y * 100}%`);
        el.style.setProperty("--glow", "1");
      }}
      onPointerLeave={reset}
    >
      {children}
    </div>
  );
}

export type Tone = "default" | "ok" | "warn" | "bad" | "info";
const TONE: Record<Tone, string> = {
  default: "text-primary",
  ok: "text-[oklch(0.8_0.16_150)]",
  warn: "text-[var(--color-warning)]",
  bad: "text-destructive",
  info: "text-[var(--color-cyan)]",
};

export function StatTile({
  icon: Icon,
  label,
  value,
  hint,
  tone = "default",
  children,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  children?: ReactNode;
}) {
  return (
    <Tilt className="nx-card p-3.5">
      <div>
        <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <Icon className={`size-3.5 ${TONE[tone]}`} strokeWidth={2} />
          <span className="truncate">{label}</span>
        </p>
        <p
          className={`mt-1.5 truncate font-display text-2xl font-semibold tabular-nums ${tone === "default" ? "" : TONE[tone]}`}
        >
          {value}
        </p>
        {hint ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p> : null}
        {children}
      </div>
    </Tilt>
  );
}

export function Panel({
  title,
  icon: Icon,
  action,
  children,
  className = "",
  scan = false,
}: {
  title: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  scan?: boolean;
}) {
  return (
    <section className={`nx-card p-4 ${scan ? "nx-scan" : ""} ${className}`}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          {Icon ? <Icon className="size-4 shrink-0 text-primary" strokeWidth={1.9} /> : null}
          <span className="truncate">{title}</span>
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function StatusDot({ tone, pulse = false }: { tone: Tone; pulse?: boolean }) {
  const bg: Record<Tone, string> = {
    default: "bg-primary",
    ok: "bg-[oklch(0.74_0.17_150)] text-[oklch(0.74_0.17_150)]",
    warn: "bg-[var(--color-warning)] text-[var(--color-warning)]",
    bad: "bg-destructive text-destructive",
    info: "bg-[var(--color-cyan)] text-[var(--color-cyan)]",
  };
  return (
    <span
      className={`relative inline-block size-2 shrink-0 rounded-full ${bg[tone]} ${pulse ? "nx-pulse-dot" : ""}`}
    />
  );
}

export function providerTone(status?: string | null, enabled = true): Tone {
  if (!enabled) return "default";
  if (status === "active") return "ok";
  if (status === "no_credit" || status === "rate_limited") return "warn";
  if (status === "error") return "bad";
  return "default";
}

export function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center">
      <span className="grid size-11 place-items-center rounded-full border border-primary/25 bg-primary/5">
        <Icon className="size-5 text-primary/80" />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="max-w-xs text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Barras empilhadas (sucesso/falha) por hora — SVG puro, responsivo. */
export function HourlyBars({ buckets }: { buckets: { hour: string; ok: number; fail: number }[] }) {
  const max = Math.max(1, ...buckets.map((b) => b.ok + b.fail));
  return (
    <div>
      <div
        className="flex h-36 items-end gap-[3px]"
        role="img"
        aria-label="Requisições por hora nas últimas 24 horas"
      >
        {buckets.map((b, i) => {
          const total = b.ok + b.fail;
          const h = (total / max) * 100;
          const failPct = total ? (b.fail / total) * 100 : 0;
          return (
            <div key={i} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
              <div
                className="nx-bar-in w-full overflow-hidden rounded-t-[3px] bg-gradient-to-t from-[#b8860b] to-primary transition-colors group-hover:brightness-125"
                style={{ height: `${Math.max(total ? 3 : 0, h)}%`, animationDelay: `${i * 18}ms` }}
              >
                <div className="w-full bg-destructive/80" style={{ height: `${failPct}%` }} />
              </div>
              <span className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-card px-2 py-1 text-[10px] shadow-lg group-hover:block">
                {b.hour}h · {b.ok} ok · {b.fail} falhas
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{buckets[0]?.hour}h</span>
        <span>{buckets[Math.floor(buckets.length / 2)]?.hour}h</span>
        <span>agora</span>
      </div>
    </div>
  );
}

/** Anel de porcentagem. */
export function Ring({
  value,
  size = 88,
  label,
}: {
  value: number;
  size?: number;
  label?: string;
}) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const color =
    v >= 80 ? "oklch(0.78 0.16 150)" : v >= 50 ? "oklch(0.86 0.18 95)" : "oklch(0.65 0.22 25)";
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={`${label ?? ""} ${v}%`}
    >
      <circle cx="50" cy="50" r={r} fill="none" stroke="oklch(1 0 0 / 0.08)" strokeWidth="9" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`}
        transform="rotate(-90 50 50)"
        style={{ transition: "stroke-dasharray 0.8s ease" }}
      />
      <text
        x="50"
        y="55"
        textAnchor="middle"
        className="fill-foreground font-display"
        fontSize="20"
        fontWeight="600"
      >
        {v}%
      </text>
    </svg>
  );
}

export function Meter({ value, tone = "default" }: { value: number; tone?: Tone }) {
  const bg: Record<Tone, string> = {
    default: "bg-primary",
    ok: "bg-[oklch(0.74_0.17_150)]",
    warn: "bg-[var(--color-warning)]",
    bad: "bg-destructive",
    info: "bg-[var(--color-cyan)]",
  };
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      <div
        className={`h-full rounded-full ${bg[tone]} transition-[width] duration-700`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function ms(v?: number | null) {
  if (!v) return "—";
  return v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}ms`;
}
