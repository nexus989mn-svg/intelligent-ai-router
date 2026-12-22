// Gráficos leves em SVG (sem biblioteca): linha com área, barras, rosca e minigráfico.
import { useEffect, useId, useRef, useState } from "react";

const fmtShort = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}mi` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(1)}mil` : n.toLocaleString("pt-BR", { maximumFractionDigits: 0 }));

export function Spark({ data, color = "var(--accent)" }: { data: number[]; color?: string }) {
  const id = useId();
  const max = Math.max(1, ...data);
  const pts = data.map((v, i) => `${(i / Math.max(1, data.length - 1)) * 100},${30 - (v / max) * 26}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,32 ${pts} 100,32`} fill={`url(#${id})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" className="draw" />
    </svg>
  );
}

export function LineChart({ labels, data, format = fmtShort }: { labels: string[]; data: number[]; format?: (n: number) => string }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  // largura real do quadro: o texto do gráfico fica do mesmo tamanho em qualquer tela
  const wrap = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 230, P = 30;
  const max = Math.max(1, ...data) * 1.15;
  const x = (i: number) => P + (i / Math.max(1, data.length - 1)) * (W - P * 2);
  const y = (v: number) => H - P - (v / max) * (H - P * 2);
  const path = data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const ticks = [0, 0.5, 1].map((t) => max * t);
  return (
    <div className="chart-wrap" ref={wrap}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="chart" role="img" aria-label={`Gráfico: ${data.reduce((a, b) => a + b, 0)} no período`}
        onPointerMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width * W - P) / ((W - P * 2) / Math.max(1, data.length - 1)));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity=".38" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P} x2={W - P} y1={y(t)} y2={y(t)} className="grid-line" />
            <text x={P} y={y(t) - 6} className="axis" textAnchor="start">{format(t)}</text>
          </g>
        ))}
        <path d={`${path} L${x(data.length - 1)},${H - P} L${x(0)},${H - P} Z`} fill={`url(#${id})`} className="fade-in" />
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" className="draw" pathLength={1} />
        {[0, Math.floor((labels.length - 1) / 2), labels.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 6} className="axis" textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}>{labels[i]}</text>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={P} y2={H - P} className="grid-line strong" />
            <circle cx={x(hover)} cy={y(data[hover]!)} r="5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <span className="muted small">{labels[hover]}</span>
          <strong>{format(data[hover]!)}</strong>
        </div>
      )}
    </div>
  );
}

export function Bars({ items, format = fmtShort }: { items: { label: string; value: number; color?: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="bars">
      {items.map((it, i) => (
        <li key={it.label}>
          <div className="bars-head"><span>{it.label}</span><strong>{format(it.value)}</strong></div>
          <div className="bars-track"><span style={{ width: `${(it.value / max) * 100}%`, background: it.color ?? "var(--accent)", animationDelay: `${i * 60}ms` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function Donut({ items }: { items: { label: string; value: number; color: string }[] }) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1;
  let acc = 0;
  const R = 42, C = 2 * Math.PI * R;
  return (
    <div className="donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={items.map((i) => `${i.label}: ${i.value}`).join(", ")}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--line)" strokeWidth="14" />
        {items.map((it) => {
          const len = (it.value / total) * C;
          const el = <circle key={it.label} cx="60" cy="60" r={R} fill="none" stroke={it.color} strokeWidth="14" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)" className="donut-seg" />;
          acc += len;
          return el;
        })}
        <text x="60" y="58" textAnchor="middle" className="donut-total">{total === 1 && !items.some((i) => i.value) ? 0 : total}</text>
        <text x="60" y="74" textAnchor="middle" className="axis">total</text>
      </svg>
      <ul className="legend">
        {items.map((it) => (
          <li key={it.label}><i style={{ background: it.color }} />{it.label}<strong>{it.value}</strong></li>
        ))}
      </ul>
    </div>
  );
}
