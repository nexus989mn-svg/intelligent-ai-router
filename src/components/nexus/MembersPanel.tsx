// V42 — Membros (só o admin): convidar até 5 pessoas, liberar funções, IAs da casa, ver uso e conversas,
// e aprovar as peças que os projetos deles aprenderam.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Eye, GraduationCap, Loader2, MessagesSquare, Sparkles, Trash2, UserPlus, Users, X } from "lucide-react";
import { componentReview, houseSet, memberInvite, memberRemove, membersList, memberUpdate } from "@/lib/nexus/members.functions";
import { chatGetConversation, chatListConversations } from "@/lib/nexus/chat.functions";
import { Panel } from "./ui-kit";
import { MemberPanelViewer } from "./member/MemberViews";

type Feature = { id: string; label: string; group?: string; hint?: string; ready: boolean };

export function MembersPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(membersList);
  const list = useQuery({ queryKey: ["members"], queryFn: () => listFn() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["members"] });
  const d = list.data;
  if (list.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (list.error)
    return (
      <Panel title="Membros" icon={Users}>
        <p className="text-sm text-destructive">{String((list.error as any)?.message ?? list.error)}</p>
        <p className="mt-1 text-[12px] text-muted-foreground">Se aparecer que a tabela não existe, rode o SQL da V42 no banco.</p>
      </Panel>
    );
  return (
    <div className="space-y-4">
      <Invite features={d?.features ?? []} count={d?.members.length ?? 0} onDone={refresh} />
      <Panel title={`Membros (${d?.members.length ?? 0} de 5)`} icon={Users}>
        {!d?.members.length ? (
          <p className="text-sm text-muted-foreground">Ninguém ainda. Convide acima.</p>
        ) : (
          <ul className="space-y-3">
            {d.members.map((m) => (
              <MemberRow key={m.email} m={m} features={d.features} onChange={refresh} />
            ))}
          </ul>
        )}
      </Panel>
      <House providers={d?.providers ?? []} selected={d?.house ?? []} onDone={refresh} />
      <Pending items={d?.pending ?? []} emails={new Map((d?.members ?? []).filter((m) => m.userId).map((m) => [m.userId!, m.email]))} onDone={refresh} />
    </div>
  );
}

function FeaturePicks({ features, value, onChange }: { features: Feature[]; value: string[]; onChange: (v: string[]) => void }) {
  const groups = Array.from(new Set(features.map((f) => f.group ?? "Outras")));
  return (
    <div className="space-y-2">
      <p className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 text-[11px] text-muted-foreground">
        Sempre no painel dele (só com os dados dele): Visão geral, Monitoramento, Logs, Provedores, Credenciais, Fila, API (chave pronta),
        Skills e Minha conta. Biblioteca e Agentes nunca aparecem para membro.
      </p>
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {features
              .filter((f) => (f.group ?? "Outras") === g)
              .map((f) => (
                <label key={f.id} className={`flex items-start gap-2 rounded-lg border border-white/[0.07] p-2 text-[12px] ${f.ready ? "" : "opacity-50"}`}>
                  <input
                    type="checkbox"
                    disabled={!f.ready}
                    checked={value.includes(f.id)}
                    onChange={(e) => onChange(e.target.checked ? [...value, f.id] : value.filter((x) => x !== f.id))}
                    className="mt-0.5"
                  />
                  <span>
                    <b className="font-medium">{f.label}</b>
                    <span className="block text-muted-foreground">{f.ready ? (f.hint ?? "") : "Em breve: ainda usa as suas contas por dentro"}</span>
                  </span>
                </label>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Invite({ features, count, onDone }: { features: Feature[]; count: number; onDone: () => void }) {
  const inviteFn = useServerFn(memberInvite);
  const [f, setF] = useState({ email: "", name: "", features: ["chat", "build"], houseAi: false, houseLimit: 200 });
  const m = useMutation({
    mutationFn: () => inviteFn({ data: f }),
    onSuccess: (r) => {
      toast.success(r.note);
      setF({ ...f, email: "", name: "" });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <Panel title="Convidar membro" icon={UserPlus}>
      {count >= 5 ? (
        <p className="text-sm text-muted-foreground">Limite de 5 membros atingido (6 com você). Remova alguém para convidar outra pessoa.</p>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate();
          }}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <input aria-label="E-mail" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="email@da-pessoa.com" className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm" />
            <input aria-label="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Nome (opcional)" className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm" />
          </div>
          <p className="text-[11px] text-muted-foreground">O que essa pessoa pode usar (dá para mudar depois):</p>
          <FeaturePicks features={features} value={f.features} onChange={(v) => setF({ ...f, features: v })} />
          <label className="flex items-center gap-2 text-[12px]">
            <input type="checkbox" checked={f.houseAi} onChange={(e) => setF({ ...f, houseAi: e.target.checked })} /> Liberar as IAs da extensão, até
            <input aria-label="Limite por dia" type="number" min={0} max={100000} value={f.houseLimit} onChange={(e) => setF({ ...f, houseLimit: Number(e.target.value) })} className="w-20 rounded border border-white/10 bg-black/30 px-1.5 py-1" />
            usos por dia
          </label>
          <button disabled={m.isPending} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {m.isPending ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Convidar por e-mail"}
          </button>
          <p className="text-[11px] text-muted-foreground">A pessoa recebe um e-mail, confirma e cria a senha. Ela nunca vira administradora.</p>
        </form>
      )}
    </Panel>
  );
}

type Member = {
  email: string;
  name: string | null;
  userId: string | null;
  joined: boolean;
  active: boolean;
  features: string[];
  houseAi: boolean;
  houseLimit: number;
  houseUsedToday: number;
  githubRepo: string | null;
  githubOk: boolean;
  projects: number;
  conversations: number;
  keys: number;
};

function MemberRow({ m, features, onChange }: { m: Member; features: Feature[]; onChange: () => void }) {
  const updateFn = useServerFn(memberUpdate);
  const removeFn = useServerFn(memberRemove);
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [convs, setConvs] = useState(false);
  const [panel, setPanel] = useState(false);
  const [f, setF] = useState({ features: m.features, houseAi: m.houseAi, houseLimit: m.houseLimit });
  const upd = useMutation({
    mutationFn: (patch: Record<string, unknown>) => updateFn({ data: { email: m.email, ...patch } as any }),
    onSuccess: () => {
      toast.success("Salvo");
      setEdit(false);
      onChange();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const rm = useMutation({
    mutationFn: () => removeFn({ data: { email: m.email } }),
    onSuccess: () => {
      toast.success("Membro removido");
      onChange();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const label = (id: string) => features.find((x) => x.id === id)?.label ?? id;
  return (
    <li className="rounded-xl border border-white/[0.08] p-3 text-[12px]">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-sm">{m.name || m.email}</b>
        {m.name ? <span className="text-muted-foreground">{m.email}</span> : null}
        <span className={`rounded px-1.5 py-0.5 text-[10px] ${!m.joined ? "bg-white/10" : m.active ? "bg-[oklch(0.8_0.16_150/0.15)] text-[oklch(0.8_0.16_150)]" : "bg-destructive/15 text-destructive"}`}>
          {!m.joined ? "convite enviado" : m.active ? "ativo" : "desativado"}
        </span>
      </div>
      <p className="mt-1 text-muted-foreground">
        Funções: {m.features.length ? m.features.map(label).join(", ") : "nenhuma"} · IAs da extensão: {m.houseAi ? `sim (${m.houseUsedToday}/${m.houseLimit} hoje)` : "não"}
      </p>
      <p className="text-muted-foreground">
        {m.projects} projeto(s) · {m.conversations} conversa(s) · {m.keys} chave(s) de IA · GitHub: {m.githubOk ? m.githubRepo : "não ligado"}
      </p>
      <div className="mt-2 flex flex-wrap gap-3">
        <button onClick={() => setEdit(!edit)} className="text-primary">{edit ? "Fechar" : "Editar acesso"}</button>
        {m.joined ? (
          <button onClick={() => upd.mutate({ active: !m.active })} className="text-muted-foreground">{m.active ? "Desativar" : "Reativar"}</button>
        ) : null}
        {m.userId ? (
          <button onClick={() => setPanel(!panel)} className="inline-flex items-center gap-1 font-semibold text-primary">
            <Eye className="size-3.5" /> {panel ? "Fechar painel" : "Ver painel"}
          </button>
        ) : null}
        {m.userId ? (
          <button onClick={() => setConvs(!convs)} className="inline-flex items-center gap-1 text-muted-foreground">
            <MessagesSquare className="size-3.5" /> Conversas
          </button>
        ) : null}
        {confirm ? (
          <span className="inline-flex items-center gap-2">
            Remover e apagar as chaves dele?
            <button onClick={() => rm.mutate()} className="font-semibold text-destructive">Sim, remover</button>
            <button onClick={() => setConfirm(false)} className="text-muted-foreground">Não</button>
          </span>
        ) : (
          <button onClick={() => setConfirm(true)} className="inline-flex items-center gap-1 text-destructive">
            <Trash2 className="size-3.5" /> Remover
          </button>
        )}
      </div>
      {edit ? (
        <div className="mt-3 grid gap-2">
          <FeaturePicks features={features} value={f.features} onChange={(v) => setF({ ...f, features: v })} />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.houseAi} onChange={(e) => setF({ ...f, houseAi: e.target.checked })} /> IAs da extensão, até
            <input aria-label="Limite por dia" type="number" min={0} max={100000} value={f.houseLimit} onChange={(e) => setF({ ...f, houseLimit: Number(e.target.value) })} className="w-20 rounded border border-white/10 bg-black/30 px-1.5 py-1" />
            usos por dia
          </label>
          <button onClick={() => upd.mutate(f)} disabled={upd.isPending} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
            Salvar acesso
          </button>
        </div>
      ) : null}
      {panel && m.userId ? <MemberPanelViewer userId={m.userId} name={m.name || m.email} /> : null}
      {convs && m.userId ? <MemberConversations userId={m.userId} /> : null}
    </li>
  );
}

function MemberConversations({ userId }: { userId: string }) {
  const listFn = useServerFn(chatListConversations);
  const getFn = useServerFn(chatGetConversation);
  const list = useQuery({ queryKey: ["member-convs", userId], queryFn: () => listFn({ data: { userId } }) });
  const [open, setOpen] = useState<string | null>(null);
  const msgs = useQuery({ queryKey: ["member-conv", open], queryFn: () => getFn({ data: { id: open! } }), enabled: Boolean(open) });
  return (
    <div className="mt-3 rounded-lg border border-white/[0.07] p-2">
      {list.isLoading ? <p className="text-muted-foreground">Carregando…</p> : null}
      {!list.isLoading && !(list.data?.rows ?? []).length ? <p className="text-muted-foreground">Nenhuma conversa.</p> : null}
      <ul className="space-y-1">
        {((list.data?.rows ?? []) as any[]).map((c) => (
          <li key={c.id}>
            <button onClick={() => setOpen(open === c.id ? null : c.id)} className="inline-flex items-center gap-1 text-left">
              <Eye className="size-3.5 text-primary" /> {c.title}
              <span className="text-muted-foreground"> · {new Date(c.updated_at).toLocaleString("pt-BR")}</span>
            </button>
            {open === c.id ? (
              <div className="mt-1 max-h-80 space-y-2 overflow-y-auto rounded border border-white/[0.06] bg-black/20 p-2">
                {msgs.isLoading ? <p className="text-muted-foreground">Carregando…</p> : null}
                {((msgs.data ?? []) as any[]).map((x) => (
                  <p key={x.id} className="whitespace-pre-wrap">
                    <b className={x.role === "user" ? "text-primary" : ""}>{x.role === "user" ? "Membro" : "Nexus"}:</b> {String(x.content ?? "").slice(0, 2000)}
                  </p>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[10px] text-muted-foreground">Só leitura: o membro não é avisado.</p>
    </div>
  );
}

function House({ providers, selected, onDone }: { providers: { slug: string; name: string }[]; selected: string[]; onDone: () => void }) {
  const setFn = useServerFn(houseSet);
  const [v, setV] = useState(selected);
  const m = useMutation({
    mutationFn: () => setFn({ data: { slugs: v } }),
    onSuccess: () => {
      toast.success("IAs da extensão salvas");
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <Panel title="IAs da extensão (compartilhadas)" icon={Sparkles}>
      <p className="text-[12px] text-muted-foreground">
        A única coisa compartilhada entre as 6 contas. Membros com "IAs da extensão" ligadas usam as contas marcadas aqui, com o limite
        diário de cada um. Nenhum outro provedor seu é compartilhado: cada membro usa as chaves dele (com tutorial) e os gratuitos sem chave, que ficam ligados na conta dele.
      </p>
      {!providers.length ? (
        <p className="mt-2 rounded-lg border border-white/[0.07] p-2 text-[12px] text-muted-foreground">
          A extensão ainda não foi instalada. Quando ela entrar, cada conta dela aparece aqui para você marcar.
        </p>
      ) : null}
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {providers.map((p) => (
          <label key={p.slug} className="flex items-center gap-2 text-[12px]">
            <input type="checkbox" checked={v.includes(p.slug)} onChange={(e) => setV(e.target.checked ? [...v, p.slug] : v.filter((x) => x !== p.slug))} /> {p.name}
          </label>
        ))}
      </div>
      <button onClick={() => m.mutate()} disabled={m.isPending} className="mt-3 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
        Salvar IAs da extensão
      </button>
    </Panel>
  );
}

function Pending({ items, emails, onDone }: { items: { id: string; name: string; target: string; doc: string; owner: string | null; code: string }[]; emails: Map<string, string>; onDone: () => void }) {
  const reviewFn = useServerFn(componentReview);
  const [show, setShow] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (v: { id: string; approve: boolean }) => reviewFn({ data: v }),
    onSuccess: (_r, v) => {
      toast.success(v.approve ? "Aprovada: entrou no kit de todos" : "Recusada");
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <Panel title={`Para aprovar (${items.length})`} icon={GraduationCap}>
      <p className="text-[12px] text-muted-foreground">Peças que os projetos dos membros aprenderam. Só entram no kit da Nexus (de todos) se você aprovar.</p>
      {!items.length ? <p className="mt-2 text-sm text-muted-foreground">Nada esperando.</p> : null}
      <ul className="mt-2 space-y-2">
        {items.map((c) => (
          <li key={c.id} className="rounded-lg border border-white/[0.07] p-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-2">
              <b>{c.name}</b>
              <span className="text-muted-foreground">
                {c.target === "landing" ? "seção de site" : c.target === "livre" ? "peça do modo livre" : "tela de sistema"} · de {c.owner ? emails.get(c.owner) ?? "membro" : "membro"}
              </span>
              <div className="ml-auto flex gap-2">
                <button onClick={() => setShow(show === c.id ? null : c.id)} className="text-muted-foreground">{show === c.id ? "Esconder código" : "Ver código"}</button>
                <button onClick={() => m.mutate({ id: c.id, approve: true })} aria-label={`Aprovar ${c.name}`} className="inline-flex items-center gap-1 text-[oklch(0.8_0.16_150)]">
                  <Check className="size-3.5" /> Aprovar
                </button>
                <button onClick={() => m.mutate({ id: c.id, approve: false })} aria-label={`Recusar ${c.name}`} className="inline-flex items-center gap-1 text-destructive">
                  <X className="size-3.5" /> Recusar
                </button>
              </div>
            </div>
            {c.doc ? <p className="mt-1 text-muted-foreground">{c.doc}</p> : null}
            {show === c.id ? <pre className="mt-2 max-h-64 overflow-auto rounded bg-black/40 p-2 text-[11px]">{c.code}</pre> : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
