import { Link } from "react-router-dom";
import { boardField, calendarField, cap, dateOf, entityOf, rowTitle, show, spec, toneOf } from "../app/spec";
import { useRows } from "../app/useRows";
import type { Entity, Field, Row, Widget } from "../app/types";
import { Avatar, Empty, Pill, Skeleton } from "../ui/bits";
import { Bars, Donut, LineChart, Spark } from "../ui/Charts";
import { Icon } from "../ui/Icon";
import { useRefRows } from "./Lista";

const DAY = 864e5;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const valueOf = (f: Field | undefined, r: Row) => (f ? Number(r[f.key]) || 0 : 1);
const fieldOf = (e: Entity, key?: string) => (key ? e.fields.find((f) => f.key === key) : undefined);
const fmt = (f?: Field) => (n: number) => (f?.type === "money" ? brl.format(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

// gráficos contam pela data do cadastro (pedido feito), não pela data da agenda
const createdOf = (r: Row) => (r.created_at ? new Date(r.created_at) : null);
function days(_e: Entity, rows: Row[], f: Field | undefined, n: number) {
  const out = Array.from({ length: n }, () => 0);
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  for (const r of rows) {
    const d = createdOf(r);
    if (!d) continue;
    const i = n - 1 - Math.floor((today.getTime() - d.getTime()) / DAY);
    if (i >= 0 && i < n) out[i]! += valueOf(f, r);
  }
  return out;
}
function groups(e: Entity, rows: Row[], by: Field, f: Field | undefined, label: (v: unknown) => string) {
  const m = new Map<string, number>();
  for (const o of by.options ?? []) m.set(o, 0);
  for (const r of rows) {
    const k = label(r[by.key]);
    m.set(k, (m.get(k) ?? 0) + valueOf(f, r));
  }
  return [...m].map(([label, value]) => ({ label, value, color: toneOf(by, label) }));
}

function Card({ w, children, wide }: { w: Widget; children: React.ReactNode; wide?: boolean }) {
  const e = entityOf(w.entity);
  return (
    <section className={`card widget widget-${w.type}${wide ? " wide" : ""}`}>
      <header className="widget-head">
        <h2>{w.label}</h2>
        {e && <Link to={`/${e.key}`} className="muted small link-more">Ver {e.label.toLowerCase()} <Icon name="chevronR" size={14} /></Link>}
      </header>
      {children}
    </section>
  );
}

function WidgetView({ w }: { w: Widget }) {
  const e = entityOf(w.entity);
  const { rows, loading } = useRows(e?.key);
  const refF = e && "by" in w ? fieldOf(e, w.by) : undefined;
  const refRows = useRefRows(refF?.type === "ref" && refF.ref ? [refF.ref] : []);
  if (!e) return null;
  const f = "field" in w ? fieldOf(e, w.field) : undefined;
  const refLabel = (v: unknown) => {
    if (!refF) return String(v ?? "—");
    if (refF.type !== "ref") return v === null || v === undefined || v === "" ? "Sem " + refF.label.toLowerCase() : String(v);
    const re = entityOf(refF.ref);
    const hit = refF.ref ? refRows[refF.ref]?.find((r) => r.id === v) : undefined;
    return re && hit ? rowTitle(re, hit) : "Sem " + refF.label.toLowerCase();
  };
  if (loading)
    return (
      <section className={`card widget${w.type === "kpi" ? " widget-kpi" : ""}`}>
        <Skeleton w="40%" />
        <Skeleton h={w.type === "kpi" ? 34 : 140} />
      </section>
    );

  switch (w.type) {
    case "kpi": {
      const series = days(e, rows, f, 60);
      const now = series.slice(30).reduce((a, b) => a + b, 0);
      const before = series.slice(0, 30).reduce((a, b) => a + b, 0);
      const total = w.kind === "sum" ? rows.reduce((a, r) => a + valueOf(f, r), 0) : rows.length;
      const delta = before ? ((now - before) / before) * 100 : now ? 100 : 0;
      return (
        <Link to={`/${e.key}`} className="card widget widget-kpi">
          <span className="kpi-label"><Icon name={e.icon} size={16} />{w.label}</span>
          <strong className="kpi-value">{w.kind === "sum" ? fmt(f)(total) : total.toLocaleString("pt-BR")}</strong>
          {before ? (
            <span className={`kpi-delta ${delta >= 0 ? "up" : "down"}`}>
              <Icon name={delta >= 0 ? "arrowUp" : "arrowDown"} size={14} />
              {Math.abs(delta).toFixed(0)}% <span className="muted">vs. 30 dias antes</span>
            </span>
          ) : (
            <span className="kpi-delta flat"><span className="muted">{w.kind === "sum" ? fmt(f)(now) : now} nos últimos 30 dias</span></span>
          )}
          {series.slice(30).filter(Boolean).length >= 4 && <Spark data={series.slice(30)} />}
        </Link>
      );
    }
    case "line": {
      const data = days(e, rows, f, 30);
      const labels = data.map((_, i) => new Date(Date.now() - (29 - i) * DAY).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }));
      return (
        <Card w={w} wide>
          <p className="widget-total">{fmt(f)(data.reduce((a, b) => a + b, 0))}<span className="muted small"> nos últimos 30 dias</span></p>
          <LineChart labels={labels} data={data} format={fmt(f)} />
        </Card>
      );
    }
    case "bars":
    case "ranking": {
      if (!refF) return null;
      const g = groups(e, rows, refF, f, refLabel).sort((a, b) => b.value - a.value).slice(0, w.type === "ranking" ? 5 : 8);
      if (!g.some((x) => x.value)) return <Card w={w}><Empty title="Sem dados ainda" text={`Cadastre ${e.label.toLowerCase()} para ver aqui.`} /></Card>;
      return (
        <Card w={w}>
          {w.type === "bars" ? (
            <Bars items={g} format={fmt(f)} />
          ) : (
            <ol className="ranking">
              {g.map((x, i) => (
                <li key={x.label}>
                  <span className="rank">{i + 1}</span>
                  <Avatar text={x.label} size={30} />
                  <span className="rank-name">{x.label}</span>
                  <strong>{fmt(f)(x.value)}</strong>
                </li>
              ))}
            </ol>
          )}
        </Card>
      );
    }
    case "donut": {
      if (!refF) return null;
      const g = groups(e, rows, refF, undefined, refLabel).filter((x) => x.value || refF.options?.includes(x.label));
      return <Card w={w}>{rows.length ? <Donut items={g} /> : <Empty title="Sem dados ainda" />}</Card>;
    }
    case "agenda": {
      const cf = calendarField(e);
      if (!cf) return null;
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const next = rows
        .map((r) => ({ r, d: dateOf(e, r) }))
        .filter((x) => x.d && x.d.getTime() >= start.getTime())
        .sort((a, b) => a.d!.getTime() - b.d!.getTime())
        .slice(0, 6);
      const bf = boardField(e);
      return (
        <Card w={w}>
          {next.length ? (
            <ul className="agenda">
              {next.map(({ r, d }) => (
                <li key={r.id}>
                  <span className="agenda-date"><b>{d!.getDate()}</b>{d!.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</span>
                  <Link to={`/${e.key}/${r.id}`} className="agenda-title">
                    {rowTitle(e, r)}
                    <small className="muted">{cf.type === "datetime" ? d!.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d!.toLocaleDateString("pt-BR", { weekday: "long" })}</small>
                  </Link>
                  {bf && <Pill field={bf} value={r[bf.key]} />}
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Nada marcado" text="Os próximos compromissos aparecem aqui." />
          )}
        </Card>
      );
    }
    case "recent": {
      const bf = boardField(e);
      const meta = e.fields.filter((x) => x.list && x.type !== "text" && x !== bf).slice(0, 1);
      return (
        <Card w={w}>
          {rows.length ? (
            <ul className="recent">
              {rows.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <Avatar text={rowTitle(e, r)} />
                  <Link to={`/${e.key}/${r.id}`} className="recent-title">
                    {rowTitle(e, r)}
                    <small className="muted">{meta.map((m) => show(m, r[m.key], () => "")).filter((x) => x && x !== "—").join(" · ") || ago(r.created_at)}</small>
                  </Link>
                  {bf && <Pill field={bf} value={r[bf.key]} />}
                </li>
              ))}
            </ul>
          ) : (
            <Empty title={`Nenhum ${e.singular.toLowerCase()} ainda`} action={<Link to={`/${e.key}/novo`} className="btn btn-small"><Icon name="plus" size={16} />Cadastrar</Link>} />
          )}
        </Card>
      );
    }
  }
}

function ago(iso?: string) {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 6e4);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  if (m < 1440) return `há ${Math.round(m / 60)} h`;
  return `há ${Math.round(m / 1440)} dias`;
}

export default function Painel() {
  const h = new Date().getHours();
  const hello = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const widgets = spec.dashboard.widgets;
  const kpis = widgets.filter((w) => w.type === "kpi");
  const rest = widgets.filter((w) => w.type !== "kpi");
  // ação principal: a entidade do primeiro bloco do painel (a que o negócio mais usa)
  const main = entityOf(widgets[0]?.entity) ?? spec.entities.find((e) => e.board) ?? spec.entities[0];
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">{cap(new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))}</p>
          <h1>{hello}</h1>
          {spec.app.tagline && <p className="muted">{spec.app.tagline}</p>}
        </div>
        {main && <Link to={`/${main.key}/novo`} className="btn"><Icon name="plus" size={18} />Novo {main.singular.toLowerCase()}</Link>}
      </header>
      {kpis.length > 0 && <div className="kpis">{kpis.map((w, i) => <WidgetView key={i} w={w} />)}</div>}
      <div className="widgets">{rest.map((w, i) => <WidgetView key={i} w={w} />)}</div>
    </div>
  );
}
