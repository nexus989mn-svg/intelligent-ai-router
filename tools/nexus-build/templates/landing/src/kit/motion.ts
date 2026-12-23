import { useLayoutEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);
// a barra do navegador do celular aparecendo/sumindo não recalcula tudo (evita pulos e travadas)
ScrollTrigger.config({ ignoreMobileResize: true });
export { gsap, ScrollTrigger };

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- recálculo das cenas ----------
// Fontes e fotos que chegam depois mudam as alturas. Sem recalcular, o começo/fim das cenas presas fica
// errado e a cena pula. Recalcula (agrupado, no máximo 1x por quadro) quando: a página monta, as fontes
// terminam, cada foto carrega e a janela termina de carregar — mesmo que o "load" já tenha passado.
let queued = 0;
export function refreshScenes() {
  if (typeof window === "undefined" || queued) return;
  queued = requestAnimationFrame(() => {
    queued = 0;
    ScrollTrigger.refresh();
  });
}
let watching = false;
function watchLayout() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  refreshScenes();
  document.fonts?.ready.then(refreshScenes).catch(() => undefined);
  if (document.readyState !== "complete") window.addEventListener("load", refreshScenes, { once: true });
  // fotos (inclusive as que entram depois, com loading="lazy")
  document.addEventListener("load", (e) => { if ((e.target as HTMLElement)?.tagName === "IMG") refreshScenes(); }, true);
  if ("ResizeObserver" in window) {
    let last = document.body.scrollHeight;
    new ResizeObserver(() => {
      const h = document.body.scrollHeight;
      if (Math.abs(h - last) > 40) { last = h; refreshScenes(); }
    }).observe(document.body);
  }
}

/** Rolagem suave até uma âncora (menu). Feita aqui, e não no CSS, para não brigar com as cenas presas. */
export function scrollToHash(hash: string) {
  const el = hash && hash !== "#" ? document.querySelector<HTMLElement>(hash) : null;
  if (!el) return false;
  const y = el.getBoundingClientRect().top + window.scrollY - 64;
  window.scrollTo({ top: Math.max(0, y), behavior: reducedMotion() ? "auto" : "smooth" });
  history.replaceState(null, "", hash);
  return true;
}
let anchors = false;
function watchAnchors() {
  if (anchors || typeof window === "undefined") return;
  anchors = true;
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
    if (scrollToHash(a.getAttribute("href") ?? "")) e.preventDefault();
  });
}

/** Animações de uma seção: criadas no escopo do elemento e desfeitas ao sair (sem vazamento, sem duplicar). */
export function useScene(ref: RefObject<HTMLElement>, build: (root: HTMLElement, mm: gsap.MatchMedia) => void, deps: unknown[] = []) {
  useLayoutEffect(() => {
    watchAnchors();
    const root = ref.current;
    if (!root || reducedMotion()) return;
    watchLayout();
    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => build(root, mm), root);
    refreshScenes();
    return () => {
      mm.revert();
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
