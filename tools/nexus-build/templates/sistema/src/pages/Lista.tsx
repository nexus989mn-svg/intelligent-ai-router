import { useDeferredValue, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { boardField, calendarField, cap, dateOf, entityOf, rowTitle, show, spec, titleField, toneOf, viewsOf } from "../app/spec";
import { save } from "../app/store";
import { useRows } from "../app/useRows";
import type { Entity, Field, Row, View } from "../app/types";
import { Avatar, Empty, Pill, Skeleton, useToast } from "../ui/bits";
import { Icon } from "../ui/Icon";
import { Overlay } from "../ui/Overlay";
import { FormBody } from "./Formulario";

const PAGE = 25;
const VIEW_UI: Record<View, { label: string; icon: string }> = {
  table: { label: "Lista", icon: "list" },
  cards: { label: "Cartões", icon: "grid" },
  board: { label: "Quadro", icon: "kanban" },
  calendar: { label: "Agenda", icon: "calendar" },
};

/** Nomes dos registros ligados (até 3 tabelas, hooks fixos). */
export function useRefRows(tables: string[]) {
  const a = useRows(tables[0]);
  const b = useRows(tables[1]);
  const c = useRows(tables[2]);
  const out: Record<string, Row[]> = {};
  if (tables[0]) out[tables[0]] = a.rows;
  if (tables[1]) out[tables[1]] = b.rows;
  if (tables[2]) out[tables[2]] = c.rows;
  return out;
}

function Value({ f, r, refLabel }: { f: Field; r: Row; refLabel: (key: string) => (id: string) => string }) {
  if (f.type === "select") return <Pill field={f} value={r[f.key]} />;
  if (f.type === "boolean") return r[f.key] ? <span className="yes"><Icon name="check" size={16} />Sim</span> : <span className="muted">Não</span>;
  return <>{show(f, r[f.key], refLabel(f.key))}</>;
}

/** Lista de qualquer entidade: lista, cartões, quadro (kanban) e agenda; busca, filtros, ordem e páginas. */
export default function Lista() {
  const { entity, id } = useParams();
  const e = entityOf(entity);
  const nav = useNavigate();
  const { rows, loading, error, reload } = useRows(e?.key);
  const views = e ? viewsOf(e) : ["table" as View];
  const [view, setView] = useState<View>(views[0]!);
  const [q, setQ] = useState("");
  const term = useDeferredValue(q.trim().toLowerCase());
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const refs = Object.fromEntries((e?.fields ?? []).filter((f) => f.type === "ref").map((f) => [f.key, f.ref!]));
  const refRows = useRefRows(Object.values(refs));

  const shown = useMemo(() => {
    if (!e) return [];
    const searchable = e.fields.filter((f) => f.search || f === titleField(e));
    let out = rows.filter((r) => {
      if (term && !searchable.some((f) => String(r[f.key] ?? "").toLowerCase().includes(term))) return false;
      return Object.entries(filters).every(([k, v]) => !v || String(r[k] ?? "") === v);
    });
    if (sort) out = [...out].sort((a, b) => String(a[sort.key] ?? "").localeCompare(String(b[sort.key] ?? ""), "pt-BR", { numeric: true }) * sort.dir);
    return out;
  }, [rows, term, filters, sort, e]);

  if (!e) return <Navigate to="/" replace />;
  const v = views.includes(view) ? view : views[0]!;
  const cols = e.fields.filter((f) => f.list).slice(0, 6);
  const selects = e.fields.filter((f) => f.type === "select" && f.options?.length);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const slice = shown.slice(page * PAGE, page * PAGE + PAGE);
  const refLabel = (key: string) => (rid: string) => {
    const t = refs[key];
    const re = t ? entityOf(t) : undefined;
    const r = re ? refRows[t!]?.find((x) => x.id === rid) : undefined;
    return re && r ? rowTitle(re, r) : "—";
  };
  const open = (r: Row) => nav(`/${e.key}/${r.id}`);
  const formMode = spec.theme.form;
  const close = () => nav(`/${e.key}`);

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow"><Icon name={e.icon} size={15} /> {loading ? "Carregando…" : `${rows.length} ${rows.length === 1 ? e.singular.toLowerCase() : e.label.toLowerCase()}`}</p>
          <h1>{e.label}</h1>
        </div>
        <Link to={`/${e.key}/novo`} className="btn"><Icon name="plus" size={18} />Novo {e.singular.toLowerCase()}</Link>
      </header>

      <div className="toolbar">
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder={`Buscar em ${e.label.toLowerCase()}…`} value={q} onChange={(ev) => { setQ(ev.target.value); setPage(0); }} aria-label={`Buscar em ${e.label}`} />
        </label>
        {selects.map((f) => (
          <select key={f.key} className="filter" value={filters[f.key] ?? ""} onChange={(ev) => { setFilters({ ...filters, [f.key]: ev.target.value }); setPage(0); }} aria-label={`Filtrar por ${f.label}`}>
            <option value="">{f.label}: todos</option>
            {f.options!.map((o) => <option key={o}>{o}</option>)}
          </select>
        ))}
        {views.length > 1 && (
          <div className="segmented" role="tablist" aria-label="Modo de ver">
            {views.map((x) => (
              <button key={x} role="tab" aria-selected={v === x} className={v === x ? "is-on" : ""} onClick={() => setView(x)}>
                <Icon name={VIEW_UI[x].icon} size={16} /><span>{VIEW_UI[x].label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p className="error" role="alert">Não carregou: {error} <button className="link" onClick={reload}>Tentar de novo</button></p>}
      {loading ? (
        <div className="card list-skel">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} h={44} />)}</div>
      ) : !rows.length ? (
        <div className="card">
          <Empty title={`Nenhum ${e.singular.toLowerCase()} ainda`} text="Comece cadastrando o primeiro." action={<Link to={`/${e.key}/novo`} className="btn"><Icon name="plus" size={18} />Cadastrar o primeiro</Link>} />
        </div>
      ) : v === "board" ? (
        <Board e={e} rows={shown} onOpen={open} refLabel={refLabel} />
      ) : v === "calendar" ? (
        <Calendar e={e} rows={shown} onOpen={open} />
      ) : !shown.length ? (
        <div className="card"><Empty title="Nada encontrado" text="Tente outra busca ou limpe os filtros." /></div>
      ) : v === "cards" ? (
        <div className="cards">
          {slice.map((r, i) => (
            <button key={r.id} className="card rec-card" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }} onClick={() => open(r)}>
              <div className="rec-card-head"><Avatar text={rowTitle(e, r)} /><strong>{rowTitle(e, r)}</strong></div>
              <dl>
                {cols.filter((f) => f !== titleField(e)).slice(0, 4).map((f) => (
                  <div key={f.key}><dt>{f.label}</dt><dd><Value f={f} r={r} refLabel={refLabel} /></dd></div>
                ))}
              </dl>
            </button>
          ))}
        </div>
      ) : (
        <div className="card table-card">
          <table>
            <thead>
              <tr>
                {cols.map((f) => (
                  <th key={f.key} className={f.type === "money" || f.type === "number" ? "num" : ""} aria-sort={sort?.key === f.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                    <button className="th-sort" onClick={() => setSort(sort?.key === f.key ? { key: f.key, dir: sort.dir === 1 ? -1 : 1 } : { key: f.key, dir: 1 })}>
                      {f.label}{sort?.key === f.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((r) => (
                <tr key={r.id} onClick={() => open(r)}>
                  {cols.map((f, i) => (
                    <td key={f.key} data-label={f.label} className={f.type === "money" || f.type === "number" ? "num" : ""}>
                      {i === 0 ? (
                        <Link to={`/${e.key}/${r.id}`} className="cell-title" onClick={(ev) => ev.stopPropagation()}>
                          <Avatar text={rowTitle(e, r)} size={30} />
                          {show(f, r[f.key], refLabel(f.key))}
                        </Link>
                      ) : (
                        <Value f={f} r={r} refLabel={refLabel} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(v === "table" || v === "cards") && pages > 1 && (
        <nav className="pager" aria-label="Páginas">
          <button className="icon-btn" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Página anterior"><Icon name="chevronL" /></button>
          <span className="muted">{page + 1} de {pages}</span>
          <button className="icon-btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Próxima página"><Icon name="chevronR" /></button>
        </nav>
      )}

      {id && formMode !== "page" && (
        <Overlay kind={formMode === "modal" ? "modal" : "drawer"} title={id === "novo" ? `Novo ${e.singular.toLowerCase()}` : `Editar ${e.singular.toLowerCase()}`} onClose={close}>
          <FormBody key={id} e={e} id={id} onDone={close} />
        </Overlay>
      )}
    </section>
  );
}

/** Quadro (kanban): arrastar com o dedo ou o mouse muda o status; tocar abre o registro. */
function Board({ e, rows, onOpen, refLabel }: { e: Entity; rows: Row[]; onOpen: (r: Row) => void; refLabel: (k: string) => (id: string) => string }) {
  const bf = boardField(e)!;
  const toast = useToast();
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const cols = [...(bf.options ?? [])];
  const val = (r: Row) => local[r.id] ?? String(r[bf.key] ?? "");
  const meta = e.fields.filter((f) => f.list && f !== titleField(e) && f !== bf).slice(0, 2);
  // a coluna embaixo do dedo, ignorando o próprio cartão que está sendo arrastado
  const colAt = (x: number, y: number) => {
    for (const el of document.elementsFromPoint(x, y)) {
      if ((el as HTMLElement).closest(".board-card.is-drag")) continue;
      const col = (el as HTMLElement).closest("[data-col]") as HTMLElement | null;
      if (col) return col.dataset.col ?? null;
    }
    return null;
  };

  async function drop(r: Row, to: string | null) {
    if (to === null || to === val(r)) return;
    setLocal((m) => ({ ...m, [r.id]: to }));
    try {
      await save(e.key, { [bf.key]: to }, r.id);
      toast(`Movido para ${to}`);
    } catch (err) {
      setLocal((m) => {
        const n = { ...m };
        delete n[r.id];
        return n;
      });
      toast(`Não moveu: ${(err as Error).message}`, "err");
    }
  }

  return (
    <div className="board" aria-label={`Quadro por ${bf.label}`}>
      {cols.map((c) => {
        const items = rows.filter((r) => val(r) === c);
        return (
          <section key={c} className={`board-col${over === c ? " is-over" : ""}`} data-col={c} aria-label={c}>
            <header><Pill field={bf} value={c} /><span className="muted small">{items.length}</span></header>
            <div className="board-list">
              {items.map((r) => {
                const d = drag?.id === r.id ? drag : null;
                return (
                  <button
                    key={r.id}
                    className={`card board-card${d?.moved ? " is-drag" : ""}`}
                    style={d?.moved ? { transform: `translate(${d.dx}px, ${d.dy}px) rotate(2deg)` } : undefined}
                    data-card={r.id}
                    onPointerDown={(ev) => {
                      if (ev.button !== 0) return;
                      startRef.current = { x: ev.clientX, y: ev.clientY };
                      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
                      setDrag({ id: r.id, x: ev.clientX, y: ev.clientY, dx: 0, dy: 0, moved: false });
                    }}
                    onPointerMove={(ev) => {
                      if (!drag || drag.id !== r.id || !startRef.current) return;
                      const dx = ev.clientX - startRef.current.x, dy = ev.clientY - startRef.current.y;
                      const moved = drag.moved || Math.hypot(dx, dy) > 8;
                      setDrag({ ...drag, dx, dy, moved });
                      if (moved) setOver(colAt(ev.clientX, ev.clientY));
                    }}
                    onPointerUp={(ev) => {
                      const wasDrag = drag?.moved;
                      setDrag(null);
                      setOver(null);
                      if (wasDrag) void drop(r, colAt(ev.clientX, ev.clientY));
                      else onOpen(r);
                    }}
                    onPointerCancel={() => (setDrag(null), setOver(null))}
                    onKeyDown={(ev) => ev.key === "Enter" && onOpen(r)}
                  >
                    <strong>{rowTitle(e, r)}</strong>
                    {meta.map((f) => <span key={f.key} className="muted small">{show(f, r[f.key], refLabel(f.key))}</span>)}
                  </button>
                );
              })}
              {!items.length && <p className="board-empty muted small">Arraste para cá</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Agenda do mês: no computador mostra os compromissos no dia; no celular, toque no dia para ver a lista. */
function Calendar({ e, rows, onOpen }: { e: Entity; rows: Row[]; onOpen: (r: Row) => void }) {
  const cf = calendarField(e)!;
  const bf = boardField(e);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [picked, setPicked] = useState<string>(() => new Date().toDateString());
  const byDay = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      if (!r[cf.key]) continue;
      const d = dateOf(e, r);
      if (!d) continue;
      const k = d.toDateString();
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return m;
  }, [rows, e, cf]);
  const first = new Date(month);
  first.setDate(1 - first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
  const today = new Date().toDateString();
  const list = byDay.get(picked) ?? [];
  return (
    <div className="card cal">
      <header className="cal-head">
        <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mês anterior"><Icon name="chevronL" /></button>
        <h2>{cap(month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }))}</h2>
        <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Próximo mês"><Icon name="chevronR" /></button>
      </header>
      <div className="cal-grid" role="grid">
        {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => <span key={d} className="cal-dow">{d}</span>)}
        {cells.map((d) => {
          const k = d.toDateString();
          const items = byDay.get(k) ?? [];
          return (
            <button key={k} role="gridcell" className={`cal-day${d.getMonth() !== month.getMonth() ? " out" : ""}${k === today ? " today" : ""}${k === picked ? " picked" : ""}`} onClick={() => setPicked(k)} aria-label={`${d.toLocaleDateString("pt-BR")}: ${items.length} item(ns)`}>
              <span className="cal-num">{d.getDate()}</span>
              {items.slice(0, 3).map((r) => (
                <span key={r.id} className="cal-chip" style={bf ? { borderColor: "transparent", background: `color-mix(in oklab, ${pillTone(bf, r)} 22%, transparent)` } : undefined} onClick={(ev) => (ev.stopPropagation(), onOpen(r))}>{rowTitle(e, r)}</span>
              ))}
              {items.length > 3 && <span className="cal-more">+{items.length - 3}</span>}
              {items.length > 0 && <i className="cal-dot" />}
            </button>
          );
        })}
      </div>
      <div className="cal-list">
        <h3>{cap(new Date(picked).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))}</h3>
        {list.length ? (
          <ul className="recent">
            {list.map((r) => (
              <li key={r.id}>
                <Avatar text={rowTitle(e, r)} />
                <button className="recent-title link-plain" onClick={() => onOpen(r)}>
                  {rowTitle(e, r)}
                  {cf.type === "datetime" && <small className="muted">{dateOf(e, r)!.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</small>}
                </button>
                {bf && <Pill field={bf} value={r[bf.key]} />}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Nada neste dia.</p>
        )}
      </div>
    </div>
  );
}
const pillTone = (f: Field, r: Row) => toneOf(f, r[f.key]);
