// Fundo cinematográfico da Nexus: vórtice de dados (dourado/ciano), cascata de código
// e fórmulas douradas orbitando. Canvas 2D leve: DPR limitado, pausa fora da tela/aba
// oculta e quadro estático quando o sistema pede menos movimento.
import { useEffect, useRef } from "react";
import { frameGate, weakDevice } from "./fx-gate";

const DIGITS = "0123456789";
const GLYPHS = "01∑∫λπΔ∞≈√∂φψΩ{}[]<>/=+*#";
const FORMULAS = [
  "S = r · e(t)",
  "∑ tokens → Δ latência",
  "R(a,b,t) → Δr",
  "fila₀ → fila₁ → fila₂",
  "I₀ → ΔI → (I₁ + I₂) = S",
  "λ · rotação = ∞",
  "nexus(auto) ⇒ melhor provedor",
  "∫ requisição dt",
];

type Ring = {
  r: number;
  speed: number;
  glyphs: { a: number; ch: string; gold: boolean; size: number }[];
};
type Drop = { x: number; y: number; speed: number; len: number; gold: boolean };

export interface NexusCosmosProps {
  /** centro do vórtice em fração da tela */
  cx?: number;
  cy?: number;
  /** 0..1 — densidade geral */
  intensity?: number;
  /** muda a cada nova atividade para acelerar o núcleo (reação a requisições) */
  pulseKey?: number | string;
  className?: string;
}

export function NexusCosmos({
  cx = 0.5,
  cy = 0.42,
  intensity = 1,
  pulseKey,
  className = "",
}: NexusCosmosProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const boostRef = useRef(0);
  const firstPulse = useRef(true);

  useEffect(() => {
    if (firstPulse.current) {
      firstPulse.current = false;
      return;
    }
    boostRef.current = 1;
  }, [pulseKey]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let w = 0,
      h = 0,
      dpr = 1;
    let rings: Ring[] = [];
    let drops: Drop[] = [];
    let raf = 0;
    let visible = true;
    let last = performance.now();
    let t = 0;

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, weakDevice() ? 1 : 1.25);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const maxR = Math.hypot(w, h) * 0.62;
      const ringCount = Math.round(11 * intensity);
      rings = [];
      for (let i = 0; i < ringCount; i++) {
        const r = 26 + (i / ringCount) ** 1.35 * maxR;
        const count = Math.max(8, Math.round((r * 2 * Math.PI) / (18 + i * 2.2)));
        const glyphs = Array.from({ length: count }, (_, k) => {
          const pool = Math.random() < 0.55 ? DIGITS : GLYPHS;
          return {
            a: (k / count) * Math.PI * 2 + Math.random() * 0.2,
            ch: pool[Math.floor(Math.random() * pool.length)] ?? "0",
            gold: Math.random() < 0.38,
            size: 8 + Math.random() * (3 + i * 0.6),
          };
        });
        rings.push({ r, speed: (0.05 + 0.32 / (i + 1)) * (i % 2 ? -1 : 1), glyphs });
      }
      const cols = Math.round((w / 22) * 0.55 * intensity);
      drops = Array.from({ length: cols }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        speed: 24 + Math.random() * 60,
        len: 6 + Math.floor(Math.random() * 14),
        gold: Math.random() < 0.25,
      }));
    };

    const draw = (dt: number) => {
      const boost = boostRef.current;
      boostRef.current = Math.max(0, boost - dt * 0.6);
      const speedMul = 1 + boost * 5;
      t += dt * speedMul;

      ctx.clearRect(0, 0, w, h);
      const ox = w * cx,
        oy = h * cy;

      // brilho do núcleo
      const core = ctx.createRadialGradient(
        ox,
        oy,
        0,
        ox,
        oy,
        Math.min(w, h) * (0.28 + boost * 0.08),
      );
      core.addColorStop(0, `rgba(255,226,122,${0.22 + boost * 0.25})`);
      core.addColorStop(0.35, "rgba(95,227,255,0.06)");
      core.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, w, h);

      // cascata de código
      ctx.font = "12px 'JetBrains Mono', ui-monospace, monospace";
      ctx.textAlign = "center";
      for (const d of drops) {
        d.y += d.speed * dt * (1 + boost * 2);
        if (d.y - d.len * 14 > h) {
          d.y = -Math.random() * 120;
          d.x = Math.random() * w;
        }
        for (let k = 0; k < d.len; k++) {
          const y = d.y - k * 14;
          if (y < -14 || y > h + 14) continue;
          const alpha = (1 - k / d.len) * 0.16;
          ctx.fillStyle = d.gold ? `rgba(255,210,63,${alpha})` : `rgba(95,227,255,${alpha})`;
          const ch = GLYPHS[(Math.floor(y / 14) + k + Math.floor(d.x)) % GLYPHS.length];
          ctx.fillText(ch, d.x, y);
        }
      }

      // vórtice: anéis em perspectiva (achatados) girando
      const tilt = 0.58;
      for (let i = 0; i < rings.length; i++) {
        const ring = rings[i];
        const fade = 1 - i / rings.length;
        for (const gl of ring.glyphs) {
          const a = gl.a + t * ring.speed;
          const x = ox + Math.cos(a) * ring.r;
          const y = oy + Math.sin(a) * ring.r * tilt;
          if (x < -30 || x > w + 30 || y < -30 || y > h + 30) continue;
          const depth = (Math.sin(a) + 1) / 2; // frente mais brilhante
          const alpha = (0.08 + depth * 0.4) * (0.2 + fade * 0.6);
          ctx.font = `${Math.round(gl.size * (0.7 + depth * 0.5))}px 'Space Grotesk', ui-sans-serif, sans-serif`;
          ctx.fillStyle = gl.gold
            ? `rgba(255,214,90,${alpha})`
            : `rgba(120,232,255,${alpha * 0.9})`;
          ctx.fillText(gl.ch, x, y);
        }
        // linha do anel
        ctx.strokeStyle = `rgba(255,210,63,${0.05 * fade})`;
        ctx.beginPath();
        ctx.ellipse(ox, oy, ring.r, ring.r * tilt, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // fórmulas douradas em espiral
      ctx.font = "italic 13px 'Space Grotesk', ui-sans-serif, sans-serif";
      for (let i = 0; i < FORMULAS.length; i++) {
        const a = t * 0.07 + (i / FORMULAS.length) * Math.PI * 2;
        const r = Math.min(w, h) * (0.22 + (i % 3) * 0.1);
        const x = ox + Math.cos(a) * r * 1.25;
        const y = oy + Math.sin(a) * r * tilt;
        const depth = (Math.sin(a) + 1) / 2;
        ctx.fillStyle = `rgba(255,220,120,${0.05 + depth * 0.22})`;
        ctx.fillText(FORMULAS[i], x, y);
      }
    };

    const gate = frameGate();
    const loop = (now: number) => {
      if (visible && !document.hidden && gate(now)) {
        draw(Math.min(0.06, (now - last) / 1000));
        last = now;
      } else if (now - last > 200) last = now - 50;
      raf = requestAnimationFrame(loop);
    };

    build();
    if (reduce) {
      t = 12;
      draw(0);
    } else {
      raf = requestAnimationFrame(loop);
    }

    const ro = new ResizeObserver(() => {
      build();
      if (reduce) draw(0);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [cx, cy, intensity]);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none ${className}`} />;
}
