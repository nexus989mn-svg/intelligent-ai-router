// V39: os fundos animados (núcleo 3D e cosmos) são decoração. Eles não podem disputar o processador com a tela:
// desenham no máximo 30 quadros/s (24 no celular ou aparelho fraco), param enquanto a pessoa rola/arrasta
// (é aí que o desfoque dos painéis por cima custa caro) e voltam sozinhos logo depois.
let busyUntil = 0;
let installed = false;
let resizedAt = 0;

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const busy = () => {
    busyUntil = performance.now() + 220;
  };
  window.addEventListener("scroll", busy, { passive: true, capture: true });
  window.addEventListener("wheel", busy, { passive: true });
  window.addEventListener("touchmove", busy, { passive: true });
  // V47: digitando ou tocando, o fundo para (o teclado e a tela têm prioridade total)
  const typing = () => {
    busyUntil = performance.now() + 1200;
  };
  window.addEventListener("keydown", typing, { passive: true, capture: true });
  window.addEventListener("input", typing, { passive: true, capture: true });
  window.addEventListener("pointerdown", busy, { passive: true, capture: true });
  window.addEventListener("resize", () => (resizedAt = performance.now()), { passive: true });
}

/** Celular/aparelho fraco: o fundo fica parado (uma imagem) a não ser que a pessoa ligue os efeitos de propósito. */
export function calmMode() {
  if (typeof window === "undefined") return false;
  let explicit = false;
  try {
    explicit = localStorage.getItem("nexus:fx") === "on";
  } catch {
    /* sem storage */
  }
  return weakDevice() && !explicit;
}

export const weakDevice = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(max-width: 768px)").matches ||
    (navigator.hardwareConcurrency ?? 8) <= 4 ||
    ((navigator as any).deviceMemory ?? 8) <= 4);

/** Gate de quadros: devolve uma função que diz se este quadro deve ser desenhado. */
export function frameGate() {
  install();
  const minGap = 1000 / (weakDevice() ? 24 : 30);
  const calm = calmMode();
  let drawn = 0;
  let seenResize = 0;
  let lastDraw = 0;
  return (now: number) => {
    if (calm) {
      // desenha e congela; depois de girar a tela/redimensionar, redesenha uma vez
      if (resizedAt !== seenResize && now - resizedAt > 150) {
        seenResize = resizedAt;
        drawn = 0;
      }
      return drawn++ < 2;
    }
    if (now < busyUntil) return false;
    if (now - lastDraw < minGap) return false;
    lastDraw = now;
    return true;
  };
}
