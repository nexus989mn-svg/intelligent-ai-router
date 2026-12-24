// V59.5 — Modelo 3D do produto do cliente (.glb gerado pela Nexus com IA grátis ou enviado pelo dono).
// Gira com a rolagem e o visitante pode arrastar para girar. Sem modelo: mostra a foto (nunca quadro vazio).
import { createElement, useEffect, useRef, useState } from "react";
import { Media, mediaUrl } from "./Media";
import type { Media as M } from "./types";

type Props = { id: string; eyebrow?: string; title: string; text?: string; model?: { src?: string; alt: string; poster?: string }; points?: { title: string; text?: string }[] };

export default function Model3D({ id, eyebrow, title, text, model, points = [] }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  const src = model?.src ? mediaUrl(model.src) : "";
  useEffect(() => {
    if (!src) return;
    let alive = true;
    // o visualizador 3D só baixa quando a página tem modelo (site sem 3D fica leve)
    import("@google/model-viewer").then(() => alive && setReady(true)).catch(() => {});
    return () => { alive = false; };
  }, [src]);
  useEffect(() => {
    if (!ready || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onScroll = () => {
      const el = box.current, mv = viewer.current;
      if (!el || !mv) return;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
      mv.setAttribute("camera-orbit", `${-40 + p * 220}deg ${78 - p * 18}deg auto`);
    };
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => removeEventListener("scroll", onScroll);
  }, [ready]);
  const poster: M | undefined = model?.poster ? { src: model.poster, alt: model.alt } : undefined;
  return (
    <section id={id} className="kit-section kit-model3d">
      <div className="kit-model3d__stage" ref={box}>
        {src && ready
          ? createElement("model-viewer", {
              ref: viewer,
              src,
              alt: model?.alt ?? title,
              poster: model?.poster ? mediaUrl(model.poster) : undefined,
              "camera-controls": true,
              "touch-action": "pan-y",
              "interaction-prompt": "none",
              "shadow-intensity": "1",
              exposure: "1.05",
              "environment-image": "neutral",
              class: "kit-model3d__viewer",
            })
          : <Media media={poster} className="kit-model3d__poster" />}
        {src && <span className="kit-model3d__hint">arraste para girar</span>}
      </div>
      <div className="kit-model3d__copy">
        {eyebrow && <p className="kit-eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {text && <p className="kit-lead">{text}</p>}
        {points.length > 0 && <ul className="kit-model3d__points">{points.map((p, i) => <li key={i}><b>{p.title}</b>{p.text && <span>{p.text}</span>}</li>)}</ul>}
      </div>
    </section>
  );
}
