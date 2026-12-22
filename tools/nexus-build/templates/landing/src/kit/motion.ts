import { useLayoutEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);
export { gsap, ScrollTrigger };

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animações de uma seção: criadas no escopo do elemento e desfeitas ao sair (sem vazamento, sem duplicar). */
export function useScene(ref: RefObject<HTMLElement>, build: (root: HTMLElement, mm: gsap.MatchMedia) => void, deps: unknown[] = []) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reducedMotion()) return;
    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => build(root, mm), root);
    // imagens carregando mudam alturas: recalcula as cenas
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh, { once: true });
    return () => {
      window.removeEventListener("load", refresh);
      mm.revert();
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
