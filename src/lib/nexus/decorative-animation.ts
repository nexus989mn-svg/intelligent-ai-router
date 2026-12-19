/** Animações de fundo não devem disputar os eventos de digitação. */
export function createFrameLoop(options: {
  draw: (delta: number, now: number) => void;
  request: (callback: (now: number) => void) => number;
  cancel: (id: number) => void;
  now: () => number;
  fps?: number;
}) {
  let frame = 0;
  let active = false;
  let disposed = false;
  let last = options.now();
  const interval = 1000 / (options.fps ?? 24);
  const tick = (now: number) => {
    frame = 0;
    if (!active || disposed) return;
    if (now - last >= interval) {
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;
      options.draw(delta, now);
    }
    frame = options.request(tick);
  };
  return {
    setActive(value: boolean) {
      if (disposed || active === value) return;
      active = value;
      if (frame) options.cancel(frame);
      frame = 0;
      if (active) {
        last = options.now();
        frame = options.request(tick);
      }
    },
    dispose() {
      disposed = true;
      active = false;
      if (frame) options.cancel(frame);
      frame = 0;
    },
  };
}

/** Chamado apenas dentro de efeitos; não acessa o navegador durante SSR. */
export function animateDecoration(host: HTMLElement, draw: (delta: number, now: number) => void) {
  const loop = createFrameLoop({ draw, request: (callback) => window.requestAnimationFrame(callback), cancel: (id) => window.cancelAnimationFrame(id), now: () => performance.now() });
  let visible = host.getBoundingClientRect().width > 0;
  const update = () => {
    const focused = document.activeElement;
    const editing = focused instanceof HTMLElement && (focused.matches("input, textarea, select") || focused.isContentEditable);
    loop.setActive(visible && !document.hidden && !editing);
  };
  const observer = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? false;
    update();
  });
  observer.observe(host);
  document.addEventListener("visibilitychange", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", update);
  draw(0, performance.now());
  update();
  return () => {
    loop.dispose();
    observer.disconnect();
    document.removeEventListener("visibilitychange", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", update);
  };
}