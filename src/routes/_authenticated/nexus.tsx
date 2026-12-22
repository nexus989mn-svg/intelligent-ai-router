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

function NexusPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return setAllowed(false);
      // V42: admin ou membro ativo (liberado pelo admin)
      const acc = await myAccess().catch(() => null);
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
