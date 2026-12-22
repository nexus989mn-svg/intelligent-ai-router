import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { rowTitle, spec, titleField } from "../app/spec";
import { list } from "../app/store";
import type { Row } from "../app/types";
import { Icon } from "./Icon";

type Item = { label: string; hint: string; icon?: string; to: string };

/** Busca rápida: Ctrl+K (ou o botão de lupa). Acha telas e registros. */
export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Record<string, Row[]>>({});
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!open) return;
    setQ("");
    setActive(0);
    setTimeout(() => input.current?.focus(), 10);
    Promise.all(spec.entities.map(async (e) => [e.key, await list(e.key).catch(() => [])] as const)).then((x) => setRows(Object.fromEntries(x)));
  }, [open]);
  const items = useMemo<Item[]>(() => {
    const t = q.trim().toLowerCase();
    const screens: Item[] = [
      { label: "Painel", hint: "Tela", icon: "home", to: "/" },
      ...spec.entities.map((e) => ({ label: e.label, hint: "Tela", icon: e.icon, to: `/${e.key}` })),
      ...spec.entities.map((e) => ({ label: `Novo ${e.singular.toLowerCase()}`, hint: "Ação", icon: "plus", to: `/${e.key}/novo` })),
      ...(spec.pages ?? []).map((p) => ({ label: p.label, hint: "Tela", icon: p.icon, to: `/p/${p.key}` })),
    ];
    const recs: Item[] = t
      ? spec.entities.flatMap((e) =>
          (rows[e.key] ?? [])
            .filter((r) => e.fields.some((f) => (f.search || f === titleField(e)) && String(r[f.key] ?? "").toLowerCase().includes(t)))
            .slice(0, 5)
            .map((r) => ({ label: rowTitle(e, r), hint: e.singular, icon: e.icon, to: `/${e.key}/${r.id}` })),
        )
      : [];
    return [...screens.filter((s) => !t || s.label.toLowerCase().includes(t)), ...recs].slice(0, 12);
  }, [q, rows]);
  if (!open) return null;
  const go = (it?: Item) => {
    if (!it) return;
    onClose();
    nav(it.to);
  };
  return (
    <div className="overlay overlay-palette" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Busca rápida">
        <label className="palette-input">
          <Icon name="search" />
          <input
            ref={input}
            value={q}
            placeholder="Buscar telas e registros…"
            aria-label="Buscar telas e registros"
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(items.length - 1, a + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
              if (e.key === "Enter") go(items[active]);
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <ul className="palette-list" role="listbox">
          {items.map((it, i) => (
            <li key={`${it.to}-${it.label}`} role="option" aria-selected={i === active}>
              <button className={i === active ? "is-active" : ""} onMouseEnter={() => setActive(i)} onClick={() => go(it)}>
                <Icon name={it.icon} size={18} />
                <span>{it.label}</span>
                <small>{it.hint}</small>
              </button>
            </li>
          ))}
          {!items.length && <li className="muted palette-none">Nada encontrado para “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}
