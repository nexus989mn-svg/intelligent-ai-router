import { useEffect, useState } from "react";
import { spec } from "../app/spec";

const KEY = `tema:${spec.app.name}`;
const read = () => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
};
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};

/** Aplica o visual da descrição (cor, fonte, cantos, densidade, estilo) e o claro/escuro escolhido pela pessoa. */
export function useTheme() {
  const [mode, setMode] = useState<"dark" | "light">(read() ?? spec.theme.mode);
  useEffect(() => {
    const t = spec.theme;
    const root = document.documentElement;
    root.dataset.mode = mode;
    root.dataset.style = t.style;
    root.dataset.density = t.density;
    root.dataset.layout = t.layout;
    if (t.copied) root.dataset.copied = "1";
    root.style.setProperty("--accent", t.accent);
    root.style.setProperty("--on-accent", lum(t.accent) > 0.45 ? "#0b0b0f" : "#ffffff");
    root.style.setProperty("--radius", `${Math.max(0, Math.min(24, t.radius))}px`);
    root.style.setProperty("--font", `"${t.font}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`);
    // V59.4: cópia pelo link — as cores medidas no original valem no modo em que o original foi feito
    const vars: Record<string, string> = { bg: "--bg", surface: "--surface", text: "--text", muted: "--muted", line: "--line", side: "--side", sideText: "--side-text" };
    for (const [k, v] of Object.entries(vars)) {
      const c = mode === t.mode ? t.palette?.[k as keyof NonNullable<typeof t.palette>] : undefined;
      if (c) root.style.setProperty(v, c);
      else root.style.removeProperty(v);
    }
    if (t.palette?.bg && mode === t.mode) root.style.setProperty("--bg-2", t.palette.bg);
    else root.style.removeProperty("--bg-2");
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      /* navegador sem armazenamento: só não lembra */
    }
  }, [mode]);
  return { mode, toggle: () => setMode((m) => (m === "dark" ? "light" : "dark")) };
}
