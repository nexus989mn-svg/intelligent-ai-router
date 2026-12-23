// V59 — Cena de imersão: o resultado do cliente (um bolo, um corte, um desenho…) se CONSTRÓI na rolagem.
// 1) as linhas do resultado se desenham (traçadas da própria foto, no navegador), com a ferramenta do ofício na ponta;
// 2) a cor/foto aparece por hachura, etapa por etapa; 3) os produtos usados chegam em volta.
// A IA só escreve as etapas; o desenho, o traço e a animação são deste componente (testado).
import { useEffect, useRef, useState } from "react";
import type { Media } from "./types";
import { reducedMotion } from "./motion";

/** kind: linhas (o resultado se desenha) · cor (se pinta) · camada (uma foto entra por cima) · revelar (foto nova varre a anterior).
 *  tool: foto do PRÓPRIO cliente que "trabalha" na etapa (segue a ponta). Sem foto, só a anotação. */
export type ImmersionStage = { title: string; text: string; label?: string; kind?: "linhas" | "cor" | "camada" | "revelar"; media?: Media; tool?: Media };
export type ImmersionItem = { label: string; media?: Media };
type Props = { id: string; eyebrow?: string; title: string; subtitle?: string; result: Media; stages: ImmersionStage[]; items?: ImmersionItem[] };

const W = 600;

// ---------- traço: bordas da foto viram linhas (Sobel + caminhos + simplificação) ----------
function traceImage(img: HTMLImageElement, w: number) {
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d", { willReadFrequently: true });
  if (!c) return { h, lines: [] as string[] };
  c.filter = "blur(1.2px)";
  c.drawImage(img, 0, 0, w, h);
  const px = c.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
  const mag = new Float32Array(w * h);
  const all: number[] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
      const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
      mag[i] = Math.hypot(gx, gy);
      if ((x + y) % 7 === 0) all.push(mag[i]);
    }
  all.sort((a, b) => a - b);
  const thr = Math.max(40, all[Math.floor(all.length * 0.9)] ?? 80);
  const on = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) on[i] = mag[i] > thr ? 1 : 0;
  // afina: mantém só o pixel mais forte na direção vizinha (linha de 1 px)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!on[i]) continue;
      if ((mag[i - 1] > mag[i] && mag[i + 1] > 0 && on[i - 1]) || (mag[i - w] > mag[i] && on[i - w])) on[i] = 0;
    }
  const seen = new Uint8Array(w * h);
  const chains: [number, number][][] = [];
  const nb = [1, w + 1, w, w - 1, -1, -w - 1, -w, -w + 1];
  for (let i = 0; i < w * h; i++) {
    if (!on[i] || seen[i]) continue;
    const ch: [number, number][] = [];
    let cur = i;
    while (cur >= 0) {
      seen[cur] = 1;
      ch.push([cur % w, Math.floor(cur / w)]);
      let nxt = -1;
      for (const d of nb) {
        const j = cur + d;
        if (j > 0 && j < w * h && on[j] && !seen[j]) { nxt = j; break; }
      }
      cur = nxt;
    }
    if (ch.length > 14) chains.push(ch);
  }
  const simplify = (pts: [number, number][], eps: number): [number, number][] => {
    if (pts.length < 3) return pts;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    let dmax = 0, k = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i];
      const d = Math.abs((b[1] - a[1]) * x - (b[0] - a[0]) * y + b[0] * a[1] - b[1] * a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
      if (d > dmax) (dmax = d), (k = i);
    }
    return dmax > eps ? [...simplify(pts.slice(0, k + 1), eps).slice(0, -1), ...simplify(pts.slice(k), eps)] : [a, b];
  };
  const lines = chains
    .sort((a, b) => b.length - a.length)
    .slice(0, 170)
    .map((ch) => simplify(ch, 1.3))
    .filter((p) => p.length > 1)
    // ordem de desenho: de cima para baixo, como alguém faria
    .sort((a, b) => a[0][1] - b[0][1])
    .map((p) => {
      let d = `M${p[0][0]} ${p[0][1]}`;
      for (let i = 1; i < p.length; i++) {
        const [x, y] = p[i];
        const [px0, py0] = p[i - 1];
        d += ` Q${px0} ${py0} ${(px0 + x) / 2} ${(py0 + y) / 2}`;
      }
      const [lx, ly] = p[p.length - 1];
      return `${d} L${lx} ${ly}`;
    });
  return { h, lines };
}

export default function Immersion({ id, eyebrow, title, subtitle, result, stages, items = [] }: Props) {
  const root = useRef<HTMLElement>(null);
  const [art, setArt] = useState<{ h: number; lines: string[] } | null>(null);
  const [p, setP] = useState(0);
  const [measured, setMeasured] = useState(false);
  const lens = useRef<number[]>([]);
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const hatch = useRef<SVGPathElement>(null);
  const hatchLen = useRef(1);
  const n = Math.max(2, stages.length);
  // sem tipo informado: primeira metade desenha, segunda pinta (como antes)
  const kinds = stages.map((s, i) => s.kind ?? (i < Math.max(1, Math.floor(n / 2)) ? "linhas" : "cor"));
  const nLine = kinds.filter((k) => k === "linhas").length;
  const nFill = kinds.filter((k) => k === "cor").length;

  // traça a foto do resultado uma vez
  useEffect(() => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try { setArt(traceImage(img, W)); } catch { setArt({ h: Math.round((img.naturalHeight / img.naturalWidth) * W) || 750, lines: [] }); }
    };
    img.onerror = () => setArt({ h: 750, lines: [] });
    img.src = result.src;
  }, [result.src]);

  // mede os traços depois de desenhar
  useEffect(() => {
    lens.current = paths.current.map((el) => (el ? el.getTotalLength() : 0));
    hatchLen.current = hatch.current?.getTotalLength() ?? 1;
    if (art) setMeasured(true);
  }, [art]);

  // progresso da rolagem (a cena fica presa enquanto rola)
  useEffect(() => {
    if (reducedMotion()) { setP(1); return; }
    let raf = 0;
    const tick = () => {
      const el = root.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const v = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - window.innerHeight)));
        setP((old) => (Math.abs(old - v) > 0.0008 ? v : old));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const H = art?.h ?? 750;
  const span = 0.96 / n; // cada etapa tem a sua fatia da rolagem
  const stage = Math.min(n - 1, Math.floor(Math.min(p, 0.9599) / span));
  const local = (i: number) => Math.max(0, Math.min(1, (p - i * span) / span));
  const done = p > 0.97;
  // linhas: soma das etapas "linhas"; cor: soma das etapas "cor"
  const sumOf = (k: string) => {
    const idx = kinds.map((x, i) => (x === k ? i : -1)).filter((i) => i >= 0);
    return idx.length ? idx.reduce((s, i) => s + local(i), 0) / idx.length : 0;
  };
  const lp = sumOf("linhas");
  const fp = sumOf("cor");
  const kind = kinds[stage];
  const lt = local(stage);

  // onde está a ponta (para a ferramenta e a anotação)
  let tip: { x: number; y: number } | null = null;
  const total = lens.current.reduce((s, x) => s + x, 0) || 1;
  let left = lp * total;
  const offsets = lens.current.map((L, i) => {
    const d = Math.max(0, Math.min(L, left));
    left -= L;
    if (kind === "linhas" && !tip && d > 0 && d < L && paths.current[i]) {
      const pt = paths.current[i]!.getPointAtLength(d);
      tip = { x: pt.x, y: pt.y };
    }
    return L - d;
  });
  const hatchDone = fp * hatchLen.current;
  if (kind === "cor" && lt > 0 && lt < 1 && hatch.current) {
    const pt = hatch.current.getPointAtLength(hatchDone);
    tip = { x: pt.x, y: pt.y };
  }
  if (kind === "camada" && lt > 0 && lt < 1) tip = { x: W * 0.62, y: H * (0.15 + 0.5 * lt) };
  if (kind === "revelar" && lt > 0 && lt < 1) tip = { x: W * lt, y: H * (0.3 + 0.4 * Math.sin(lt * Math.PI)) };
  const cur = stages[stage];
  const colorOn = kinds.some((k, i) => k !== "linhas" && local(i) > 0);
  // hachura: zigue-zague que cobre a foto toda
  const step = 34;
  let z = `M-20 -20`;
  for (let y = -20, k = 0; y < H + 40; y += step, k++) z += ` L${k % 2 ? -20 : W + 20} ${y + step}`;
  const zoom = 1 + 0.06 * Math.sin(Math.PI * Math.min(1, p / 0.97));
  const anyLines = nLine > 0;

  return (
    <section ref={root} id={id} className="kit-imm" style={{ height: `${(n + 1) * 95}vh` }}>
      <div className={`kit-imm__stage${colorOn && !done ? " is-color" : ""}`}>
        <div className="kit-imm__head">
          {eyebrow && <p className="kit-eyebrow">{eyebrow}</p>}
          <h2>{title}</h2>
          {subtitle && <p className="kit-lead">{subtitle}</p>}
        </div>
        <div className="kit-imm__art" style={{ transform: `scale(${zoom.toFixed(4)})` }}>
          <svg viewBox={`-30 -30 ${W + 60} ${H + 60}`} role="img" aria-label={result.alt}>
            <defs>
              <mask id={`${id}-m`}>
                <path ref={hatch} d={z} fill="none" stroke="#fff" strokeWidth={step * 1.6} strokeLinecap="round"
                  style={{ strokeDasharray: `${hatchLen.current} ${hatchLen.current}`, strokeDashoffset: hatchLen.current - hatchDone, opacity: measured ? 1 : 0 }} />
              </mask>
            </defs>
            <rect x="-14" y="-14" width={W + 28} height={H + 28} rx="10" className="kit-imm__paper" />
            {nFill > 0 || !anyLines ? <image href={result.src} x="0" y="0" width={W} height={H} preserveAspectRatio="xMidYMid slice" mask={nFill > 0 ? `url(#${id}-m)` : undefined} style={{ opacity: nFill > 0 ? 1 : 0 }} /> : null}
            {/* camadas e revelações: fotos do cliente entrando por cima, na ordem das etapas */}
            {stages.map((st, i) => {
              const k = kinds[i];
              if ((k !== "camada" && k !== "revelar") || !st.media?.src) return null;
              const t = local(i);
              if (k === "camada")
                return <image key={i} href={st.media.src} x="0" y="0" width={W} height={H} preserveAspectRatio="xMidYMid slice"
                  style={{ opacity: Math.min(1, t * 2.2), transform: `translateY(${((1 - t) * -0.18 * H).toFixed(1)}px)`, filter: `drop-shadow(0 ${(18 * (1 - t)).toFixed(1)}px 16px rgb(0 0 0 / .3))` }} />;
              return (
                <g key={i}>
                  <clipPath id={`${id}-r${i}`}><rect x="0" y="0" width={Math.max(0, W * t)} height={H} /></clipPath>
                  <image href={st.media.src} x="0" y="0" width={W} height={H} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}-r${i})`} />
                  {t > 0 && t < 1 && <rect x={W * t - 2} y="0" width="4" height={H} fill="var(--accent)" />}
                </g>
              );
            })}
            <g className="kit-imm__lines" style={{ opacity: !measured || !anyLines ? 0 : colorOn ? Math.max(0.15, 1 - Math.max(fp, 0.5) * 1.2) : 1 }}>
              {(art?.lines ?? []).map((d, i) => (
                <path key={i} ref={(el) => (paths.current[i] = el)} d={d}
                  style={{ strokeDasharray: `${lens.current[i] ?? 0} ${lens.current[i] ?? 0}`, strokeDashoffset: offsets[i] ?? lens.current[i] ?? 0 }} />
              ))}
            </g>
            {tip && !done && (
              <g transform={`translate(${(tip as { x: number }).x} ${(tip as { y: number }).y})`} className="kit-imm__tool">
                {cur?.tool?.src && <image href={cur.tool.src} x="-8" y="-150" width="150" height="150" preserveAspectRatio="xMidYMid meet" style={{ transform: "rotate(-18deg)" }} />}
                {!cur?.tool?.src && <circle r="9" fill="var(--accent)" stroke="var(--bg)" strokeWidth="3" />}
                {cur?.label && <text x={cur?.tool?.src ? 150 : 22} y={cur?.tool?.src ? -120 : -18} className="kit-imm__note">{cur.label}</text>}
              </g>
            )}
          </svg>
          {items.length > 0 && (
            <ul className={`kit-imm__items${done ? " is-in" : ""}`} aria-label="Produtos usados">
              {items.slice(0, 6).map((it, i) => (
                <li key={i} style={{ transitionDelay: `${i * 90}ms` }}>
                  {it.media?.src ? <img src={it.media.src} alt={it.media.alt || it.label} loading="lazy" /> : null}
                  <span>{it.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <ol className="kit-imm__steps">
          {stages.map((s, i) => (
            <li key={i} className={i === stage && !done ? "is-on" : i < stage || done ? "is-done" : ""}>
              <b>{s.title}</b>
              <span>{s.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
