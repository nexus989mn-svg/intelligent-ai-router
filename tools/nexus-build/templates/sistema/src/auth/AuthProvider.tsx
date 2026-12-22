import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type Auth = { session: Session | null; loading: boolean; signOut: () => Promise<void>; enterDemo: () => void };
const Ctx = createContext<Auth>({ session: null, loading: true, signOut: async () => {}, enterDemo: () => {} });

/** Sem Supabase configurado: sessão de demonstração (só nesta aba), para ver e testar as telas. */
const demoSession = { user: { id: "demo", email: "demonstração" } } as unknown as Session;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!supabase) return setLoading(false);
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const signOut = async () => {
    if (!supabase) return setSession(null);
    await supabase.auth.signOut();
  };
  const enterDemo = () => {
    if (!supabase) setSession(demoSession);
  };
  return <Ctx.Provider value={{ session, loading, signOut, enterDemo }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
