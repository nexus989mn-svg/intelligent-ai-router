import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

const MENU = [{ to: "/", label: "Início" }];

export default function Layout() {
  const { session, signOut } = useAuth();
  return (
    <div className="shell">
      <aside className="side">
        <p className="brand">Sistema</p>
        <nav>
          {MENU.map((m) => (
            <NavLink key={m.to} to={m.to} end className={({ isActive }) => (isActive ? "active" : "")}>
              {m.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <p className="muted small">{session?.user.email}</p>
          <button className="link" onClick={signOut}>Sair</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
