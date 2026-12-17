// Despertador automático do OmniRoute: ao abrir a Nexus (chat ou painel) e a cada 5 minutos
// enquanto a aba estiver aberta e visível, manda um sinal leve (só lista modelos) para o
// servidor dele não dormir. Ninguém precisa apertar nada.
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { aiWakeOmniRoute } from "@/lib/nexus/ai.functions";

const KEY = "nexus:omni-wake";
const EVERY = 5 * 60_000;

export function shouldWake(last: number, now: number, every = EVERY) {
  return !Number.isFinite(last) || now - last >= every;
}

export function useOmniAutoWake() {
  const wake = useServerFn(aiWakeOmniRoute);
  useEffect(() => {
    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const last = Number(localStorage.getItem(KEY) || 0);
        if (!shouldWake(last, Date.now())) return;
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* sem storage: manda mesmo assim */
      }
      wake().catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 60_000);
    const onVis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [wake]);
}
