import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { myAccess } from "@/lib/nexus/members.functions";
import { NexusChatPanel } from "@/components/nexus/NexusChatPanel";
import { NexoMascot } from "@/components/nexus/NexoMascot";

export const Route = createFileRoute("/_authenticated/nexus")({
  head: () => ({
    meta: [
      { title: "Nexus IA" },
      { name: "description", content: "Nexus IA — conversa, agentes, skills e ferramentas." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NexusPage,
});


// V42.1: se a checagem nova falhar por qualquer motivo, o ADMIN nunca fica trancado do lado de fora.
async function accessOrAdmin(fn: () => Promise<any>, userId: string) {
  const acc = await fn().catch((e: any) => {
    console.error("[Nexus] myAccess falhou:", e?.message ?? e);
    return null;
  });
  if (acc?.hasAccess) return acc;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" } as any);
  if (isAdmin) return { isAdmin: true, hasAccess: true, features: ["chat", "build", "api", "biblioteca", "mesh3d", "security_lab", "media", "film", "design", "agents"], member: null };
  return acc;
}

function NexusPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return setAllowed(false);
      // V42: admin ou membro ativo (liberado pelo admin)
      const acc = await accessOrAdmin(() => myAccess(), u.user.id);
      setAllowed(Boolean(acc?.hasAccess));
    })();
  }, []);

  if (allowed === null)
    return (
      <div className="grid h-dvh place-items-center">
        <NexoMascot size={88} state="thinking" />
      </div>
    );
  if (!allowed)
    return (
      <div className="grid h-dvh place-items-center text-sm text-muted-foreground">
        Sua conta ainda não tem acesso à Nexus. Peça ao administrador para liberar.
      </div>
    );
  return <NexusChatPanel />;
}
