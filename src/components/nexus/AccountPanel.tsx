// V42 — Minha conta: chaves de IA da pessoa (com passo a passo) e a máquina do GitHub dela.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, ChevronDown, ExternalLink, Github, KeyRound, Loader2, ShieldCheck, Sparkles, Trash2, XCircle } from "lucide-react";
import { myAccess, myDeleteKey, myGithubConnect, myKeys, mySaveKey } from "@/lib/nexus/members.functions";
import { Panel } from "./ui-kit";

export function AccountPanel() {
  const accessFn = useServerFn(myAccess);
  const access = useQuery({ queryKey: ["my-access"], queryFn: () => accessFn(), staleTime: 30_000 });
  const a = access.data;
  if (access.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (a?.isAdmin)
    return (
      <Panel title="Minha conta" icon={ShieldCheck}>
        <p className="text-sm text-muted-foreground">Você é o administrador: usa as chaves do servidor (Gateway IA → Credenciais) e a máquina do GitHub da Nexus. Os membros cuidam das deles aqui.</p>
      </Panel>
    );
  return (
    <div className="space-y-4">
      <Panel title="Minha conta" icon={ShieldCheck}>
        <p className="text-sm">{a?.email}</p>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Tudo aqui é só seu: ninguém além de você (e do administrador da Nexus) vê seus projetos e conversas. Suas chaves ficam guardadas
          criptografadas e nunca aparecem de novo na tela, só os 4 últimos dígitos.
        </p>
        {a?.member?.houseAi ? (
          <p className="mt-2 rounded-lg border border-primary/25 bg-primary/[0.06] p-2 text-[12px]">
            <Sparkles className="mr-1 inline size-3.5 text-primary" />
            IAs da extensão liberadas: {a.member.houseUsedToday} de {a.member.houseLimit} usos hoje.
          </p>
        ) : null}
      </Panel>
      <p className="text-[12px] text-muted-foreground">Suas chaves de IA ficam em Gateway IA → Credenciais, e a ordem delas em Fila.</p>
      {a?.features.includes("build") ? <GithubSection repo={a.member?.githubRepo ?? null} ok={Boolean(a.member?.githubOk)} /> : null}
    </div>
  );
}

export function KeysSection() {
  const qc = useQueryClient();
  const listFn = useServerFn(myKeys);
  const saveFn = useServerFn(mySaveKey);
  const delFn = useServerFn(myDeleteKey);
  const list = useQuery({ queryKey: ["my-keys"], queryFn: () => listFn() });
  const [open, setOpen] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const save = useMutation({
    mutationFn: (v: { slug: string; key: string }) => saveFn({ data: v }),
    onSuccess: (r) => {
      setValue("");
      setOpen(null);
      if (r.tested) toast.success(`Chave guardada e testada (${r.model}).`);
      else toast.warning(r.warning ?? "Chave guardada.");
      qc.invalidateQueries({ queryKey: ["my-keys"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const del = useMutation({
    mutationFn: (slug: string) => delFn({ data: { slug } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-keys"] }),
  });
  const rows = list.data?.providers ?? [];
  return (
    <Panel title="Minhas chaves de IA" icon={KeyRound}>
      <p className="text-[12px] text-muted-foreground">
        A Nexus usa as IAs das suas chaves (e, se o administrador liberar, as IAs da extensão compartilhada). Comece pelas gratuitas: com 2 ou 3 delas a Nexus
        já reveza sozinha quando uma atinge o limite.
      {list.data?.free.length ? ` Já ligadas na sua conta, sem chave nenhuma: ${list.data.free.join(", ")}.` : ""}
        </p>
      <ul className="mt-3 space-y-1.5">
        {rows.map((p) => (
          <li key={p.slug} className="rounded-xl border border-white/[0.07]">
            <button
              onClick={() => setOpen(open === p.slug ? null : p.slug)}
              aria-expanded={open === p.slug}
              className="flex w-full items-center gap-2 p-2.5 text-left text-sm"
            >
              {p.saved ? <CheckCircle2 className="size-4 text-[oklch(0.8_0.16_150)]" /> : <KeyRound className="size-4 text-muted-foreground" />}
              <span className="font-medium">{p.name}</span>
              {p.guide?.free ? <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">grátis</span> : p.guide ? <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">pago</span> : null}
              <span className="ml-auto text-[11px] text-muted-foreground">{p.saved ? `••••${p.saved.last4}` : "sem chave"}</span>
              <ChevronDown className={`size-4 transition ${open === p.slug ? "rotate-180" : ""}`} />
            </button>
            {open === p.slug ? (
              <div className="border-t border-white/[0.07] p-3 text-[12px]">
                {p.guide ? (
                  <>
                    <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
                      {p.guide.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                      <li>Cole a chave aqui embaixo e toque em Guardar e testar.</li>
                    </ol>
                    <a href={p.guide.url} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex items-center gap-1 text-primary">
                      Abrir a página da chave <ExternalLink className="size-3" />
                    </a>
                  </>
                ) : null}
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (value.trim()) save.mutate({ slug: p.slug, key: value.trim() });
                  }}
                >
                  <label className="sr-only" htmlFor={`k-${p.slug}`}>Chave de {p.name}</label>
                  <input
                    id={`k-${p.slug}`}
                    type="password"
                    autoComplete="off"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={p.saved ? "Colar uma chave nova para trocar" : "Cole a chave aqui"}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm"
                  />
                  <button disabled={save.isPending || !value.trim()} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                    {save.isPending ? <Loader2 className="size-4 animate-spin" /> : "Guardar e testar"}
                  </button>
                </form>
                {p.saved ? (
                  <button onClick={() => del.mutate(p.slug)} className="mt-2 inline-flex items-center gap-1 text-destructive">
                    <Trash2 className="size-3.5" /> Apagar esta chave
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function GithubSection({ repo, ok }: { repo: string | null; ok: boolean }) {
  const qc = useQueryClient();
  const connectFn = useServerFn(myGithubConnect);
  const [form, setForm] = useState({ repo: repo ?? "", token: "" });
  const [steps, setSteps] = useState<{ ok: boolean; text: string }[] | null>(null);
  const connect = useMutation({
    mutationFn: () => connectFn({ data: form }),
    onSuccess: (r) => {
      setSteps(r.steps);
      if (r.ok) {
        toast.success("Máquina pronta! Já dá para criar projetos.");
        setForm((f) => ({ ...f, token: "" }));
        qc.invalidateQueries({ queryKey: ["my-access"] });
      } else toast.error("Faltou um passo; veja abaixo.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <Panel title="Máquina do GitHub (para Criar projeto)" icon={Github}>
      {ok ? (
        <p className="mb-3 rounded-lg border border-[oklch(0.8_0.16_150/0.35)] bg-[oklch(0.8_0.16_150/0.08)] p-2 text-[12px]">
          <CheckCircle2 className="mr-1 inline size-3.5" /> Máquina pronta em <b>{repo}</b>. Para trocar a chave ou o repositório, faça de novo os passos abaixo.
        </p>
      ) : null}
      <p className="text-[12px] text-muted-foreground">
        Seus projetos são construídos e testados numa máquina grátis do GitHub, na SUA conta (cerca de 2.000 minutos por mês no plano grátis).
        A Nexus instala tudo sozinha; você só cria o repositório e uma chave:
      </p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12px]">
        <li>
          Crie a conta no GitHub, se não tiver:{" "}
          <a className="text-primary" href="https://github.com/signup" target="_blank" rel="noreferrer noopener">github.com/signup</a>.
        </li>
        <li>
          Crie um repositório <b>privado</b> chamado <code>nexus-motor</code>, marcando "Add a README file":{" "}
          <a className="text-primary" href="https://github.com/new?name=nexus-motor&visibility=private" target="_blank" rel="noreferrer noopener">abrir</a>.
        </li>
        <li>
          Crie a chave (fine-grained token):{" "}
          <a className="text-primary" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer noopener">abrir</a>. Em
          "Repository access" escolha <b>Only select repositories → nexus-motor</b>. Em "Permissions → Repository permissions" marque{" "}
          <b>Actions: Read and write</b>, <b>Contents: Read and write</b> e <b>Workflows: Read and write</b>. Validade: 1 ano.
        </li>
        <li>Cole aqui o nome do repositório (seu-usuario/nexus-motor) e a chave, e toque em Ligar máquina.</li>
      </ol>
      <form
        className="mt-3 grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          connect.mutate();
        }}
      >
        <label className="text-[11px] text-muted-foreground" htmlFor="gh-repo">Repositório</label>
        <input id="gh-repo" value={form.repo} onChange={(e) => setForm({ ...form, repo: e.target.value })} placeholder="seu-usuario/nexus-motor" className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm" />
        <label className="text-[11px] text-muted-foreground" htmlFor="gh-token">Chave do GitHub</label>
        <input id="gh-token" type="password" autoComplete="off" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} placeholder="github_pat_…" className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm" />
        <button disabled={connect.isPending || !form.repo || form.token.length < 20} className="mt-1 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {connect.isPending ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Ligar máquina"}
        </button>
      </form>
      {steps ? (
        <ul className="mt-3 space-y-1 text-[12px]">
          {steps.map((s) => (
            <li key={s.text} className="flex items-start gap-1.5">
              {s.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[oklch(0.8_0.16_150)]" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />}
              {s.text}
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
