import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { spec } from "../app/spec";
import { demo, hasSamples, seedDemo } from "../app/store";
import { Icon } from "../ui/Icon";
import { Palette } from "../ui/Palette";
import { useTheme } from "../ui/theme";
import { useToast } from "../ui/bits";

type Item = { to: string; key: string; label: string; icon?: string };
const items: Item[] = [
  // V63.5: "Painel" só aparece quando há dashboard; app operacional abre direto na sua tela (sem painel de estatísticas)
  ...(spec.dashboard.widgets.length ? [{ to: "/", key: "painel", label: "Painel", icon: "home" }] : []),
  ...spec.entities.map((e) => ({ to: `/${e.key}`, key: e.key, label: e.label, icon: e.icon })),
  ...(spec.pages ?? []).map((p) => ({ to: `/p/${p.key}`, key: `p-${p.key}`, label: p.label, icon: p.icon })),
];

const Link = ({ it, onClick }: { it: Item; onClick?: () => void }) => (
  <NavLink to={it.to} end={it.to === "/"} data-nav={it.key} onClick={onClick} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
    <Icon name={it.icon} size={19} />
    <span>{it.label}</span>
  </NavLink>
);

export default function Layout() {
  const { session, signOut } = useAuth();
  const { mode, toggle } = useTheme();
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const toast = useToast();
  const loc = useLocation();
  useEffect(() => setMore(false), [loc.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const who = session?.user?.email ?? "";
  const tabs = items.slice(0, 4);
  const top = spec.theme.layout === "topbar";

  const tools = (
    <div className="tools">
      <button className="icon-btn search-btn" onClick={() => setPalette(true)} aria-label="Busca rápida (Ctrl+K)">
        <Icon name="search" size={18} />
        <span className="search-label">Buscar…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <button className="icon-btn" onClick={toggle} aria-label={mode === "dark" ? "Usar tema claro" : "Usar tema escuro"}>
        <Icon name={mode === "dark" ? "sun" : "moon"} size={18} />
      </button>
    </div>
  );

  return (
    <div className={`shell ${top ? "shell-top" : "shell-side"}`}>
      <aside className="side" aria-label="Menu principal">
        <div className="brand">
          <span className="brand-mark">{spec.app.name.slice(0, 1)}</span>
          <span className="brand-name">{spec.app.name}</span>
        </div>
        <nav className="side-nav">{items.map((it) => <Link key={it.key} it={it} />)}</nav>
        {top && tools}
        <div className="side-foot">
          {!top && tools}
          <div className="me">
            <span className="me-dot" aria-hidden="true">{(who || "?").slice(0, 1).toUpperCase()}</span>
            <span className="me-mail">{demo ? "Demonstração" : who}</span>
            <button className="icon-btn" onClick={signOut} aria-label="Sair"><Icon name="logout" size={18} /></button>
          </div>
        </div>
      </aside>

      {/* celular: barra do topo + barra de app embaixo */}
      <header className="mobile-top">
        <div className="brand">
          <span className="brand-mark">{spec.app.name.slice(0, 1)}</span>
          <span className="brand-name">{spec.app.name}</span>
        </div>
        {tools}
      </header>

      <main className="content">
        {demo && (
          <div className="demo-note">
            <Icon name="sparkle" size={16} />
            <span>Modo demonstração: os dados ficam só nesta aba.</span>
            {hasSamples() && (
              <button className="link" onClick={() => (seedDemo(), toast("Exemplos carregados"))}>Ver com exemplos</button>
            )}
          </div>
        )}
        <div className="page-anim" key={loc.pathname.split("/")[1] ?? ""}>
          <Outlet />
        </div>
      </main>

      <nav className="tabbar" aria-label="Menu">
        {tabs.map((it) => <Link key={it.key} it={it} />)}
        {items.length > tabs.length && (
          <button className="nav-link" data-more onClick={() => setMore(true)} aria-expanded={more} aria-controls="more-sheet">
            <Icon name="grid" size={19} />
            <span>Mais</span>
          </button>
        )}
      </nav>
      {more && (
        <div className="overlay overlay-sheet" onMouseDown={(e) => e.target === e.currentTarget && setMore(false)}>
          <div id="more-sheet" className="sheet" role="dialog" aria-modal="true" aria-label="Todas as telas">
            <div className="sheet-grip" />
            <nav className="sheet-nav">{items.map((it) => <Link key={it.key} it={it} onClick={() => setMore(false)} />)}</nav>
            <button className="btn btn-ghost" onClick={() => setMore(false)}>Fechar</button>
          </div>
        </div>
      )}
      <Palette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
