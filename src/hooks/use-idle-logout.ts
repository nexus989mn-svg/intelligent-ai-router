// Logout automático após inatividade no painel (padrão 30 min).
import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const KEY = "nexus:last-activity";

export function useIdleLogout(minutes = 30) {
  const navigate = useNavigate();
  useEffect(() => {
    const limit = minutes * 60_000;
    const mark = () => {
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* storage indisponível */
      }
    };
    const read = () => {
      try {
        return Number(localStorage.getItem(KEY) || Date.now());
      } catch {
        return Date.now();
      }
    };
    mark();
    let lastWrite = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite > 15_000) {
        lastWrite = now;
        mark();
      }
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const id = window.setInterval(async () => {
      if (Date.now() - read() > limit) {
        window.clearInterval(id);
        await supabase.auth.signOut();
        toast.message("Sessão encerrada por inatividade");
        navigate({ to: "/auth" });
      }
    }, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(id);
    };
  }, [minutes, navigate]);
}
