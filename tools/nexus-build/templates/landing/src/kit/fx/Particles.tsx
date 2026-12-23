import { useEffect, useRef, type CSSProperties } from "react";
import { reducedMotion } from "../motion";

export type ParticleKind = "smoke" | "steam" | "flour" | "dust" | "embers" | "sparkle" | "snow" | "petals";

type P = { x: number; y: number; vx: number; vy: number; r: number; a: number; life: number; max: number; rot: number };

const LOOK: Record<ParticleKind, { size: [number, number]; speed: number; dir: "up" | "down"; blur: boolean; alpha: number; color: string }> = {
  smoke: { size: [40, 110], speed: 0.35, dir: "up", blur: true, alpha: 0.12, color: "200,200,200" },
  steam: { size: [20, 60], speed: 0.6, dir: "up", blur: true, alpha: 0.16, color: "255,255,255" },
  flour: { size: [1, 3], speed: 0.25, dir: "down", blur: false, alpha: 0.55, color: "250,245,235" },
  dust: { size: [1, 2.5], speed: 0.15, dir: "up", blur: false, alpha: 0.4, color: "255,240,210" },
  embers: { size: [1.2, 3.2], speed: 0.9, dir: "up", blur: false, alpha: 0.9, color: "255,140,40" },
  sparkle: { size: [1, 2.2], speed: 0.2, dir: "up", blur: false, alpha: 0.8, color: "255,255,255" },
  snow: { size: [1.5, 4], speed: 0.5, dir: "down", blur: false, alpha: 0.8, color: "255,255,255" },
  petals: { size: [4, 8], speed: 0.45, dir: "down", blur: false, alpha: 0.75, color: "240,160,180" },
};

/**
 * Partículas leves em canvas (fumaça, vapor, farinha, poeira, brasa, brilho, neve, pétalas).
 * Fica por cima ou por baixo do que você quiser (position absolute, ocupa o pai). Para sozinha fora da tela,
 * limita a 120 partículas (60 no celular) e, sem animação (reduced motion), desenha um quadro parado.
 */
export function Particles({
  kind = "dust",
  color,
  density = 60,
  className = "",
  style,
  intensity = 1,
}: {
  kind?: ParticleKind;
  /** "r,g,b" ou hex; padrão combina com o tipo */
  color?: string;
  density?: number;
  className?: string;
  style?: CSSProperties;
  /** 0–1: dá para ligar na rolagem (ex.: a fumaça some ao rolar) */
  intensity?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const level = useRef(intensity);
  level.current = intensity;
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const look = LOOK[kind] ?? LOOK.dust;
    const rgb = toRgb(color) ?? look.color;
    const small = window.innerWidth < 768;
    const max = Math.max(4, Math.min(small ? 60 : 120, Math.round(density * (small ? 0.5 : 1))));
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    const fit = () => {
      const b = cv.getBoundingClientRect();
      w = Math.max(1, b.width);
      h = Math.max(1, b.height);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const spawn = (anywhere: boolean): P => {
      const r = look.size[0] + Math.random() * (look.size[1] - look.size[0]);
      const up = look.dir === "up";
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : up ? h + r : -r,
        vx: (Math.random() - 0.5) * look.speed * 0.6,
        vy: (up ? -1 : 1) * look.speed * (0.5 + Math.random()),
        r,
        a: 0,
        life: 0,
        max: 240 + Math.random() * 360,
        rot: Math.random() * Math.PI,
      };
    };
    const parts: P[] = Array.from({ length: max }, () => spawn(true));
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const k = Math.max(0, Math.min(1, level.current));
      for (const p of parts) {
        const fade = Math.min(1, p.life / 40, (p.max - p.life) / 60);
        const a = look.alpha * fade * k;
        if (a <= 0.002) continue;
        if (look.blur) {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          g.addColorStop(0, `rgba(${rgb},${a})`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === "petals") {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${rgb},${a})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = `rgba(${rgb},${a})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    const step = () => {
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.life++;
        p.x += p.vx + Math.sin((p.life + i * 13) / 60) * 0.15;
        p.y += p.vy;
        p.rot += 0.01;
        if (look.blur) p.r += 0.08;
        if (p.life > p.max || p.y < -p.r * 2 || p.y > h + p.r * 2) parts[i] = spawn(false);
      }
      draw();
    };
    if (reducedMotion()) {
      draw();
      return;
    }
    let raf = 0;
    let on = false;
    const loop = () => {
      step();
      raf = on ? requestAnimationFrame(loop) : 0;
    };
    const io = new IntersectionObserver(([e]) => {
      on = e.isIntersecting && !document.hidden;
      if (on && !raf) raf = requestAnimationFrame(loop);
    });
    io.observe(cv);
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    return () => {
      on = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [kind, color, density]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`fx-particles ${className}`}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", ...style }}
    />
  );
}

function toRgb(c?: string) {
  if (!c) return null;
  if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(c)) return c;
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c.trim());
  if (!m) return null;
  const hex = m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1];
  const n = parseInt(hex, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
