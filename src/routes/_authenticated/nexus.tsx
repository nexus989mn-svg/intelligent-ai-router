import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/nexus/Logo";
import { NexusChatPanel } from "@/components/nexus/NexusChatPanel";
import { NexusCosmos } from "@/components/nexus/NexusCosmos";

export const Route = createFileRoute("/_authenticated/nexus")({
  head: () => ({
    meta: [
      { title: "Conversar — Nexus IA" },
      {
        name: "description",
        content: "Chat central da Nexus IA com skills, anexos e ferramentas.",
      },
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
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id);
      setAllowed(!!data?.some((r) => r.role === "admin"));
    })();
  }, []);

  return (
    <div className="relative flex h-dvh flex-col [&>header]:relative [&>header]:z-10 [&>main]:relative [&>main]:z-10">
      <div className="pointer-events-none fixed inset-0 z-0 opacity-40">
        <NexusCosmos className="absolute inset-0 h-full w-full" cy={0.5} intensity={0.45} />
        <div className="absolute inset-0 bg-background/70" />
      </div>
      <header className="flex items-center justify-between gap-3 px-4 py-3 lg:px-6">
        <Link to="/">
          <Logo size={28} />
        </Link>
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/40 px-3 py-1.5 text-xs font-medium hover:bg-accent/10"
        >
          <Settings className="size-[14px]" strokeWidth={1.75} /> Painel
        </Link>
      </header>
      <main className="min-h-0 flex-1 px-2 pb-2 sm:px-4 sm:pb-4 lg:px-6">
        {allowed === false ? (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            O chat da Nexus é exclusivo do administrador.
          </div>
        ) : allowed ? (
          <NexusChatPanel />
        ) : null}
      </main>
    </div>
  );
}
