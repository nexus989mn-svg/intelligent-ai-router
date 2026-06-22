import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/nexus/Logo";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminLayout,
});

const NAV = [
  { to: "/admin", label: "Painel" },
  { to: "/admin/providers", label: "Provedores" },
  { to: "/admin/queue", label: "Fila" },
  { to: "/admin/logs", label: "Logs" },
  { to: "/admin/setup", label: "Setup" },
  { to: "/admin/settings", label: "Config" },
] as const;

function AdminLayout() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const navigate = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) { navigate({ to: "/auth" }); return; }
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id);
      const ok = !!data?.some((r) => r.role === "admin");
      setAllowed(ok);
      if (!ok) navigate({ to: "/" });
    })();
  }, [navigate]);

  if (allowed === null) {
    return <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">Carregando…</div>;
  }
  if (!allowed) return null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-24 pt-6">
      <header className="flex items-center justify-between">
        <Link to="/"><Logo /></Link>
        <span className="text-xs text-muted-foreground">Admin</span>
      </header>
      <div className="mt-5">
        <Outlet />
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur">
        <ul className="mx-auto flex max-w-md items-stretch overflow-x-auto">
          {NAV.map((n) => {
            const active = n.to === "/admin" ? loc.pathname === "/admin" : loc.pathname.startsWith(n.to);
            return (
              <li key={n.to} className="flex-1">
                <Link
                  to={n.to}
                  className={`flex items-center justify-center px-2 py-3 text-[11px] font-medium ${active ? "text-primary" : "text-muted-foreground"}`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
