import { useEffect, useRef, useState } from "react";
import { Media } from "../Media";
import { reducedMotion } from "../motion";
import type { Media as M } from "../types";

/**
 * Carrossel 3D em anel: arrasta (com inércia e encaixe), setas, teclado e pontos. Não prende a tela.
 * No celular vira um anel menor; sem animação, os cards ficam lado a lado com rolagem lateral.
 */
export function Ring3D({ items, label = "Galeria", className = "" }: { items: { media: M; title?: string; text?: string }[]; label?: string; className?: string }) {
  const n = Math.max(1, items.length);
  const step = 360 / n;
  const [angle, setAngle] = useState(0);
  const [flat, setFlat] = useState(false);
  const [small, setSmall] = useState(false);
  const drag = useRef<{ x: number; a: number; v: number; t: number } | null>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const angleRef = useRef(0);
  angleRef.current = angle;
  useEffect(() => {
    setFlat(reducedMotion() || n < 3);
    const f = () => setSmall(window.innerWidth < 768);
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [n]);
  const active = ((Math.round(-angle / step) % n) + n) % n;
  const go = (i: number) => setAngle(-i * step);
  const snap = (a: number) => Math.round(a / step) * step;
  const card = small ? 220 : 300;
  const radius = Math.round(card / 2 / Math.tan(Math.PI / n)) + (small ? 30 : 60);
  if (flat)
    return (
      <div className={`fx-ring fx-ring--flat ${className}`} role="region" aria-label={label}>
        {items.map((it, i) => (
          <figure key={i} className="fx-ring__card">
            <Media media={it.media} className="fx-fill" />
            {it.title ? <figcaption><strong>{it.title}</strong>{it.text ? <span>{it.text}</span> : null}</figcaption> : null}
          </figure>
        ))}
      </div>
    );
  return (
    <div
      className={`fx-ring ${className}`}
      role="region"
      aria-roledescription="carrossel"
      aria-label={label}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(active + 1);
        if (e.key === "ArrowLeft") go(active - 1);
      }}
    >
      <div
        className="fx-ring__stage"
        style={{ height: card * 1.35 + 40, perspective: small ? 900 : 1400 }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, a: angle, v: 0, t: performance.now() };
          if (ringRef.current) ringRef.current.style.transition = "none";
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const now = performance.now();
          const next = d.a + (e.clientX - d.x) * 0.25;
          d.v = 0.8 * d.v + 0.2 * ((next - angleRef.current) / Math.max(8, now - d.t));
          d.t = now;
          setAngle(next);
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (ringRef.current) ringRef.current.style.transition = "";
          setAngle((a) => snap(a + Math.max(-step, Math.min(step, (d?.v ?? 0) * 160))));
        }}
        onPointerCancel={() => {
          drag.current = null;
          setAngle((a) => snap(a));
        }}
      >
        <div ref={ringRef} className="fx-ring__ring" style={{ transform: `translateZ(${-radius}px) rotateY(${angle}deg)` }}>
          {items.map((it, i) => (
            <figure
              key={i}
              className={`fx-ring__card${i === active ? " is-on" : ""}`}
              style={{ width: card, transform: `rotateY(${i * step}deg) translateZ(${radius}px)` }}
              aria-hidden={i !== active}
            >
              <Media media={it.media} className="fx-fill" />
              {it.title ? <figcaption><strong>{it.title}</strong>{it.text ? <span>{it.text}</span> : null}</figcaption> : null}
            </figure>
          ))}
        </div>
      </div>
      <div className="fx-ring__nav">
        <button type="button" aria-label="Anterior" onClick={() => go(active - 1)}>‹</button>
        <span className="fx-ring__dots">
          {items.map((_, i) => (
            <button key={i} type="button" aria-label={`Ir para ${i + 1}`} className={i === active ? "is-on" : ""} onClick={() => go(i)} />
          ))}
        </span>
        <button type="button" aria-label="Próximo" onClick={() => go(active + 1)}>›</button>
      </div>
      <p className="fx-sr" aria-live="polite">{items[active]?.title ?? ""}</p>
    </div>
  );
}
