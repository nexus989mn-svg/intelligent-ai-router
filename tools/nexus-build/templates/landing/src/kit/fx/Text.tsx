import { createElement, useRef, useState, useEffect } from "react";
import { useScene, gsap, reducedMotion } from "../motion";

/**
 * Texto em coreografia: palavras (ou letras) entram uma a uma. Leitor de tela lê a frase inteira.
 * mode "enter" = quando aparece; "scroll" = acompanha a rolagem (acende palavra por palavra).
 */
export function SplitText({
  text,
  as = "h2",
  by = "word",
  mode = "enter",
  className = "",
}: {
  text: string;
  as?: "h1" | "h2" | "h3" | "p" | "span";
  by?: "word" | "char";
  mode?: "enter" | "scroll";
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const parts = by === "char" ? Array.from(text) : text.split(/(\s+)/);
  useScene(
    ref,
    (root) => {
      const bits = root.querySelectorAll<HTMLElement>(".fx-split__bit");
      if (mode === "scroll")
        gsap.fromTo(bits, { opacity: 0.18 }, { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: root, start: "top 80%", end: "bottom 45%", scrub: 0.5 } });
      else
        // sem máscara (overflow) — o teste do navegador via a palavra escondida como "texto cortado"
        gsap.fromTo(bits, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: "expo.out", stagger: by === "char" ? 0.02 : 0.06, scrollTrigger: { trigger: root, start: "top 85%", once: true } });
    },
    [text, by, mode],
  );
  return createElement(
    as,
    { ref, className: `fx-split ${className}`, "aria-label": text },
    parts.map((p, i) =>
      /^\s+$/.test(p) ? (
        " "
      ) : (
        <span key={i} aria-hidden="true" style={{ display: "inline-block", verticalAlign: "top" }}>
          <span className="fx-split__bit" style={{ display: "inline-block" }}>
            {p}
          </span>
        </span>
      ),
    ),
  );
}

/** Número que conta até o valor quando aparece (48h, 450°C, 10 anos…). Sem animação mostra o valor final. */
export function Counter({ to, from = 0, prefix = "", suffix = "", duration = 1.6, className = "" }: { to: number; from?: number; prefix?: string; suffix?: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(to);
  useEffect(() => {
    if (!reducedMotion()) setN(from);
  }, [from, to]);
  useScene(
    ref,
    (root) => {
      const o = { v: from };
      gsap.to(o, { v: to, duration, ease: "power2.out", scrollTrigger: { trigger: root, start: "top 85%", once: true }, onUpdate: () => setN(Math.round(o.v)) });
    },
    [to, from],
  );
  return (
    <span ref={ref} className={`fx-counter ${className}`} aria-label={`${prefix}${to}${suffix}`}>
      <span aria-hidden="true">
        {prefix}
        {n.toLocaleString("pt-BR")}
        {suffix}
      </span>
    </span>
  );
}
