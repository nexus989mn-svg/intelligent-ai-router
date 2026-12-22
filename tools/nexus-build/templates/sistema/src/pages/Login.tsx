import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { spec } from "../app/spec";
import { Icon } from "../ui/Icon";
import { useTheme } from "../ui/theme";

export default function Login() {
  useTheme();
  const { session, enterDemo } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (session) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return setError("Configure o .env (veja .env.example).");
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setError("E-mail ou senha inválidos.");
  }

  return (
    <main className="auth">
      <aside className="auth-art" aria-hidden="true">
        <div className="auth-orb a" />
        <div className="auth-orb b" />
        <div className="auth-art-inner">
          <span className="brand-mark big">{spec.app.name.slice(0, 1)}</span>
          <h2>{spec.app.name}</h2>
          <p>{spec.app.tagline}</p>
          <ul>
            {spec.entities.slice(0, 4).map((e) => (
              <li key={e.key}><Icon name={e.icon} size={18} />{e.label}</li>
            ))}
          </ul>
        </div>
      </aside>
      <form className="auth-form" onSubmit={submit}>
        <div className="brand auth-brand"><span className="brand-mark">{spec.app.name.slice(0, 1)}</span><span className="brand-name">{spec.app.name}</span></div>
        <h1>Entrar</h1>
        <p className="muted">Acesse com seu e-mail e senha.</p>
        {!supabase && (
          <div className="demo-box">
            <p className="muted small">O banco ainda não está ligado (.env). Você pode ver e testar tudo em demonstração.</p>
            <button type="button" className="btn btn-ghost" onClick={enterDemo}><Icon name="sparkle" size={18} />Entrar no modo demonstração</button>
          </div>
        )}
        <label className="field">
          <span className="field-label">E-mail</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Senha</span>
          <input type="password" autoComplete="current-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-block" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
