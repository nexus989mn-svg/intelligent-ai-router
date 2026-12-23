import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useScene, gsap, reducedMotion } from "../motion";
import { Media, mediaUrl } from "../Media";
import type { Media as M } from "../types";

// Técnicas de rolagem testadas. Cada uma: estado final sempre legível sem animação (reduced motion / antes do JS),
// só anima transform/opacity/clip-path, e no celular faz a mesma ideia com menos movimento.

type Cam = { scale?: number; x?: number; y?: number; rotate?: number };

/** Câmera andando na foto: zoom/pan suave ligado à rolagem (sem "foto dançando": um único movimento contínuo). */
export function CameraMove({
  media,
  from = { scale: 1.2 },
  to = { scale: 1 },
  height = "100vh",
  pin = false,
  eager = false,
  children,
  className = "",
  style,
}: {
  media: M;
  from?: Cam;
  to?: Cam;
  height?: string;
  pin?: boolean;
  eager?: boolean;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useScene(ref, (root, mm) => {
    const img = root.querySelector<HTMLElement>(".fx-cam__img");
    if (!img) return;
    const make = (k: number) => {
      const v = (c: Cam) => ({ scale: 1 + ((c.scale ?? 1) - 1) * k, xPercent: (c.x ?? 0) * k, yPercent: (c.y ?? 0) * k, rotate: (c.rotate ?? 0) * k });
      gsap.fromTo(img, v(from), {
        ...v(to),
        ease: "none",
        scrollTrigger: pin
          ? { trigger: root, start: "top top", end: "+=80%", scrub: 0.6, pin: true, anticipatePin: 1, invalidateOnRefresh: true }
          : { trigger: root, start: "top bottom", end: "bottom top", scrub: 0.6, invalidateOnRefresh: true },
      });
    };
    mm.add("(min-width: 768px)", () => make(1));
    mm.add("(max-width: 767px)", () => make(0.6));
  });
  return (
    <div ref={ref} className={`fx-cam ${className}`} style={{ position: "relative", overflow: "hidden", height, ...style }}>
      <div className="fx-cam__img" style={{ position: "absolute", inset: 0, willChange: "transform" }}>
        <Media media={media} eager={eager} className="fx-fill" />
      </div>
      {children ? <div style={{ position: "relative", zIndex: 1, height: "100%" }}>{children}</div> : null}
    </div>
  );
}

/** Profundidade: camadas que andam em velocidades diferentes (depth -1 = fundo devagar … 1 = frente rápido). */
export function DepthLayers({
  layers,
  height = "90vh",
  className = "",
  children,
}: {
  layers: { media?: M; node?: ReactNode; depth: number; className?: string; style?: CSSProperties }[];
  height?: string;
  className?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useScene(ref, (root, mm) => {
    const els = Array.from(root.querySelectorAll<HTMLElement>(".fx-depth__layer"));
    const make = (k: number) =>
      els.forEach((el) => {
        const d = Number(el.dataset.depth ?? 0);
        gsap.fromTo(el, { yPercent: d * 18 * k }, { yPercent: -d * 18 * k, ease: "none", scrollTrigger: { trigger: root, start: "top bottom", end: "bottom top", scrub: 0.5 } });
      });
    mm.add("(min-width: 768px)", () => make(1));
    mm.add("(max-width: 767px)", () => make(0.5));
  });
  return (
    <div ref={ref} className={`fx-depth ${className}`} style={{ position: "relative", overflow: "hidden", height }}>
      {layers.map((l, i) => (
        <div key={i} data-depth={l.depth} className={`fx-depth__layer ${l.className ?? ""}`} style={{ position: "absolute", inset: "-12% 0", ...l.style }}>
          {l.media ? <Media media={l.media} className="fx-fill" /> : l.node}
        </div>
      ))}
      {children ? <div style={{ position: "relative", zIndex: 2, height: "100%" }}>{children}</div> : null}
    </div>
  );
}

const SHAPES: Record<string, [string, string]> = {
  circle: ["circle(8% at 50% 50%)", "circle(75% at 50% 50%)"],
  inset: ["inset(30% 30% 30% 30% round 24px)", "inset(0% 0% 0% 0% round 0px)"],
  "wipe-up": ["inset(100% 0 0 0)", "inset(0% 0 0 0)"],
  "wipe-left": ["inset(0 0 0 100%)", "inset(0 0 0 0%)"],
  diagonal: ["polygon(0 0, 0 0, 0 100%, 0 100%)", "polygon(0 0, 120% 0, 100% 100%, 0 100%)"],
};

/** Revelar com máscara: a foto/cena aparece por um recorte que abre conforme rola (círculo, janela, cortina…). */
export function MaskReveal({
  media,
  shape = "circle",
  pin = true,
  height = "100vh",
  children,
  className = "",
}: {
  media?: M;
  shape?: keyof typeof SHAPES;
  pin?: boolean;
  height?: string;
  children?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [a, b] = SHAPES[shape] ?? SHAPES.circle;
  useScene(ref, (root, mm) => {
    const el = root.querySelector<HTMLElement>(".fx-mask__in");
    if (!el) return;
    const make = (len: string, p: boolean) =>
      gsap.fromTo(el, { clipPath: a }, { clipPath: b, ease: "none", scrollTrigger: p ? { trigger: root, start: "top top", end: len, scrub: 0.6, pin: true, anticipatePin: 1, invalidateOnRefresh: true } : { trigger: root, start: "top 85%", end: "top 15%", scrub: 0.6 } });
    mm.add("(min-width: 768px)", () => make("+=90%", pin));
    mm.add("(max-width: 767px)", () => make("+=50%", false));
  });
  return (
    <div ref={ref} className={`fx-mask ${className}`} style={{ position: "relative", height, overflow: "hidden" }}>
      <div className="fx-mask__in" style={{ position: "absolute", inset: 0, clipPath: b }}>
        {media ? <Media media={media} className="fx-fill" /> : null}
        {children ? <div style={{ position: "absolute", inset: 0 }}>{children}</div> : null}
      </div>
    </div>
  );
}

/** Troca de fotos com transição na rolagem (tela presa): cada foto entra por cima da anterior, a legenda acompanha. */
export function Crossfade({
  items,
  className = "",
}: {
  items: { media: M; title?: string; text?: string }[];
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useScene(
    ref,
    (root, mm) => {
      const pics = Array.from(root.querySelectorAll<HTMLElement>(".fx-xf__pic"));
      if (pics.length < 2) return;
      mm.add("(min-width: 768px)", () => {
        gsap.set(pics.slice(1), { opacity: 0, scale: 1.06 });
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root,
            start: "top top",
            end: `+=${pics.length * 60}%`,
            scrub: 0.6,
            pin: true,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: (s) => setActive(Math.min(pics.length - 1, Math.floor(s.progress * pics.length * 0.999))),
          },
        });
        pics.slice(1).forEach((p, i) => tl.to(p, { opacity: 1, scale: 1, duration: 1, ease: "power2.inOut" }, i + 0.3));
      });
    },
    [items.length],
  );
  return (
    <div ref={ref} className={`fx-xf ${className}`}>
      <div className="fx-xf__stage">
        {items.map((it, i) => (
          <figure key={i} className="fx-xf__pic">
            <Media media={it.media} className="fx-fill" />
            {it.title || it.text ? (
              <figcaption className={`fx-xf__cap${i === active ? " is-on" : ""}`}>
                {it.title ? <strong>{it.title}</strong> : null}
                {it.text ? <span>{it.text}</span> : null}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
    </div>
  );
}

/**
 * Montagem em camadas: cada parte entra de um lado e encaixa no lugar, em ordem, conforme rola
 * (ingredientes da pizza, camadas do bolo, peças de um produto, etapas de uma obra).
 */
export function StackAssemble({
  base,
  layers,
  title,
  className = "",
}: {
  base?: M;
  layers: { media?: M; node?: ReactNode; label?: string; from?: "top" | "bottom" | "left" | "right"; style?: CSSProperties }[];
  title?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useScene(
    ref,
    (root, mm) => {
      const parts = Array.from(root.querySelectorAll<HTMLElement>(".fx-stack__layer"));
      const labels = Array.from(root.querySelectorAll<HTMLElement>(".fx-stack__label"));
      const off = (from: string | undefined, k: number) =>
        from === "left" ? { xPercent: -80 * k } : from === "right" ? { xPercent: 80 * k } : from === "bottom" ? { yPercent: 80 * k } : { yPercent: -80 * k };
      const make = (k: number, len: string) => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: root, start: "top top", end: len, scrub: 0.7, pin: true, anticipatePin: 1, invalidateOnRefresh: true } });
        parts.forEach((p, i) => {
          tl.fromTo(p, { ...off(p.dataset.from, k), opacity: 0, rotate: (i % 2 ? 1 : -1) * 6 * k }, { xPercent: 0, yPercent: 0, opacity: 1, rotate: 0, duration: 1, ease: "back.out(1.2)" }, i);
          if (labels[i]) tl.fromTo(labels[i], { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.6 }, i + 0.3);
        });
      };
      mm.add("(min-width: 768px)", () => make(1, `+=${Math.max(2, parts.length) * 45}%`));
      mm.add("(max-width: 767px)", () => make(0.6, `+=${Math.max(2, parts.length) * 25}%`));
    },
    [layers.length],
  );
  return (
    <div ref={ref} className={`fx-stack ${className}`}>
      {title ? <div className="fx-stack__title">{title}</div> : null}
      <div className="fx-stack__frame">
        {base ? <Media media={base} className="fx-fill" /> : null}
        {layers.map((l, i) => (
          <div key={i} className="fx-stack__layer" data-from={l.from ?? "top"} style={l.style}>
            {l.media ? <Media media={l.media} className="fx-fill fx-contain" /> : l.node}
          </div>
        ))}
      </div>
      <ol className="fx-stack__labels">
        {layers.map((l, i) => (l.label ? <li key={i} className="fx-stack__label">{l.label}</li> : null))}
      </ol>
    </div>
  );
}

/** Sequência de quadros (vídeo controlado pela rolagem) desenhada em canvas. Precisa de 12+ quadros do mesmo enquadramento. */
export function FrameSequence({ frames, alt = "", length = "+=150%", className = "" }: { frames: string[]; alt?: string; length?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const imgs = useRef<HTMLImageElement[]>([]);
  const cur = useRef(0);
  const paint = (i: number) => {
    const c = cv.current;
    const ctx = c?.getContext("2d");
    let im = imgs.current[i];
    for (let j = i; (!im || !im.complete) && j >= 0; j--) im = imgs.current[j];
    if (!c || !ctx || !im || !im.complete || !im.naturalWidth) return;
    const b = c.getBoundingClientRect();
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (c.width !== Math.round(b.width * dpr)) {
      c.width = Math.round(b.width * dpr);
      c.height = Math.round(b.height * dpr);
    }
    const s = Math.max(c.width / im.naturalWidth, c.height / im.naturalHeight);
    const w = im.naturalWidth * s;
    const h = im.naturalHeight * s;
    ctx.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h);
  };
  useEffect(() => {
    // carrega os quadros só quando a cena chega perto (não pesa a abertura do site)
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const list = reducedMotion() ? [frames[frames.length - 1]] : frames;
        imgs.current = list.map((src, i) => {
          const im = new Image();
          im.decoding = "async";
          im.onload = () => i === cur.current && paint(i);
          im.src = mediaUrl(src);
          return im;
        });
        if (reducedMotion()) cur.current = 0;
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames.join("|")]);
  useScene(
    ref,
    (root) => {
      const o = { f: 0 };
      gsap.to(o, {
        f: frames.length - 1,
        ease: "none",
        snap: "f",
        scrollTrigger: { trigger: root, start: "top top", end: length, scrub: 0.4, pin: true, anticipatePin: 1, invalidateOnRefresh: true },
        onUpdate: () => {
          cur.current = Math.round(o.f);
          paint(cur.current);
        },
      });
    },
    [frames.length],
  );
  return (
    <div ref={ref} className={`fx-seq ${className}`} style={{ position: "relative", height: "100vh" }}>
      <canvas ref={cv} role="img" aria-label={alt} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}
