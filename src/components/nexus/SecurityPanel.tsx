// Segurança do painel: 2FA, convites (cadastro fechado), proteções e registro de alterações.
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  securityAddInvite,
  securityListAudit,
  securityListInvites,
  securityRefreshMfa,
  securityRemoveInvite,
  securityStatus,
} from "@/lib/nexus/security.functions";
import {
  CheckCircle2,
  History,
  KeyRound,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";

function Box({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof ShieldCheck;
  children: React.ReactNode;
}) {
  return (
    <section className="nx-glass p-4">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold">
        <Icon className="size-[16px] text-primary" strokeWidth={1.8} />
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function SecurityPanel() {
  const getStatus = useServerFn(securityStatus);
  const status = useQuery({ queryKey: ["sec-status"], queryFn: () => getStatus() });

  return (
    <div className="grid gap-3 xl:grid-cols-2">
      <Box title="Proteções ativas" icon={ShieldCheck}>
        <ul className="space-y-2 text-sm">
          <Row ok label="Cadastro fechado (só convidados)" />
          <Row ok label="Teste rápido e chat só para admin" />
          <Row ok label="Logout automático após 30 min parado" />
          <Row
            ok
            label={`Limite de ${status.data?.rateLimitPerMin ?? 600} chamadas/min por chave na API`}
          />
          <Row
            ok={!!status.data?.gatewayToken}
            label={
              status.data?.gatewayToken
                ? "Token da API configurado"
                : "NEXUS_GATEWAY_TOKEN não configurado — a API aceita qualquer chamada"
            }
          />
          <Row
            ok={status.data?.aal === "aal2"}
            label={status.data?.aal === "aal2" ? "Sessão confirmada com 2FA" : "Sessão sem 2FA"}
          />
        </ul>
      </Box>
      <MfaBox />
      <InvitesBox />
      <AuditBox />
    </div>
  );
}

function Row({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="mt-0.5 size-[15px] shrink-0 text-[oklch(0.78_0.16_145)]" />
      ) : (
        <ShieldAlert className="mt-0.5 size-[15px] shrink-0 text-[var(--color-warning)]" />
      )}
      <span className={ok ? "" : "text-[var(--color-warning)]"}>{label}</span>
    </li>
  );
}

function MfaBox() {
  const refresh = useServerFn(securityRefreshMfa);
  const [factors, setFactors] = useState<{ id: string; status: string; friendly_name?: string }[]>(
    [],
  );
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors((data?.all ?? []).filter((f: any) => f.factor_type === "totp") as any);
  };
  useEffect(() => {
    load();
  }, []);

  const verified = factors.find((f) => f.status === "verified");

  const start = async () => {
    setBusy(true);
    try {
      for (const f of factors.filter((x) => x.status !== "verified"))
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Nexus ${Date.now()}`,
      });
      if (error) throw error;
      setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (e: any) {
      toast.error(e?.message ?? "Não foi possível iniciar o 2FA");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!enroll) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
      if (error) throw error;
      await refresh();
      toast.success("Verificação em duas etapas ativada");
      setEnroll(null);
      setCode("");
      load();
    } catch (e: any) {
      toast.error(e?.message ?? "Código inválido");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (!verified) return;
    if (!confirm_("Desativar a verificação em duas etapas?")) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: verified.id });
    if (error) return toast.error(error.message);
    await refresh();
    toast.success("2FA desativado");
    load();
  };

  return (
    <Box title="Verificação em duas etapas" icon={KeyRound}>
      {verified ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 text-[oklch(0.82_0.15_145)]">
            <CheckCircle2 className="size-4" /> Ativa — o login pede o código do app autenticador.
          </p>
          <button
            onClick={disable}
            className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            Desativar
          </button>
        </div>
      ) : enroll ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Escaneie com Google Authenticator, Microsoft Authenticator ou Authy e digite o código
            gerado.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <img
              src={enroll.qr}
              alt="QR code do autenticador"
              width={160}
              height={160}
              className="rounded-md bg-white p-2"
            />
            <div className="min-w-0 text-xs">
              <p className="text-muted-foreground">Ou digite a chave:</p>
              <p className="mt-1 break-all font-mono text-primary">{enroll.secret}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <input
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              aria-label="Código do autenticador"
              className="w-32 rounded-md bg-input/70 px-3 py-2 text-center font-mono tracking-[0.3em] outline-none"
            />
            <button
              disabled={busy || code.length !== 6}
              onClick={confirm}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              Ativar
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Recomendado: mesmo que alguém descubra sua senha, sem o código do celular não entra.
          </p>
          <button
            disabled={busy}
            onClick={start}
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            Configurar agora
          </button>
        </div>
      )}
    </Box>
  );
}

function confirm_(msg: string) {
  return typeof window !== "undefined" ? window.confirm(msg) : false;
}

function InvitesBox() {
  const list = useServerFn(securityListInvites);
  const add = useServerFn(securityAddInvite);
  const remove = useServerFn(securityRemoveInvite);
  const q = useQuery({ queryKey: ["sec-invites"], queryFn: () => list() });
  const [email, setEmail] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const addM = useMutation({
    mutationFn: () => add({ data: { email, isAdmin } }),
    onSuccess: () => {
      toast.success("Convite registrado");
      setEmail("");
      setIsAdmin(false);
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const delM = useMutation({
    mutationFn: (e: string) => remove({ data: { email: e } }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Box title="Quem pode criar conta" icon={UserPlus}>
      <p className="text-xs text-muted-foreground">
        O cadastro é fechado. Só os e-mails desta lista conseguem criar conta; marcados como admin
        entram com acesso total.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          addM.mutate();
        }}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="email@exemplo.com"
          aria-label="E-mail convidado"
          className="min-w-0 flex-1 rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
        />
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} />{" "}
          admin
        </label>
        <button
          disabled={addM.isPending}
          className="rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"
        >
          Convidar
        </button>
      </form>
      {q.data?.error ? <p className="mt-2 text-xs text-destructive">{q.data.error}</p> : null}
      <ul className="mt-3 divide-y divide-border text-sm">
        {(q.data?.rows ?? []).map((r: any) => (
          <li key={r.email} className="flex items-center justify-between gap-2 py-2">
            <span className="flex min-w-0 items-center gap-2">
              <Mail className="size-[14px] shrink-0 text-muted-foreground" />
              <span className="truncate">{r.email}</span>
              {r.is_admin ? (
                <span className="rounded bg-primary/15 px-1.5 text-[10px] text-primary">admin</span>
              ) : null}
            </span>
            <button
              onClick={() => confirm_(`Remover ${r.email}?`) && delM.mutate(r.email)}
              aria-label={`Remover ${r.email}`}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-[14px]" />
            </button>
          </li>
        ))}
      </ul>
    </Box>
  );
}

function AuditBox() {
  const list = useServerFn(securityListAudit);
  const q = useQuery({ queryKey: ["sec-audit"], queryFn: () => list(), refetchInterval: 30_000 });
  return (
    <Box title="Registro de alterações" icon={History}>
      {q.data?.error ? <p className="text-xs text-destructive">{q.data.error}</p> : null}
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-card text-muted-foreground">
            <tr>
              <th className="py-1.5 pr-2 font-medium">Quando</th>
              <th className="py-1.5 pr-2 font-medium">Ação</th>
              <th className="hidden py-1.5 font-medium sm:table-cell">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(q.data?.rows ?? []).map((r: any) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums text-muted-foreground">
                  {new Date(r.created_at).toLocaleString("pt-BR")}
                </td>
                <td className="py-1.5 pr-2 font-mono">{r.action}</td>
                <td className="hidden py-1.5 text-muted-foreground sm:table-cell">{r.ip ?? "—"}</td>
              </tr>
            ))}
            {!q.data?.rows?.length ? (
              <tr>
                <td colSpan={3} className="py-4 text-center text-muted-foreground">
                  Nenhuma alteração registrada ainda.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Box>
  );
}
