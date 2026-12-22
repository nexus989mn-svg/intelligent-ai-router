import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { initials, toneOf } from "../app/spec";
import type { Field } from "../app/types";
import { Icon } from "./Icon";

export function Avatar({ text, size = 34 }: { text: string; size?: number }) {
  const tone = toneOf(undefined, text);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${tone}, color-mix(in oklab, ${tone} 55%, #000))` }} aria-hidden="true">
      {initials(text)}
    </span>
  );
}

export function Pill({ field, value }: { field?: Field; value: unknown }) {
  if (value === null || value === undefined || value === "") return <span className="muted">—</span>;
  const tone = toneOf(field, value);
  return (
    <span className="pill" style={{ color: tone, background: `color-mix(in oklab, ${tone} 16%, transparent)`, borderColor: `color-mix(in oklab, ${tone} 35%, transparent)` }}>
      <i style={{ background: tone }} />
      {String(value)}
    </span>
  );
}

export const Skeleton = ({ h = 16, w = "100%" }: { h?: number; w?: number | string }) => <span className="skel" style={{ height: h, width: w }} />;

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
        <defs>
          <linearGradient id="eg" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity=".9" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity=".15" />
          </linearGradient>
        </defs>
        <rect x="18" y="20" width="84" height="60" rx="12" fill="url(#eg)" opacity=".25" />
        <rect x="30" y="10" width="60" height="44" rx="10" fill="var(--surface-2)" stroke="var(--line)" />
        <rect x="40" y="22" width="30" height="6" rx="3" fill="var(--accent)" opacity=".8" />
        <rect x="40" y="34" width="40" height="5" rx="2.5" fill="var(--muted)" opacity=".35" />
        <circle cx="92" cy="66" r="14" fill="var(--accent)" />
        <path d="M86 66h12M92 60v12" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <strong>{title}</strong>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

// avisos rápidos ("Salvo", "Excluído")
type Toast = { id: number; text: string; tone: "ok" | "err" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "err") => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`}>
            <Icon name={t.tone === "ok" ? "check" : "x"} size={16} />
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
