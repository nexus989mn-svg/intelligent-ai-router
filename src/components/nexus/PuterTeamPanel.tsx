// Time do Puter: quais IAs do Puter fazem cada parte do trabalho, cota do mês e teste de cada modelo.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Gauge, Link2, Loader2, Play, RefreshCw, Save, Unlink, Users } from "lucide-react";
import {
  puterConnect,
  puterDisconnect,
  puterTeamGet,
  puterTeamRefresh,
  puterTeamSave,
  puterTeamTest,
  puterUsage,
} from "@/lib/nexus/puter-team.functions";
import { connectPuter, loadPuter } from "@/lib/nexus/puter-client";
import { Panel } from "./ui-kit";

type Role = "design" | "logic" | "review" | "vision" | "reserve";
const ROLES: { id: Role; label: string; hint: string }[] = [
  { id: "design", label: "Plano, visual e textos", hint: "Normalmente Claude" },
  { id: "logic", label: "Código, dados e correção", hint: "Normalmente Codex" },
  { id: "review", label: "Revisão e segunda opinião", hint: "Normalmente Gemini" },
  { id: "vision", label: "Enxergar imagem e vídeo", hint: "Normalmente Gemini" },
  { id: "reserve", label: "Reserva", hint: "DeepSeek, Grok, Qwen…" },
];
const usd = (n: number) => `US$ ${n.toFixed(n < 0.01 ? 5 : n < 1 ? 3 : 2)}`;
/** Nome gerado pelo Puter para conta temporária (ex.: cheerful_shirt_9464): cota quase zero. */
const looksTemp = (u?: string | null) => Boolean(u && /^[a-z]+_[a-z]+_\d{3,5}$/.test(u));

export function PuterTeamPanel() {
  const qc = useQueryClient();
  const getFn = useServerFn(puterTeamGet);
  const usageFn = useServerFn(puterUsage);
  const saveFn = useServerFn(puterTeamSave);
  const refreshFn = useServerFn(puterTeamRefresh);
  const testFn = useServerFn(puterTeamTest);
  const connectFn = useServerFn(puterConnect);
  const disconnectFn = useServerFn(puterDisconnect);
  const q = useQuery({ queryKey: ["puter-team"], queryFn: () => getFn() });
  // cota: primeiro pelo navegador (puter.auth.getMonthlyUsage, se logado), senão pelo servidor
  const usage = useQuery({
    queryKey: ["puter-usage"],
    queryFn: async () => {
      try {
        const p = await loadPuter();
        if (await p.auth.isSignedIn()) {
          const j = await p.auth.getMonthlyUsage();
          const a = j?.allowanceInfo;
          if (a?.monthUsageAllowance > 0) {
            const used = Math.max(0, a.monthUsageAllowance - a.remaining);
            const byApi = Object.entries((j.usage ?? {}) as Record<string, any>)
              .map(([name, v]) => ({ name, cost: Number(v?.cost ?? 0), count: Number(v?.count ?? 0), usd: Number(v?.cost ?? 0) / 100_000_000 }))
              .filter((x) => x.cost > 0)
              .sort((x, y) => y.cost - x.cost)
              .slice(0, 12);
            return {
              ok: true as const,
              allowanceUsd: a.monthUsageAllowance / 100_000_000,
              usedUsd: used / 100_000_000,
              remainingUsd: Math.max(0, a.remaining) / 100_000_000,
              percent: Math.min(100, Math.round((used / a.monthUsageAllowance) * 1000) / 10),
              byApi,
            };
          }
        }
      } catch {
        /* cai para o servidor */
      }
      return usageFn();
    },
    refetchInterval: 120_000,
  });
  const connect = useMutation({
    mutationFn: async () => {
      // sempre abre o login de novo: evita reaproveitar a conta temporária que o Puter cria sozinho
      try {
        const p0 = await loadPuter();
        if (await p0.auth.isSignedIn()) p0.auth.signOut();
      } catch {
        /* segue para o login */
      }
      await connectPuter();
      const p = await loadPuter();
      const token = p.authToken as string | undefined;
      if (!token) throw new Error("O Puter não devolveu o login. Tente de novo.");
      const user = await p.auth.getUser().catch(() => null);
      if (user?.is_temp || looksTemp(user?.username))
        toast.warning("O Puter entrou com uma conta temporária (cota quase zero). Se tiver conta com e-mail, conecte de novo e escolha \"Log in\".");
      return connectFn({ data: { token, username: user?.username ?? null } });
    },
    onSuccess: () => {
      toast.success("Conta do Puter conectada. O time já pode trabalhar no servidor e no GitHub.");
      qc.invalidateQueries({ queryKey: ["puter-team"] });
      qc.invalidateQueries({ queryKey: ["puter-usage"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const disconnect = useMutation({
    mutationFn: () => disconnectFn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["puter-team"] }),
  });
  const [enabled, setEnabled] = useState(true);
  const [roles, setRoles] = useState<Partial<Record<Role, string[]>>>({});
  const [tests, setTests] = useState<Record<string, { ok: boolean; ms: number; text: string } | "rodando">>({});
  useEffect(() => {
    if (q.data) {
      setEnabled(q.data.enabled);
      setRoles((q.data.overrides ?? {}) as any);
    }
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => saveFn({ data: { enabled, roles: roles as any } }),
    onSuccess: () => {
      toast.success("Time salvo.");
      qc.invalidateQueries({ queryKey: ["puter-team"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const refresh = useMutation({
    mutationFn: () => refreshFn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["puter-team"] }),
  });
  async function test(model: string) {
    setTests((t) => ({ ...t, [model]: "rodando" }));
    const r = await testFn({ data: { model } }).catch((e: any) => ({ ok: false, ms: 0, text: String(e?.message ?? e) }));
    setTests((t) => ({ ...t, [model]: r }));
  }
  const d = q.data;
  const u = usage.data;
  return (
    <div className="space-y-4">
      <Panel
        title="Cota do Puter neste mês"
        icon={Gauge}
        action={
          <button onClick={() => usage.refetch()} className="text-xs text-muted-foreground">
            <RefreshCw className={`size-3.5 ${usage.isFetching ? "animate-spin" : ""}`} />
          </button>
        }
      >
        {usage.isLoading ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : u?.ok ? (
          <div className="space-y-2 text-xs">
            <div className="flex items-end justify-between">
              <p className="text-2xl font-semibold">{u.percent}%</p>
              <p className="text-muted-foreground">
                usou {usd(u.usedUsd)} de {usd(u.allowanceUsd)} · faltam {usd(u.remainingUsd)}
              </p>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={u.percent} aria-valuemin={0} aria-valuemax={100}>
              <div
                className={`h-full ${u.percent >= 90 ? "bg-destructive" : u.percent >= 70 ? "bg-[var(--color-warning)]" : "bg-primary"}`}
                style={{ width: `${u.percent}%` }}
              />
            </div>
            <p className="text-[10.5px] text-muted-foreground">
              A cota grátis renova todo mês. Quando acaba, a Nexus segue com os outros provedores até renovar.
            </p>
            {u.byApi.length > 0 && (
              <ul className="space-y-0.5 text-[11px]">
                {u.byApi.map((x) => (
                  <li key={x.name} className="flex justify-between gap-2">
                    <span className="truncate text-muted-foreground">{x.name}</span>
                    <span>
                      {usd(x.usd)} · {x.count} chamada(s)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="text-xs">
            <p className="text-muted-foreground">{u?.reason}</p>
            <p className="mt-1">
              Situação:{" "}
              <b className={d?.quota === "acabou" ? "text-destructive" : ""}>
                {d?.quota === "acabou" ? "cota acabou (volta na renovação mensal)" : d?.quota === "ok" ? "ativa" : "provedor Puter não cadastrado"}
              </b>
            </p>
          </div>
        )}
      </Panel>

      <Panel
        title="Time do Puter"
        icon={Users}
        action={
          <div className="flex items-center gap-3 text-xs">
            <button onClick={() => refresh.mutate()} className="inline-flex items-center gap-1 text-muted-foreground">
              <RefreshCw className={`size-3.5 ${refresh.isPending || q.isFetching ? "animate-spin" : ""}`} /> Atualizar lista
            </button>
            <button
              onClick={() => save.mutate()}
              disabled={save.isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 font-semibold text-primary-foreground disabled:opacity-50"
            >
              <Save className="size-3.5" /> Salvar
            </button>
          </div>
        }
      >
        {!d ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.07] p-2.5">
              {d.account && looksTemp(d.account.username) ? (
                <p className="w-full text-[11px] text-[var(--color-warning)]">
                  Essa parece uma conta temporária que o Puter cria sozinho (cota quase zero). Toque em Desconectar, depois em Conectar, e na
                  janela do Puter escolha "Log in" com o seu e-mail.
                </p>
              ) : null}
              {d.account || d.hasKey ? (
                <>
                  <span>
                    Conta conectada{d.account?.username ? `: ${d.account.username}` : ""}
                    {d.account?.since ? ` (desde ${new Date(d.account.since).toLocaleDateString("pt-BR")})` : ""}
                  </span>
                  <button onClick={() => connect.mutate()} className="inline-flex items-center gap-1 text-primary">
                    <Link2 className="size-3.5" /> Reconectar
                  </button>
                  {d.account && (
                    <button onClick={() => disconnect.mutate()} className="inline-flex items-center gap-1 text-destructive">
                      <Unlink className="size-3.5" /> Desconectar
                    </button>
                  )}
                </>
              ) : (
                <>
                  <span>Conecte a sua conta do Puter (login com e-mail) para o time trabalhar também no servidor, na API e no GitHub.</span>
                  <button
                    onClick={() => connect.mutate()}
                    disabled={connect.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {connect.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />} Conectar conta do Puter
                  </button>
                </>
              )}
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Usar as IAs do Puter (desligado, a Nexus usa só os outros provedores)
            </label>
            <p className="text-[10.5px] text-muted-foreground">
              {d.live
                ? `${d.models.length} modelos disponíveis no Puter. Em "Automático" a Nexus escolhe sempre a versão mais nova de cada um.`
                : "Não consegui ler a lista do Puter agora; usando o time padrão."}
            </p>
            {ROLES.map((r) => {
              const chosen = roles[r.id] ?? [];
              const effective = chosen.length ? chosen : (d.auto[r.id] ?? []);
              return (
                <div key={r.id} className="rounded-lg border border-white/[0.07] p-2.5">
                  <p className="font-semibold">
                    {r.label} <span className="font-normal text-muted-foreground">· {r.hint}</span>
                  </p>
                  <select
                    value={chosen[0] ?? ""}
                    onChange={(e) => setRoles((x) => ({ ...x, [r.id]: e.target.value ? [e.target.value, ...(d.auto[r.id] ?? []).filter((m) => m !== e.target.value)].slice(0, 3) : [] }))}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5"
                  >
                    <option value="">Automático ({(d.auto[r.id] ?? [])[0] ?? "nenhum"})</option>
                    {d.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <ul className="mt-1.5 space-y-1">
                    {effective.map((m, i) => {
                      const t = tests[m];
                      return (
                        <li key={m} className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="text-muted-foreground">{i === 0 ? "1º" : i === 1 ? "2º" : "3º"}</span>
                          <code>{m}</code>
                          <button onClick={() => test(m)} className="inline-flex items-center gap-1 text-primary">
                            {t === "rodando" ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />} Testar
                          </button>
                          {t && t !== "rodando" && (
                            <span className={t.ok ? "text-[oklch(0.8_0.16_150)]" : "text-destructive"}>
                              {t.ok ? `respondeu em ${(t.ms / 1000).toFixed(1)} s` : t.text}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
