import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/nexus/Logo";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import { NexusCosmos } from "@/components/nexus/NexusCosmos";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Nexus IA" },
      { name: "description", content: "Acesso restrito ao painel da Nexus IA." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  // V42: quem chega pelo convite (ou "esqueci a senha") cria a senha antes de entrar
  const [step, setStep] = useState<"password" | "mfa" | "setpass">(() => {
    if (typeof window === "undefined") return "password";
    const h = window.location.hash;
    return /[?&]convite=1/.test(window.location.search) || /type=(invite|recovery)/.test(h) ? "setpass" : "password";
  });
  const [newPass, setNewPass] = useState("");
  const [newPass2, setNewPass2] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      if (/[?&]convite=1/.test(window.location.search) || /type=(invite|recovery)/.test(window.location.hash)) {
        setStep("setpass");
        return;
      }
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") setStep("mfa");
      else navigate({ to: "/nexus" });
    })();
  }, [navigate]);

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPass.length < 10) return toast.error("Use pelo menos 10 caracteres.");
    if (newPass !== newPass2) return toast.error("As senhas não conferem.");
    setLoading(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("O link do convite expirou ou já foi usado. Peça um novo ao administrador, ou use Esqueci a senha.");
      const { error } = await supabase.auth.updateUser({ password: newPass });
      if (error) throw error;
      toast.success("Senha criada. Bem-vindo!");
      try {
        history.replaceState(null, "", "/auth");
      } catch {
        /* sem history */
      }
      navigate({ to: "/nexus" });
    } catch (err: any) {
      toast.error(err?.message ?? "Não consegui salvar a senha");
    } finally {
      setLoading(false);
    }
  }

  async function forgot() {
    if (!email.includes("@")) return toast.error("Digite o seu e-mail acima primeiro.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth?convite=1` });
    if (error) toast.error(error.message);
    else toast.success("Se esse e-mail tiver acesso, chega um link para criar a senha.");
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        setStep("mfa");
        return;
      }
      toast.success("Bem-vindo");
      navigate({ to: "/nexus" });
    } catch (err: any) {
      toast.error(
        err?.message === "Invalid login credentials"
          ? "E-mail ou senha incorretos"
          : (err?.message ?? "Falha de autenticação"),
      );
    } finally {
      setLoading(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
      if (fErr) throw fErr;
      const factor = factors?.totp?.find((f) => f.status === "verified");
      if (!factor) throw new Error("Nenhum autenticador ativo");
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: code.trim(),
      });
      if (error) throw error;
      toast.success("Verificado");
      navigate({ to: "/nexus" });
    } catch (err: any) {
      toast.error(
        err?.message?.includes("Invalid")
          ? "Código inválido ou expirado"
          : (err?.message ?? "Falha na verificação"),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-0">
        <NexusCosmos className="absolute inset-0 h-full w-full" cy={0.2} intensity={0.6} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,oklch(0.11_0.004_250/0.9)_90%)]" />
      </div>
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-8">
        <Link to="/" className="self-start">
          <Logo />
        </Link>
        <div className="mt-8 flex justify-center">
          <NexoMascot size={110} state={loading ? "thinking" : "idle"} />
        </div>
        <div className="mt-4 nx-glass nx-hud p-6">
          {step === "setpass" ? (
            <>
              <h1 className="font-display text-2xl font-semibold">Criar sua senha</h1>
              <p className="mt-1 text-sm text-muted-foreground">Bem-vindo à Nexus IA. Escolha uma senha forte (10+ caracteres).</p>
              <form onSubmit={submitNewPassword} className="mt-6 space-y-3">
                <div>
                  <label htmlFor="np1" className="text-xs text-muted-foreground">Nova senha</label>
                  <input id="np1" type="password" required minLength={10} value={newPass} onChange={(e) => setNewPass(e.target.value)} autoComplete="new-password" className="mt-1 w-full rounded-md bg-input/70 px-3 py-2.5 text-base outline-none focus:bg-input focus-visible:ring-1 focus-visible:ring-primary sm:text-sm" />
                </div>
                <div>
                  <label htmlFor="np2" className="text-xs text-muted-foreground">Repita a senha</label>
                  <input id="np2" type="password" required minLength={10} value={newPass2} onChange={(e) => setNewPass2(e.target.value)} autoComplete="new-password" className="mt-1 w-full rounded-md bg-input/70 px-3 py-2.5 text-base outline-none focus:bg-input focus-visible:ring-1 focus-visible:ring-primary sm:text-sm" />
                </div>
                <button disabled={loading} className="mt-2 w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  {loading ? "Salvando…" : "Criar senha e entrar"}
                </button>
              </form>
            </>
          ) : step === "password" ? (
            <>
              <h1 className="font-display text-2xl font-semibold">Entrar</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Acesso restrito: só contas convidadas pelo administrador.
              </p>
              <form onSubmit={submitPassword} className="mt-6 space-y-3">
                <div>
                  <label htmlFor="email" className="text-xs text-muted-foreground">
                    E-mail
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-md bg-input/70 px-3 py-2.5 text-base outline-none focus:bg-input focus-visible:ring-1 focus-visible:ring-primary sm:text-sm"
                    autoComplete="email"
                  />
                </div>
                <div>
                  <label htmlFor="password" className="text-xs text-muted-foreground">
                    Senha
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-md bg-input/70 px-3 py-2.5 text-base outline-none focus:bg-input focus-visible:ring-1 focus-visible:ring-primary sm:text-sm"
                    autoComplete="current-password"
                  />
                </div>
                <button
                  disabled={loading}
                  className="mt-2 w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {loading ? "Entrando…" : "Entrar"}
                </button>
              </form>
              <button type="button" onClick={forgot} className="mt-3 w-full text-center text-xs text-muted-foreground hover:text-foreground">
                Esqueci a senha
              </button>
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                Novas contas só por convite do administrador.
              </p>
            </>
          ) : (
            <>
              <h1 className="flex items-center gap-2 font-display text-2xl font-semibold">
                <ShieldCheck className="size-6 text-primary" />
                Verificação
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Digite o código de 6 dígitos do seu app autenticador.
              </p>
              <form onSubmit={submitCode} className="mt-6 space-y-3">
                <label htmlFor="code" className="sr-only">
                  Código
                </label>
                <input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-md bg-input/70 px-3 py-3 text-center font-mono text-2xl tracking-[0.5em] outline-none focus:bg-input focus-visible:ring-1 focus-visible:ring-primary"
                />
                <button
                  disabled={loading || code.length !== 6}
                  className="w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {loading ? "Verificando…" : "Confirmar"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await supabase.auth.signOut();
                    setStep("password");
                    setCode("");
                  }}
                  className="w-full text-xs text-muted-foreground hover:text-foreground"
                >
                  Usar outra conta
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
