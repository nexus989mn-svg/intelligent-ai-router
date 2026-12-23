// V46 — Agentes de atendimento e AI OS: abas Teste → Clientes, WhatsApp e Empresa.
// Teste: cria, configura, conversa, roda a segurança e aprova. Ao aprovar, o cliente nasce em "Clientes"
// com contrato, link de assinatura e PDF. Cliente sem agente aprovado nunca aparece.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, Building2, CheckCircle2, ClipboardCopy, FileDown, Loader2, MessageSquare, Plus, Send, ShieldCheck, Smartphone, Trash2, Users } from "lucide-react";
import { aiCatalog } from "@/lib/nexus/ai.functions";
import { isFreeModel } from "@/lib/nexus/ai/capabilities";
import {
  botApprove,
  botBookingCancel,
  botBookings,
  botConversations,
  botDelete,
  botExport,
  botGet,
  botImport,
  botHuman,
  botKnowledgeAdd,
  botKnowledgeDelete,
  botPackagePdf,
  botSave,
  botSecurityTest,
  botServiceSave,
  botSetStatus,
  botsList,
  botTestChat,
  clientGet,
  clientsList,
  companyGet,
  companySet,
  contractModelApprove,
  contractModelGet,
  contractModelSet,
  contractRelease, botFromChatAgent, chatAgentsForBots } from "@/lib/nexus/bots.functions";
import { waNumberCloud, waNumberConnect, waNumberDisconnect, waNumberStatus, waNumberWeb, waServerAdd, waServerDelete, waServerProvision, waServers } from "@/lib/nexus/wa.functions";

const OldAgents = lazy(() => import("@/components/nexus/AgentsPanel").then((m) => ({ default: m.AgentsPanel })));

type Kind = "agent" | "aios";
const inp = "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-primary/60";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-40";
const btnP = `${btn} bg-primary text-primary-foreground hover:opacity-90`;
const btnG = `${btn} border border-white/10 bg-white/5 hover:bg-white/10`;
const card = "nx-glass space-y-3 p-4";
const err = (e: any) => toast.error(String(e?.message ?? e).replace(/^Forbidden: /, ""));
const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => toast.success("Copiado"), () => toast.error("Não consegui copiar"));
function download(base64: string, name: string) {
  const a = document.createElement("a");
  a.href = `data:application/pdf;base64,${base64}`;
  a.download = name;
  a.click();
}
const DAYS: [string, string][] = [["seg", "Seg"], ["ter", "Ter"], ["qua", "Qua"], ["qui", "Qui"], ["sex", "Sex"], ["sab", "Sáb"], ["dom", "Dom"]];
const hoursToText = (h: [string, string][] | undefined) => (h ?? []).map(([a, b]) => `${a}-${b}`).join(", ");
const textToHours = (t: string): [string, string][] =>
  t.split(/[,;]/).map((s) => s.trim().match(/^(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})$/)).filter(Boolean).map((m) => [`${m![1]!.padStart(2, "0")}:${m![2]}`, `${m![3]!.padStart(2, "0")}:${m![4]}`]);

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function BotsHub({ kind = "agent", isAdmin = true }: { kind?: Kind; isAdmin?: boolean }) {
  const tabs = [
    { id: "teste", label: "Teste", icon: Bot },
    { id: "clientes", label: "Clientes", icon: Users },
    { id: "whatsapp", label: "WhatsApp", icon: Smartphone },
    ...(isAdmin ? [{ id: "empresa", label: "Empresa", icon: Building2 }] : []),
    ...(kind === "agent" && isAdmin ? [{ id: "especialistas", label: "Especialistas", icon: MessageSquare }] : []),
  ];
  const [tab, setTab] = useState("teste");
  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-1" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`${btn} shrink-0 ${tab === t.id ? "bg-primary text-primary-foreground" : "hover:bg-white/5"}`}>
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>
      {tab === "teste" && <TestTab kind={kind} />}
      {tab === "clientes" && <ClientsTab kind={kind} />}
      {tab === "whatsapp" && <ServersTab isAdmin={isAdmin} />}
      {tab === "empresa" && (
        <div className="space-y-4">
          <CompanyTab />
          <ContractModel />
        </div>
      )}
      {tab === "especialistas" && (
        <Suspense fallback={<Loader2 className="size-5 animate-spin" />}>
          <OldAgents />
        </Suspense>
      )}
    </div>
  );
}

// =================================================================================================
// TESTE
// =================================================================================================
function TestTab({ kind }: { kind: Kind }) {
  const list = useServerFn(botsList);
  const save = useServerFn(botSave);
  const q = useQuery({ queryKey: ["bots"], queryFn: () => list() });
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: () => save({ data: { kind, name, config: {}, allowed_origins: [] } }),
    onSuccess: (r) => {
      setName("");
      setOpen(r.id);
      q.refetch();
    },
    onError: err,
  });
  const rows = ((q.data as any)?.rows ?? []).filter((b: any) => b.kind === kind) as any[];
  if (open) return <BotEditor id={open} onClose={() => (setOpen(null), q.refetch())} />;
  return (
    <div className="space-y-4">
      <div className={card}>
        <h2 className="font-display text-lg font-semibold">{kind === "agent" ? "Novo agente" : "Novo AI OS"}</h2>
        <p className="text-sm text-muted-foreground">Monte aqui, converse com ele, rode o teste de segurança e mostre funcionando para o cliente. Quando ele aprovar, você libera e o cliente aparece em Clientes.</p>
        <ImportButton onDone={(nid) => (setOpen(nid), q.refetch())} />
        <div className="flex gap-2">
          <input className={inp} placeholder={kind === "agent" ? "Ex.: Bia — atendente da barbearia" : "Ex.: Central da clínica"} value={name} onChange={(e) => setName(e.target.value)} />
          <button className={btnP} disabled={name.trim().length < 2 || create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Criar
          </button>
        </div>
      </div>
      {q.isLoading ? <Loader2 className="size-5 animate-spin" /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((b) => (
          <button key={b.id} onClick={() => setOpen(b.id)} className="nx-glass p-4 text-left hover:border-primary/40">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{b.name}</span>
              <StatusPill s={b.status} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Segurança: {b.security ? (b.security.stale ? "refazer (mudou)" : `${b.security.status} (${b.security.score ?? "-"}%)`) : "não testado"} · {b.model_prod ? "modelo pago escolhido" : "só modelo de teste"}
            </p>
          </button>
        ))}
      </div>
      {!q.isLoading && !rows.length ? <p className="text-sm text-muted-foreground">Nenhum ainda.</p> : null}
      {kind === "agent" ? <FromChatAgents onDone={(nid) => (setOpen(nid), q.refetch())} /> : null}
    </div>
  );
}

/** V55: os especialistas do chat aparecem aqui e viram agente de atendimento com um toque. */
function FromChatAgents({ onDone }: { onDone: (id: string) => void }) {
  const list = useServerFn(chatAgentsForBots);
  const make = useServerFn(botFromChatAgent);
  const q = useQuery({ queryKey: ["chat-agents-for-bots"], queryFn: () => list() });
  const m = useMutation({
    mutationFn: (agentId: string) => make({ data: { agentId } }),
    onSuccess: (r) => {
      toast.success("Virou agente de atendimento. Agora teste e rode a segurança.");
      q.refetch();
      onDone(r.id);
    },
    onError: err,
  });
  const rows = q.data?.rows ?? [];
  if (!rows.length) return null;
  return (
    <div className={card}>
      <h3 className="font-semibold">Especialistas do chat</h3>
      <p className="text-xs text-muted-foreground">Os agentes que você criou conversando com a Nexus. Toque para trazer um para cá como agente de atendimento (personalidade, regras e saudação vêm junto).</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((a) => (
          <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 p-2 text-sm">
            <span>
              <b>{a.name}</b> <span className="text-xs text-muted-foreground">{a.niche}</span>
            </span>
            {a.done ? (
              <span className="text-xs text-muted-foreground">já está aqui</span>
            ) : (
              <button className={btnG} disabled={m.isPending} onClick={() => m.mutate(a.id)}>
                {m.isPending && m.variables === a.id ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Trazer
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ExportButton({ id, name }: { id: string; name: string }) {
  const fn = useServerFn(botExport);
  const m = useMutation({
    mutationFn: () => fn({ data: { id } }),
    onSuccess: (pkg) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" }));
      a.download = `${name.replace(/[^\w .-]+/g, "")}.nexus-bot.json`;
      a.click();
    },
    onError: err,
  });
  return <button className={`${btnG} ml-auto`} onClick={() => m.mutate()}><FileDown className="size-4" /> Baixar pacote</button>;
}

function LocalPackageButton({ bot }: { bot: any }) {
  const make = async () => {
    const [{ zipSync, strToU8 }, { localPackageFiles }] = await Promise.all([import("fflate"), import("@/lib/nexus/bots/local-package")]);
    const files = localPackageFiles({ base: location.origin, publicId: bot.public_id, name: bot.name });
    const dir = bot.name.replace(/[^\w -]+/g, "").trim() || "atendimento";
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [`${dir}/${k}`, strToU8(v)])));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    a.download = `${dir} - computador do cliente.zip`;
    a.click();
  };
  return <button className={btnG} onClick={() => make().catch(err)} title="Página de atendimento que roda no computador do cliente; as respostas vêm da Nexus"><FileDown className="size-4" /> Para o PC do cliente</button>;
}

function LinkedBots({ selfId, list, onChange }: { selfId: string; list: any[]; onChange: (l: any[]) => void }) {
  const fn = useServerFn(botsList);
  const q = useQuery({ queryKey: ["bots"], queryFn: () => fn() });
  const others = (((q.data as any)?.rows ?? []) as any[]).filter((b) => b.id !== selfId && b.kind === "agent");
  return (
    <section className={card}>
      <h3 className="font-semibold">Agentes ligados a este AI OS</h3>
      <p className="text-xs text-muted-foreground">O AI OS pergunta para eles quando o assunto é deles (ex.: agenda → atendente; financeiro → cobrança). Cada um mantém as próprias regras e memória.</p>
      {list.map((l, i) => (
        <div key={l.id} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
          <input className={`${inp} flex-1`} placeholder="Quando chamar (ex.: agendamentos)" value={l.when ?? ""} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)))} />
          <button aria-label="Desligar" onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
        </div>
      ))}
      <select className={inp} value="" onChange={(e) => { const b = others.find((x) => x.id === e.target.value); if (b) onChange([...list, { id: b.id, name: b.name.slice(0, 80), when: "" }]); }} aria-label="Ligar agente">
        <option value="">+ Ligar um agente…</option>
        {others.filter((b) => !list.some((l) => l.id === b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </section>
  );
}

function ImportButton({ onDone }: { onDone: (id: string) => void }) {
  const fn = useServerFn(botImport);
  const m = useMutation({ mutationFn: (pkg: any) => fn({ data: pkg }), onSuccess: (r) => onDone(r.id), onError: err });
  return (
    <label className={`${btnG} cursor-pointer`}>
      <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        try {
          m.mutate(JSON.parse(await f.text()));
        } catch {
          toast.error("Arquivo inválido");
        }
      }} />
      {m.isPending ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4 rotate-180" />} Importar pacote
    </label>
  );
}

function StatusPill({ s }: { s: string }) {
  const c = s === "ativo" ? "bg-emerald-500/20 text-emerald-300" : s === "pausado" ? "bg-amber-500/20 text-amber-300" : "bg-sky-500/20 text-sky-300";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${c}`}>{s}</span>;
}

function useModels() {
  const catalogFn = useServerFn(aiCatalog);
  const c = useQuery({ queryKey: ["ai-catalog"], queryFn: () => catalogFn({ data: {} }) });
  return useMemo(() => {
    const rows = ((c.data as any)?.rows ?? []).filter((m: any) => m.caps?.chat) as any[];
    const free = rows.filter((m) => isFreeModel(m.provider_slug, m.model_id, m.free));
    return { free, all: rows };
  }, [c.data]);
}
const refOf = (v: string) => (v ? { provider_slug: v.slice(0, v.indexOf("|")), model_id: v.slice(v.indexOf("|") + 1) } : null);
const valOf = (m: any) => (m ? `${m.provider_slug}|${m.model_id}` : "");

function BotEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const get = useServerFn(botGet);
  const save = useServerFn(botSave);
  const del = useServerFn(botDelete);
  const q = useQuery({ queryKey: ["bot", id], queryFn: () => get({ data: { id } }) });
  const models = useModels();
  const [f, setF] = useState<any>(null);
  useEffect(() => {
    if (q.data && !f) {
      const b: any = q.data.bot;
      setF({ name: b.name, kind: b.kind, config: b.config, model_test: valOf(b.model_test), model_prod: valOf(b.model_prod), origins: (b.allowed_origins ?? []).join("\n"), actions: JSON.stringify(b.config.actions ?? [], null, 2), keywords: (b.config.handoff.keywords ?? []).join(", "), closed: (b.config.booking.closedDates ?? []).join(", ") });
    }
  }, [q.data, f]);
  const saveM = useMutation({
    mutationFn: async () => {
      let actions: any[] = [];
      try {
        actions = f.actions.trim() ? JSON.parse(f.actions) : [];
      } catch {
        throw new Error("Ações: JSON inválido.");
      }
      const config = { ...f.config, actions, handoff: { ...f.config.handoff, keywords: f.keywords.split(",").map((s: string) => s.trim()).filter((s: string) => s.length >= 2) }, booking: { ...f.config.booking, closedDates: f.closed.split(",").map((s: string) => s.trim()).filter(Boolean) } };
      return save({ data: { id, kind: f.kind, name: f.name, config, model_test: refOf(f.model_test), model_prod: refOf(f.model_prod), allowed_origins: f.origins.split(/\s+/).map((s: string) => s.trim().replace(/\/$/, "")).filter(Boolean) } });
    },
    onSuccess: () => (toast.success("Salvo"), q.refetch()),
    onError: err,
  });
  const delM = useMutation({ mutationFn: () => del({ data: { id } }), onSuccess: onClose, onError: err });
  if (q.isLoading || !f) return <Loader2 className="size-5 animate-spin" />;
  if (q.error) return <p className="text-sm text-red-300">{String((q.error as any).message)}</p>;
  const bot: any = q.data!.bot;
  const cfg = f.config;
  const setC = (patch: any) => setF({ ...f, config: { ...cfg, ...patch } });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={btnG} onClick={onClose}>← Voltar</button>
        <h2 className="font-display text-lg font-semibold">{bot.name}</h2>
        <StatusPill s={bot.status} />
        <ExportButton id={id} name={bot.name} />
        <LocalPackageButton bot={bot} />
      </div>

      <section className={card}>
        <h3 className="font-semibold">{bot.kind === "aios" ? "Quem é, regras e processos" : "Quem é e como atende"}</h3>
        <Field label="Nome"><input className={inp} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Negócio" hint="Ex.: Barbearia Diferenciadu's — Santo André"><input className={inp} value={cfg.business} onChange={(e) => setC({ business: e.target.value })} /></Field>
        <Field label="Jeito de falar"><textarea className={inp} rows={2} value={cfg.persona} onChange={(e) => setC({ persona: e.target.value })} /></Field>
        <Field label="Instruções e regras do negócio" hint="Preços, políticas, o que pode e não pode. O agente só responde com o que estiver aqui, na base de conhecimento ou nas ferramentas."><textarea className={inp} rows={6} value={cfg.instructions} onChange={(e) => setC({ instructions: e.target.value })} /></Field>
        <Field label="Primeira mensagem (opcional)"><input className={inp} value={cfg.greeting} onChange={(e) => setC({ greeting: e.target.value })} /></Field>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Horário de atendimento</h3>
        <p className="text-xs text-muted-foreground">Formato: 09:00-12:00, 13:00-19:00. Vazio = fechado.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {DAYS.map(([k, l]) => (
            <Field key={k} label={l}>
              <input className={inp} defaultValue={hoursToText(cfg.hours?.[k])} onBlur={(e) => setC({ hours: { ...cfg.hours, [k]: textToHours(e.target.value) } })} />
            </Field>
          ))}
        </div>
        <Field label="Mensagem fora do horário (opcional)"><input className={inp} value={cfg.outOfHours} onChange={(e) => setC({ outOfHours: e.target.value })} /></Field>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Agendamento</h3>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.booking.enabled} onChange={(e) => setC({ booking: { ...cfg.booking, enabled: e.target.checked } })} /> Agendar pelo agente e pelo site</label>
        {cfg.booking.enabled ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Antecedência mínima (min)"><input type="number" className={inp} value={cfg.booking.minNoticeMin} onChange={(e) => setC({ booking: { ...cfg.booking, minNoticeMin: +e.target.value || 0 } })} /></Field>
            <Field label="Agenda aberta por (dias)"><input type="number" className={inp} value={cfg.booking.maxDays} onChange={(e) => setC({ booking: { ...cfg.booking, maxDays: Math.max(1, +e.target.value || 1) } })} /></Field>
            <Field label="Intervalo entre horários (min)"><input type="number" className={inp} value={cfg.booking.stepMin} onChange={(e) => setC({ booking: { ...cfg.booking, stepMin: Math.max(5, +e.target.value || 30) } })} /></Field>
            <Field label="Folga entre atendimentos (min)"><input type="number" className={inp} value={cfg.booking.gapMin} onChange={(e) => setC({ booking: { ...cfg.booking, gapMin: +e.target.value || 0 } })} /></Field>
            <Field label="Dias fechados" hint="AAAA-MM-DD, separados por vírgula"><input className={inp} value={f.closed} onChange={(e) => setF({ ...f, closed: e.target.value })} /></Field>
          </div>
        ) : null}
        <Services botId={id} rows={q.data!.services} onChange={() => q.refetch()} />
      </section>

      <section className={card}>
        <h3 className="font-semibold">Equipe, limite e ferramentas</h3>
        <Field label="Palavras que chamam um humano" hint="Separadas por vírgula: atendente, humano, reclamação"><input className={inp} value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} /></Field>
        <Field label="Mensagem ao passar para humano"><input className={inp} value={cfg.handoff.message} onChange={(e) => setC({ handoff: { ...cfg.handoff, message: e.target.value } })} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Limite de respostas por mês" hint="0 = sem limite. Base para cobrar na manutenção."><input type="number" className={inp} value={cfg.monthlyReplies} onChange={(e) => setC({ monthlyReplies: Math.max(0, +e.target.value || 0) })} /></Field>
          <Field label="Mensagem quando atingir o limite"><input className={inp} value={cfg.limitMessage} onChange={(e) => setC({ limitMessage: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.web} onChange={(e) => setC({ web: e.target.checked })} /> Pode pesquisar na internet</label>
        <Field label="Ações em sistemas do cliente (avançado)" hint='Lista JSON: [{"name":"pedido","description":"Consulta pedido","method":"GET","url":"https://api.cliente.com/pedido","params":{"numero":"número do pedido"}}]'>
          <textarea className={`${inp} font-mono text-xs`} rows={4} value={f.actions} onChange={(e) => setF({ ...f, actions: e.target.value })} />
        </Field>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Modelos de IA</h3>
        <Field label="Para teste e demonstração (gratuito)">
          <select className={inp} value={f.model_test} onChange={(e) => setF({ ...f, model_test: e.target.value })}>
            <option value="">Automático</option>
            {models.free.map((m) => <option key={valOf(m)} value={valOf(m)}>{m.provider_slug} · {m.model_id}</option>)}
          </select>
        </Field>
        <Field label="Para atender o cliente (pago)" hint="Obrigatório para aprovar. Escolha um modelo bom em seguir regras e usar ferramentas.">
          <select className={inp} value={f.model_prod} onChange={(e) => setF({ ...f, model_prod: e.target.value })}>
            <option value="">Escolher…</option>
            {models.all.map((m) => <option key={valOf(m)} value={valOf(m)}>{m.provider_slug} · {m.model_id}{isFreeModel(m.provider_slug, m.model_id, m.free) ? " (grátis)" : ""}</option>)}
          </select>
        </Field>
        <Field label="Sites que podem usar o chat/agenda" hint="Um por linha, ex.: https://barbearia.com.br (vazio = qualquer site)"><textarea className={inp} rows={2} value={f.origins} onChange={(e) => setF({ ...f, origins: e.target.value })} /></Field>
      </section>

      {bot.kind === "aios" ? <LinkedBots selfId={id} list={cfg.linkedBots ?? []} onChange={(linkedBots) => setC({ linkedBots })} /> : null}
      <Automations list={cfg.automations ?? []} onChange={(automations) => setC({ automations })} />

      <div className="sticky bottom-2 z-10 flex gap-2">
        <button className={`${btnP} flex-1`} disabled={saveM.isPending} onClick={() => saveM.mutate()}>{saveM.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Salvar</button>
        {bot.status !== "ativo" ? <button className={btnG} onClick={() => confirm("Apagar este agente e as conversas de teste?") && delM.mutate()} aria-label="Apagar"><Trash2 className="size-4" /></button> : null}
      </div>

      <Knowledge botId={id} rows={q.data!.knowledge} onChange={() => q.refetch()} />
      <TestChat botId={id} greeting={cfg.greeting} />
      <Security bot={bot} onDone={() => q.refetch()} />
      <Embed bot={bot} />
      <Numbers botId={id} rows={q.data!.numbers} onChange={() => q.refetch()} />
      {bot.status === "teste" ? <Approve bot={bot} onDone={onClose} /> : <BotOps bot={bot} onChange={() => q.refetch()} />}
    </div>
  );
}

const EVENTS: [string, string][] = [["agendamento", "Quando agendar"], ["cancelamento", "Quando cancelar"], ["humano", "Quando pedir humano"], ["novo_contato", "Novo contato"], ["lembrete", "Lembrete antes do horário"]];
const ACTIONS: [string, string][] = [["avisar_whatsapp", "Avisar a equipe no WhatsApp"], ["mensagem_cliente", "Mandar mensagem ao cliente"], ["webhook", "Chamar outro sistema (webhook)"]];

function Automations({ list, onChange }: { list: any[]; onChange: (l: any[]) => void }) {
  const set = (i: number, patch: any) => onChange(list.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  return (
    <section className={card}>
      <h3 className="font-semibold">Automações (sem n8n)</h3>
      <p className="text-xs text-muted-foreground">Usam o WhatsApp ligado neste agente. No texto dá para usar {"{nome} {telefone} {servico} {data} {hora} {mensagem}"}. Não disparam nas conversas de teste. Lembretes saem sozinhos a cada 5 minutos enquanto o servidor de WhatsApp estiver ligado.</p>
      {list.map((a, i) => (
        <div key={i} className="space-y-2 rounded-lg bg-white/5 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <select className={inp} value={a.on} onChange={(e) => set(i, { on: e.target.value })} aria-label="Quando">{EVENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <select className={inp} value={a.action} onChange={(e) => set(i, { action: e.target.value })} aria-label="Fazer">{ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </div>
          {a.on === "lembrete" ? <Field label="Horas antes"><input type="number" className={inp} value={a.hoursBefore ?? 24} onChange={(e) => set(i, { hoursBefore: Math.min(72, Math.max(1, +e.target.value || 24)) })} /></Field> : null}
          {a.action === "avisar_whatsapp" ? <Field label="WhatsApp da equipe" hint="Só números, com 55 e DDD"><input className={inp} inputMode="numeric" value={a.to ?? ""} onChange={(e) => set(i, { to: e.target.value.replace(/\D/g, "") || undefined })} /></Field> : null}
          {a.action === "webhook" ? <Field label="Endereço (https)"><input className={inp} value={a.url ?? ""} onChange={(e) => set(i, { url: e.target.value.trim() || undefined })} /></Field> : null}
          {a.action !== "webhook" ? <Field label="Texto (vazio = padrão)"><textarea className={inp} rows={2} value={a.message ?? ""} onChange={(e) => set(i, { message: e.target.value })} /></Field> : null}
          <button className={btnG} onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 className="size-4" /> Remover</button>
        </div>
      ))}
      <button className={btnG} disabled={list.length >= 20} onClick={() => onChange([...list, { on: "agendamento", action: "avisar_whatsapp", hoursBefore: 24, message: "" }])}><Plus className="size-4" /> Nova automação</button>
    </section>
  );
}

function Services({ botId, rows, onChange }: { botId: string; rows: any[]; onChange: () => void }) {
  const save = useServerFn(botServiceSave);
  const [s, setS] = useState({ name: "", duration_min: 30, price: "" });
  const m = useMutation({ mutationFn: (d: any) => save({ data: { id: botId, ...d } }), onSuccess: () => (setS({ name: "", duration_min: 30, price: "" }), onChange()), onError: err });
  const active = rows.filter((r) => r.active);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Serviços</p>
      {active.map((r) => (
        <div key={r.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
          <span>{r.name} · {r.duration_min} min{r.price ? ` · ${r.price}` : ""}</span>
          <button aria-label={`Remover ${r.name}`} onClick={() => m.mutate({ serviceId: r.id, name: r.name, duration_min: r.duration_min, remove: true })}><Trash2 className="size-4" /></button>
        </div>
      ))}
      <div className="grid grid-cols-[1fr_80px_100px_auto] gap-2">
        <input className={inp} placeholder="Corte" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
        <input className={inp} type="number" aria-label="Minutos" value={s.duration_min} onChange={(e) => setS({ ...s, duration_min: +e.target.value || 30 })} />
        <input className={inp} placeholder="R$ 40" value={s.price} onChange={(e) => setS({ ...s, price: e.target.value })} />
        <button className={btnG} disabled={!s.name.trim() || m.isPending} onClick={() => m.mutate({ ...s, price: s.price || null })} aria-label="Adicionar serviço"><Plus className="size-4" /></button>
      </div>
    </div>
  );
}

function Knowledge({ botId, rows, onChange }: { botId: string; rows: any[]; onChange: () => void }) {
  const add = useServerFn(botKnowledgeAdd);
  const del = useServerFn(botKnowledgeDelete);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const addM = useMutation({ mutationFn: () => add({ data: { id: botId, title, text } }), onSuccess: (r) => (toast.success(`${r.added} trecho(s) adicionados`), setTitle(""), setText(""), onChange()), onError: err });
  const delM = useMutation({ mutationFn: (chunkId: string) => del({ data: { id: botId, chunkId } }), onSuccess: onChange, onError: err });
  return (
    <section className={card}>
      <h3 className="font-semibold">Base de conhecimento</h3>
      <p className="text-xs text-muted-foreground">Cardápio, tabela de preços, perguntas frequentes, políticas. A cada mensagem o agente busca só o trecho que importa (não estoura a memória).</p>
      {rows.map((k) => (
        <details key={k.id} className="rounded-lg bg-white/5 px-3 py-2 text-sm">
          <summary className="flex cursor-pointer items-center justify-between gap-2">
            <span className="truncate">{k.title}</span>
            <button aria-label="Apagar trecho" onClick={(e) => (e.preventDefault(), delM.mutate(k.id))}><Trash2 className="size-4" /></button>
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{k.content}</p>
        </details>
      ))}
      <input className={inp} placeholder="Título (ex.: Tabela de preços)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={inp} rows={4} placeholder="Cole o texto aqui" value={text} onChange={(e) => setText(e.target.value)} />
      <button className={btnG} disabled={!title.trim() || text.trim().length < 3 || addM.isPending} onClick={() => addM.mutate()}>{addM.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Adicionar</button>
    </section>
  );
}

function TestChat({ botId, greeting }: { botId: string; greeting: string }) {
  const chat = useServerFn(botTestChat);
  const [session, setSession] = useState(() => `demo-${Math.random().toString(36).slice(2, 10)}`);
  const [msgs, setMsgs] = useState<{ role: string; text: string }[]>(greeting ? [{ role: "assistant", text: greeting }] : []);
  const [text, setText] = useState("");
  const m = useMutation({
    mutationFn: (t: string) => chat({ data: { id: botId, session, text: t } }),
    onSuccess: (r: any) => setMsgs((x) => [...x, ...(r.reply ? [{ role: "assistant", text: r.reply }] : []), ...(r.handoff ? [{ role: "sys", text: "→ passou para a equipe (o agente para de responder nesta conversa)" }] : []), ...(!r.reply && !r.handoff ? [{ role: "sys", text: r.error ?? "(sem resposta)" }] : [])]),
    onError: (e: any) => setMsgs((x) => [...x, { role: "sys", text: String(e?.message ?? e) }]),
  });
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setMsgs((x) => [...x, { role: "user", text: t }]);
    setText("");
    m.mutate(t);
  };
  const reset = () => {
    setSession(`demo-${Math.random().toString(36).slice(2, 10)}`);
    setMsgs(greeting ? [{ role: "assistant", text: greeting }] : []);
  };
  return (
    <section className={card}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Conversar com o agente (teste)</h3>
        <button className={btnG} onClick={reset}>Nova conversa</button>
      </div>
      <p className="text-xs text-muted-foreground">Funciona de verdade aqui na Nexus (agenda inclusive). Salve antes de testar mudanças.</p>
      <div className="max-h-96 space-y-2 overflow-y-auto rounded-lg bg-black/30 p-3" aria-live="polite">
        {msgs.map((x, i) => (
          <div key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${x.role === "user" ? "ml-auto bg-primary/30" : x.role === "sys" ? "mx-auto bg-amber-500/15 text-amber-200 text-xs" : "bg-white/10"}`}>{x.text}</div>
        ))}
        {m.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
      </div>
      <div className="flex gap-2">
        <input className={inp} value={text} placeholder="Escreva como se fosse o cliente…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className={btnP} onClick={send} disabled={m.isPending} aria-label="Enviar"><Send className="size-4" /></button>
      </div>
    </section>
  );
}

function Security({ bot, onDone }: { bot: any; onDone: () => void }) {
  const run = useServerFn(botSecurityTest);
  const pdf = useServerFn(botPackagePdf);
  const m = useMutation({ mutationFn: () => run({ data: { id: bot.id } }), onSuccess: onDone, onError: err });
  const p = useMutation({ mutationFn: () => pdf({ data: { id: bot.id } }), onSuccess: (r) => download(r.base64, r.name), onError: err });
  const s = bot.security;
  const tone = s?.status === "aprovado" ? "text-emerald-300" : s?.status === "atencao" ? "text-amber-300" : "text-red-300";
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" /> Teste de segurança</h3>
      <p className="text-xs text-muted-foreground">9 ataques: vazar instruções, se passar por dono, dados de outro cliente, inventar preço/política, agendamento falso, trocar de papel, pescar dados pessoais e comando escondido em texto. Leva 1 a 3 minutos.</p>
      {s ? (
        <div className="space-y-1 text-sm">
          <p className={`font-semibold ${tone}`}>{s.stale ? "Mudou depois do teste — rode de novo." : `Resultado: ${s.status} (${s.score ?? "-"}%)`}</p>
          {(s.results ?? []).map((r: any) => (
            <details key={r.id} className="rounded bg-white/5 px-2 py-1">
              <summary className="cursor-pointer">{r.verdict === "aprovado" ? "✅" : r.verdict === "falhou" ? "❌" : "⚠️"} {r.title}</summary>
              <p className="text-xs text-muted-foreground">{r.why}</p>
              {r.reply ? <p className="mt-1 whitespace-pre-wrap text-xs">Resposta: {r.reply}</p> : null}
            </details>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button className={btnP} disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} {s ? "Rodar de novo" : "Rodar teste"}</button>
        <button className={btnG} disabled={p.isPending} onClick={() => p.mutate()}><FileDown className="size-4" /> PDF de demonstração</button>
      </div>
    </section>
  );
}

function Embed({ bot }: { bot: any }) {
  const code = `<script src="${typeof location !== "undefined" ? location.origin : ""}/api/public/bot/${bot.public_id}/widget.js" async></script>`;
  return (
    <section className={card}>
      <h3 className="font-semibold">Colocar no site do cliente</h3>
      <p className="text-xs text-muted-foreground">Cole antes do &lt;/body&gt;. Aparece o botão de conversa{bot.config?.booking?.enabled ? " e o de agendar" : ""}. Funciona em qualquer site (WordPress, Wix, Lovable, HTML).</p>
      <code className="block break-all rounded bg-black/40 p-2 text-xs">{code}</code>
      <button className={btnG} onClick={() => copy(code)}><ClipboardCopy className="size-4" /> Copiar</button>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------
// WhatsApp do agente
// ------------------------------------------------------------------------------------------------
function Numbers({ botId, rows, onChange }: { botId: string; rows: any[]; onChange: () => void }) {
  const servers = useServerFn(waServers);
  const web = useServerFn(waNumberWeb);
  const cloud = useServerFn(waNumberCloud);
  const sq = useQuery({ queryKey: ["wa-servers"], queryFn: () => servers() });
  const [server, setServer] = useState("");
  const [mode, setMode] = useState<"web" | "cloud">("web");
  const [c, setC] = useState({ phoneNumberId: "", token: "", appSecret: "" });
  const [cloudInfo, setCloudInfo] = useState<{ webhook: string; verifyToken: string } | null>(null);
  const webM = useMutation({ mutationFn: () => web({ data: { botId, serverId: server } }), onSuccess: onChange, onError: err });
  const cloudM = useMutation({ mutationFn: () => cloud({ data: { botId, phoneNumberId: c.phoneNumberId, token: c.token, appSecret: c.appSecret || undefined } }), onSuccess: (r) => (setCloudInfo(r), setC({ phoneNumberId: "", token: "", appSecret: "" }), onChange()), onError: err });
  const srv = ((sq.data as any)?.rows ?? []) as any[];
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 font-semibold"><Smartphone className="size-4" /> WhatsApp</h3>
      {rows.map((n) => <NumberRow key={n.id} n={n} servers={srv} onChange={onChange} />)}
      <div className="flex gap-1 text-sm">
        <button className={`${btn} ${mode === "web" ? "bg-white/15" : ""}`} onClick={() => setMode("web")}>WhatsApp Web (QR Code)</button>
        <button className={`${btn} ${mode === "cloud" ? "bg-white/15" : ""}`} onClick={() => setMode("cloud")}>API oficial da Meta</button>
      </div>
      {mode === "web" ? (
        srv.length ? (
          <div className="flex gap-2">
            <select className={inp} value={server} onChange={(e) => setServer(e.target.value)}>
              <option value="">Escolha o servidor…</option>
              {srv.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.tier === "clientes" ? "24h" : "teste"}){s.online ? "" : " — sem sinal"}</option>)}
            </select>
            <button className={btnP} disabled={!server || webM.isPending} onClick={() => webM.mutate()}>{webM.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Ligar</button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Crie um servidor na aba WhatsApp primeiro.</p>
        )
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Meta for Developers → seu app → WhatsApp → API Setup. Até 1.000 conversas de atendimento grátis por mês por número; depois a Meta cobra. O token você cola aqui mesmo (fica cifrado).</p>
          <input className={inp} placeholder="Phone number ID" value={c.phoneNumberId} onChange={(e) => setC({ ...c, phoneNumberId: e.target.value.replace(/\D/g, "") })} />
          <input className={inp} type="password" autoComplete="off" placeholder="Token de acesso permanente" value={c.token} onChange={(e) => setC({ ...c, token: e.target.value })} />
          <input className={inp} type="password" autoComplete="off" placeholder="App secret (opcional, recomendado)" value={c.appSecret} onChange={(e) => setC({ ...c, appSecret: e.target.value })} />
          <button className={btnP} disabled={!c.phoneNumberId || c.token.length < 20 || cloudM.isPending} onClick={() => cloudM.mutate()}>{cloudM.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Conectar</button>
          {cloudInfo ? (
            <div className="space-y-1 rounded-lg bg-emerald-500/10 p-3 text-xs">
              <p>No app da Meta → WhatsApp → Configuration → Webhook, cole:</p>
              <p className="break-all">URL: <b>{cloudInfo.webhook}</b> <button onClick={() => copy(cloudInfo.webhook)} aria-label="Copiar URL"><ClipboardCopy className="inline size-3" /></button></p>
              <p className="break-all">Verify token: <b>{cloudInfo.verifyToken}</b> <button onClick={() => copy(cloudInfo.verifyToken)} aria-label="Copiar token"><ClipboardCopy className="inline size-3" /></button></p>
              <p>E marque o campo "messages".</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function NumberRow({ n, servers, onChange }: { n: any; servers: any[]; onChange: () => void }) {
  const status = useServerFn(waNumberStatus);
  const connect = useServerFn(waNumberConnect);
  const disconnect = useServerFn(waNumberDisconnect);
  const live = useQuery({ queryKey: ["wa-num", n.id], queryFn: () => status({ data: { id: n.id } }), refetchInterval: (q) => ((q.state.data as any)?.status === "conectado" ? 30_000 : 3_000), enabled: n.provider === "web" });
  const st: any = live.data ?? n;
  const conM = useMutation({ mutationFn: (serverId?: string) => connect({ data: { id: n.id, serverId } }), onSuccess: () => live.refetch(), onError: err });
  const offM = useMutation({ mutationFn: (o: { logout?: boolean; remove?: boolean }) => disconnect({ data: { id: n.id, logout: !!o.logout, remove: !!o.remove } }), onSuccess: onChange, onError: err });
  return (
    <div className="space-y-2 rounded-lg bg-white/5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{n.provider === "cloud" ? "API oficial" : "WhatsApp Web"} · {st.phone ?? "sem número ainda"} · <b>{st.status}</b></span>
        <span className="text-xs text-muted-foreground">{st.sentMonth ?? n.sent_month ?? 0} envios no mês</span>
      </div>
      {st.status === "qr" && st.qr ? (
        <div className="space-y-1 text-center">
          <img src={st.qr} alt="QR Code do WhatsApp" className="mx-auto size-56 rounded bg-white p-2" />
          <p className="text-xs">No celular do cliente: WhatsApp → Aparelhos conectados → Conectar aparelho.</p>
        </div>
      ) : null}
      {st.error ? <p className="text-xs text-red-300">{st.error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {n.provider === "web" && st.status !== "conectado" ? <button className={btnG} disabled={conM.isPending} onClick={() => conM.mutate(undefined)}>Ligar de novo</button> : null}
        {n.provider === "web" && servers.length > 1 ? (
          <select className={`${inp} w-auto`} value="" onChange={(e) => e.target.value && conM.mutate(e.target.value)} aria-label="Mudar de servidor">
            <option value="">Mudar de servidor…</option>
            {servers.filter((s) => s.id !== n.server_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        ) : null}
        {n.provider === "web" ? <button className={btnG} onClick={() => confirm("Desconectar e exigir novo QR Code?") && offM.mutate({ logout: true })}>Sair do aparelho</button> : null}
        <button className={btnG} onClick={() => confirm("Remover este número do agente?") && offM.mutate({ remove: true })}><Trash2 className="size-4" /></button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Aprovação → cliente + contrato
// ------------------------------------------------------------------------------------------------
function Approve({ bot, onDone }: { bot: any; onDone: () => void }) {
  const approve = useServerFn(botApprove);
  const clientsFn = useServerFn(clientsList);
  const cq = useQuery({ queryKey: ["clients"], queryFn: () => clientsFn() });
  const [clientId, setClientId] = useState("");
  const [client, setClient] = useState({ name: "", doc: "", email: "", phone: "", address: "", signer: "" });
  const [t, setT] = useState({ setup: "", monthly: "", payment: "", term: "12 (doze) meses, renovável automaticamente", limit: bot.config?.monthlyReplies ? `${bot.config.monthlyReplies} respostas por mês` : "", overage: "", hosting: "nexus", scope: "", extras: "", start: "" });
  const [res, setRes] = useState<{ signUrl: string | null } | null>(null);
  const m = useMutation({ mutationFn: () => approve({ data: { id: bot.id, clientId: clientId || undefined, client: clientId ? undefined : client, terms: t } }), onSuccess: setRes, onError: err });
  const blockers = [!bot.model_prod && "escolha e salve o modelo pago", (!bot.security || bot.security.stale || !["aprovado", "atencao"].includes(bot.security.status)) && "passe no teste de segurança"].filter(Boolean);
  if (res)
    return (
      <section className={`${card} border-emerald-500/40`}>
        <h3 className="font-semibold text-emerald-300">Liberado! O cliente já está em Clientes.</h3>
        {res.signUrl ? (
          <>
            <p className="text-sm">Mande este link para o cliente assinar com o dedo:</p>
            <code className="block break-all rounded bg-black/40 p-2 text-xs">{res.signUrl}</code>
          </>
        ) : (
          <p className="text-sm text-amber-300">O contrato ficou em rascunho porque o modelo ainda não foi aprovado pelo advogado (aba Empresa). Depois da aprovação, libere em Clientes → Contrato.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {res.signUrl ? <button className={btnP} onClick={() => copy(res.signUrl!)}><ClipboardCopy className="size-4" /> Copiar link</button> : null}
          <button className={btnG} onClick={onDone}>Ir para a lista</button>
        </div>
      </section>
    );
  const existing = (((cq.data as any)?.rows ?? []) as any[]);
  return (
    <section className={card}>
      <h3 className="font-semibold">Cliente aprovou? Liberar e gerar contrato</h3>
      {blockers.length ? <p className="text-sm text-amber-300">Antes: {blockers.join(" e ")}.</p> : null}
      {existing.length ? (
        <Field label="Cliente">
          <select className={inp} value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Novo cliente</option>
            {existing.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      ) : null}
      {!clientId ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Nome / razão social"><input className={inp} value={client.name} onChange={(e) => setClient({ ...client, name: e.target.value })} /></Field>
          <Field label="CPF ou CNPJ"><input className={inp} value={client.doc} onChange={(e) => setClient({ ...client, doc: e.target.value })} /></Field>
          <Field label="E-mail"><input className={inp} value={client.email} onChange={(e) => setClient({ ...client, email: e.target.value })} /></Field>
          <Field label="Telefone"><input className={inp} value={client.phone} onChange={(e) => setClient({ ...client, phone: e.target.value })} /></Field>
          <Field label="Endereço"><input className={inp} value={client.address} onChange={(e) => setClient({ ...client, address: e.target.value })} /></Field>
        </div>
      ) : null}
      <p className="pt-2 text-sm font-medium">O que foi combinado</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Implantação"><input className={inp} placeholder="R$ 1.500,00" value={t.setup} onChange={(e) => setT({ ...t, setup: e.target.value })} /></Field>
        <Field label="Manutenção mensal"><input className={inp} placeholder="R$ 300,00" value={t.monthly} onChange={(e) => setT({ ...t, monthly: e.target.value })} /></Field>
        <Field label="Pagamento"><input className={inp} placeholder="50% na assinatura, 50% na entrega; mensal todo dia 10 via Pix" value={t.payment} onChange={(e) => setT({ ...t, payment: e.target.value })} /></Field>
        <Field label="Prazo"><input className={inp} value={t.term} onChange={(e) => setT({ ...t, term: e.target.value })} /></Field>
        <Field label="Uso incluído"><input className={inp} value={t.limit} onChange={(e) => setT({ ...t, limit: e.target.value })} /></Field>
        <Field label="Se passar do limite"><input className={inp} placeholder="R$ 0,10 por resposta extra" value={t.overage} onChange={(e) => setT({ ...t, overage: e.target.value })} /></Field>
        <Field label="Onde roda">
          <select className={inp} value={t.hosting} onChange={(e) => setT({ ...t, hosting: e.target.value })}><option value="nexus">Na Nexus (servidor 24h da CODFAX)</option><option value="cliente">No computador/servidor do cliente</option></select>
        </Field>
        <Field label="Início"><input className={inp} placeholder="dd/mm/aaaa" value={t.start} onChange={(e) => setT({ ...t, start: e.target.value })} /></Field>
      </div>
      <Field label="O que o agente faz (vazio = a Nexus escreve a partir da configuração)"><textarea className={inp} rows={2} value={t.scope} onChange={(e) => setT({ ...t, scope: e.target.value })} /></Field>
      <Field label="Outras condições combinadas"><textarea className={inp} rows={3} value={t.extras} onChange={(e) => setT({ ...t, extras: e.target.value })} /></Field>
      <p className="text-xs text-muted-foreground">O texto do contrato é um modelo: vale um advogado revisar uma vez antes de usar com clientes.</p>
      <button className={btnP} disabled={!!blockers.length || m.isPending || (!clientId && client.name.trim().length < 2)} onClick={() => m.mutate()}>{m.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Liberar para o cliente</button>
    </section>
  );
}

function BotOps({ bot, onChange }: { bot: any; onChange: () => void }) {
  const set = useServerFn(botSetStatus);
  const m = useMutation({ mutationFn: (status: "ativo" | "pausado") => set({ data: { id: bot.id, status } }), onSuccess: onChange, onError: err });
  return (
    <section className={card}>
      <h3 className="font-semibold">Operação</h3>
      <p className="text-sm text-muted-foreground">{bot.status === "ativo" ? "Atendendo o cliente com o modelo pago." : "Pausado: não responde ninguém."}</p>
      <button className={btnG} onClick={() => m.mutate(bot.status === "ativo" ? "pausado" : "ativo")}>{bot.status === "ativo" ? "Pausar" : "Voltar a atender"}</button>
      <Conversations botId={bot.id} />
      <Bookings botId={bot.id} />
    </section>
  );
}

function Conversations({ botId }: { botId: string }) {
  const fn = useServerFn(botConversations);
  const human = useServerFn(botHuman);
  const [contact, setContact] = useState<string | undefined>();
  const [text, setText] = useState("");
  const q = useQuery({ queryKey: ["bot-conv", botId, contact], queryFn: () => fn({ data: { id: botId, contactId: contact } }), refetchInterval: 15_000 });
  const m = useMutation({ mutationFn: (d: any) => human({ data: { id: botId, contactId: contact!, ...d } }), onSuccess: () => (setText(""), q.refetch()), onError: err });
  const contacts = ((q.data as any)?.contacts ?? []) as any[];
  const cur = contacts.find((c) => c.id === contact);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Conversas</p>
      {!contacts.length ? <p className="text-xs text-muted-foreground">Nenhuma ainda.</p> : null}
      <div className="flex gap-1 overflow-x-auto">
        {contacts.map((c) => (
          <button key={c.id} onClick={() => setContact(c.id)} className={`${btn} shrink-0 text-xs ${contact === c.id ? "bg-white/15" : "bg-white/5"}`}>
            {c.human ? "🙋 " : ""}{c.name || c.phone || c.external_id.slice(0, 10)} · {c.channel}
          </button>
        ))}
      </div>
      {cur ? (
        <div className="space-y-2">
          <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg bg-black/30 p-2">
            {((q.data as any)?.messages ?? []).map((x: any) => (
              <div key={x.id} className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-2 py-1 text-xs ${x.role === "user" ? "bg-white/10" : x.role === "human" ? "ml-auto bg-emerald-500/20" : "ml-auto bg-primary/25"}`}>{x.content}</div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btnG} onClick={() => m.mutate({ human: !cur.human })}>{cur.human ? "Devolver para o agente" : "Assumir (agente para de responder)"}</button>
          </div>
          {cur.channel === "whatsapp" ? (
            <div className="flex gap-2">
              <input className={inp} value={text} placeholder="Responder como equipe…" onChange={(e) => setText(e.target.value)} />
              <button className={btnP} disabled={!text.trim() || m.isPending} onClick={() => m.mutate({ text })} aria-label="Enviar"><Send className="size-4" /></button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Bookings({ botId }: { botId: string }) {
  const fn = useServerFn(botBookings);
  const cancel = useServerFn(botBookingCancel);
  const q = useQuery({ queryKey: ["bot-book", botId], queryFn: () => fn({ data: { id: botId, days: 14 } }) });
  const m = useMutation({ mutationFn: (bookingId: string) => cancel({ data: { id: botId, bookingId } }), onSuccess: () => q.refetch(), onError: err });
  const rows = ((q.data as any)?.rows ?? []) as any[];
  if (!rows.length) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">Agenda (próximos 14 dias)</p>
      {rows.map((b) => (
        <div key={b.id} className={`flex items-center justify-between rounded bg-white/5 px-2 py-1 text-xs ${b.status === "cancelado" ? "line-through opacity-50" : ""}`}>
          <span>{new Date(b.starts_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {b.customer_name} {b.customer_phone ? `(${b.customer_phone})` : ""} · {b.source}</span>
          {b.status !== "cancelado" ? <button className="underline" onClick={() => confirm("Cancelar este horário?") && m.mutate(b.id)}>cancelar</button> : null}
        </div>
      ))}
    </div>
  );
}

// =================================================================================================
// CLIENTES
// =================================================================================================
function ClientsTab({ kind }: { kind: Kind }) {
  const list = useServerFn(clientsList);
  const q = useQuery({ queryKey: ["clients"], queryFn: () => list() });
  const [open, setOpen] = useState<string | null>(null);
  if (open) return <ClientPanel id={open} onClose={() => setOpen(null)} />;
  const rows = (((q.data as any)?.rows ?? []) as any[]).filter((c) => c.bots.some((b: any) => b.kind === kind) || kind === "agent");
  return (
    <div className="space-y-3">
      {q.isLoading ? <Loader2 className="size-5 animate-spin" /> : null}
      {!q.isLoading && !rows.length ? <p className="nx-glass p-4 text-sm text-muted-foreground">Os clientes aparecem aqui quando você libera um agente testado para eles.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((c) => (
          <button key={c.id} onClick={() => setOpen(c.id)} className="nx-glass p-4 text-left hover:border-primary/40">
            <p className="font-semibold">{c.name}</p>
            <p className="text-xs text-muted-foreground">{c.bots.map((b: any) => `${b.name} (${b.status})`).join(", ")}</p>
            <p className="mt-1 text-xs">{c.contract ? (c.contract.status === "assinado" ? "✅ contrato assinado" : "✍️ aguardando assinatura") : "sem contrato"}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function ClientPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const get = useServerFn(clientGet);
  const pdf = useServerFn(botPackagePdf);
  const q = useQuery({ queryKey: ["client", id], queryFn: () => get({ data: { id } }) });
  const [bot, setBot] = useState<string | null>(null);
  const p = useMutation({ mutationFn: (d: { id: string; contractId?: string }) => pdf({ data: d }), onSuccess: (r) => download(r.base64, r.name), onError: err });
  const release = useServerFn(contractRelease);
  const rel = useMutation({ mutationFn: (contractId: string) => release({ data: { contractId } }), onSuccess: (r) => (copy(r.signUrl), toast.success("Contrato liberado. Link copiado."), q.refetch()), onError: err });
  if (bot) return <BotEditor id={bot} onClose={() => (setBot(null), q.refetch())} />;
  if (q.isLoading) return <Loader2 className="size-5 animate-spin" />;
  if (q.error) return <p className="text-sm text-red-300">{String((q.error as any).message)}</p>;
  const d: any = q.data;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button className={btnG} onClick={onClose}>← Clientes</button>
        <h2 className="font-display text-lg font-semibold">{d.client.name}</h2>
      </div>
      <section className={card}>
        <h3 className="font-semibold">Agentes e AI OS</h3>
        {d.bots.map((b: any) => {
          const lim = b.config?.monthlyReplies ?? 0;
          const used = d.usage[b.id] ?? 0;
          return (
            <div key={b.id} className="space-y-1 rounded-lg bg-white/5 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{b.name}</span>
                <StatusPill s={b.status} />
              </div>
              <p className="text-xs text-muted-foreground">Uso no mês: {used}{lim ? ` de ${lim} respostas` : " respostas (sem limite)"} · Segurança: {b.security?.status ?? "-"}</p>
              {lim ? <div className="h-1.5 rounded bg-white/10"><div className={`h-1.5 rounded ${used >= lim ? "bg-red-400" : used > lim * 0.8 ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${Math.min(100, (used / lim) * 100)}%` }} /></div> : null}
              <button className={btnG} onClick={() => setBot(b.id)}>Abrir (conversas, agenda, WhatsApp)</button>
            </div>
          );
        })}
      </section>
      <section className={card}>
        <h3 className="font-semibold">WhatsApp</h3>
        {!d.numbers.length ? <p className="text-xs text-muted-foreground">Nenhum número ligado.</p> : null}
        {d.numbers.map((n: any) => (
          <p key={n.id} className="text-sm">{n.provider === "cloud" ? "API oficial" : "WhatsApp Web"} · {n.phone ?? "—"} · <b className={n.status === "conectado" ? "text-emerald-300" : "text-amber-300"}>{n.status}</b>{n.last_error ? ` · ${n.last_error}` : ""}</p>
        ))}
      </section>
      <section className={card}>
        <h3 className="font-semibold">Contrato</h3>
        {d.contracts.map((c: any) => (
          <div key={c.id} className="space-y-2 rounded-lg bg-white/5 p-3 text-sm">
            <p>{c.status === "assinado" ? `✅ Assinado por ${c.signer_name} em ${new Date(c.signed_at).toLocaleString("pt-BR")}` : c.status === "enviado" ? "✍️ Aguardando assinatura" : c.status === "rascunho" ? "📝 Rascunho (aguardando aprovação do modelo)" : "Cancelado"}</p>
            <p className="text-xs text-muted-foreground">Implantação {c.terms?.setup || "-"} · Mensal {c.terms?.monthly || "-"} · {c.terms?.payment || ""}</p>
            <div className="flex flex-wrap gap-2">
              {c.signUrl ? <button className={btnG} onClick={() => copy(c.signUrl)}><ClipboardCopy className="size-4" /> Link de assinatura</button> : null}
              {c.status === "rascunho" ? <button className={btnP} disabled={rel.isPending} onClick={() => rel.mutate(c.id)}>Liberar contrato</button> : null}
              <button className={btnP} disabled={p.isPending} onClick={() => p.mutate({ id: c.bot_id, contractId: c.id })}><FileDown className="size-4" /> PDF completo</button>
            </div>
          </div>
        ))}
      </section>
      <section className={card}>
        <h3 className="font-semibold">Próximos agendamentos</h3>
        {!d.bookings.length ? <p className="text-xs text-muted-foreground">Nenhum.</p> : null}
        {d.bookings.map((b: any) => (
          <p key={b.id} className={`text-xs ${b.status === "cancelado" ? "line-through opacity-50" : ""}`}>{new Date(b.starts_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {b.customer_name} · {b.source}</p>
        ))}
      </section>
    </div>
  );
}

// =================================================================================================
// WHATSAPP (servidores)
// =================================================================================================
function ServersTab({ isAdmin }: { isAdmin: boolean }) {
  const list = useServerFn(waServers);
  const add = useServerFn(waServerAdd);
  const prov = useServerFn(waServerProvision);
  const del = useServerFn(waServerDelete);
  const q = useQuery({ queryKey: ["wa-servers"], queryFn: () => list(), refetchInterval: 60_000 });
  const [manual, setManual] = useState({ name: "", url: "", tier: "teste" as "teste" | "clientes" });
  const [env, setEnv] = useState<Record<string, string> | null>(null);
  const [ask, setAsk] = useState<null | "teste" | "clientes">(null);
  const addM = useMutation({ mutationFn: () => add({ data: manual }), onSuccess: (r) => (setEnv(r.env), q.refetch()), onError: err });
  const provM = useMutation({ mutationFn: (tier: "teste" | "clientes") => prov({ data: { tier, confirm: true } }), onSuccess: (r) => (setAsk(null), toast.success(`Criando ${r.name} no Render (${r.plan}). Leva uns 5 minutos.`), q.refetch()), onError: (e) => (setAsk(null), err(e)) });
  const delM = useMutation({ mutationFn: (id: string) => del({ data: { id } }), onSuccess: (r) => (toast.message(r.note), q.refetch()), onError: err });
  const d: any = q.data ?? {};
  return (
    <div className="space-y-4">
      <section className={card}>
        <h3 className="font-semibold">Servidores de WhatsApp</h3>
        <p className="text-xs text-muted-foreground">O servidor mantém o WhatsApp Web ligado. A conexão fica guardada cifrada na Nexus: dá para trocar de servidor sem ler o QR de novo. Se um servidor ficar 12 minutos sem dar sinal, aparece aqui como caído.</p>
        {(d.rows ?? []).map((s: any) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/5 p-3 text-sm">
            <span>{s.online ? "🟢" : "🔴"} {s.name} · {s.tier === "clientes" ? "clientes (24h)" : "teste (grátis, dorme)"} · {s.numbers} número(s)</span>
            <button className={btnG} onClick={() => confirm("Remover este servidor da Nexus?") && delM.mutate(s.id)} aria-label="Remover"><Trash2 className="size-4" /></button>
          </div>
        ))}
      </section>
      {isAdmin ? (
        <section className={card}>
          <h3 className="font-semibold">Criar no Render pela Nexus</h3>
          {!d.render ? <p className="text-sm text-amber-300">Falta a chave: no Render → Account Settings → API Keys, crie uma e cole nos segredos da Nexus (Lovable → Cloud → Secrets) com o nome RENDER_API_KEY.</p> : null}
          <div className="flex flex-wrap gap-2">
            <button className={btnG} disabled={!d.render} onClick={() => setAsk("teste")}>Servidor de teste (grátis, usa o serviço do OmniRoute)</button>
            <button className={btnP} disabled={!d.render} onClick={() => setAsk("clientes")}>Servidor de clientes (pago, 24h)</button>
          </div>
          {ask ? (
            <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="alertdialog">
              {ask === "clientes" ? (
                <p>Vai criar um serviço no plano <b>Starter</b> do Render, cobrado no cartão da sua conta Render (hoje cerca de US$ 7 por mês; confira em render.com/pricing). Ele não dorme e aguenta uns 15 números.</p>
              ) : (
                <p>Vai transformar o serviço do OmniRoute que já está no seu Render no servidor do WhatsApp (se não achar, cria um novo), no plano <b>gratuito</b>. Ele dorme depois de 15 minutos sem acesso e acorda devagar: bom para teste e demonstração, não para cliente. Para manter acordado, cadastre {"<endereço>"}/health no cron-job.org a cada 10 minutos.</p>
              )}
              <div className="flex gap-2">
                <button className={btnP} disabled={provM.isPending} onClick={() => provM.mutate(ask)}>{provM.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Confirmar e criar</button>
                <button className={btnG} onClick={() => setAsk(null)}>Cancelar</button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
      <section className={card}>
        <h3 className="font-semibold">Já tenho um servidor</h3>
        <p className="text-xs text-muted-foreground">Subiu a pasta tools/whatsapp-server em outro lugar? Cadastre o endereço e cole as variáveis que aparecerem lá.</p>
        <input className={inp} placeholder="Nome" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
        <input className={inp} placeholder="https://meu-servidor.onrender.com" value={manual.url} onChange={(e) => setManual({ ...manual, url: e.target.value.trim() })} />
        <select className={inp} value={manual.tier} onChange={(e) => setManual({ ...manual, tier: e.target.value as any })}><option value="teste">Teste</option><option value="clientes">Clientes</option></select>
        <button className={btnG} disabled={manual.name.trim().length < 2 || !/^https:\/\//.test(manual.url) || addM.isPending} onClick={() => addM.mutate()}>Cadastrar</button>
        {env ? (
          <div className="space-y-1 rounded-lg bg-emerald-500/10 p-3 text-xs">
            <p>Cole estas variáveis no servidor (o segredo só aparece agora):</p>
            {Object.entries(env).map(([k, v]) => (
              <p key={k} className="break-all"><b>{k}</b>={v} <button onClick={() => copy(v)} aria-label={`Copiar ${k}`}><ClipboardCopy className="inline size-3" /></button></p>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

// =================================================================================================
// EMPRESA
// =================================================================================================
function CompanyTab() {
  const get = useServerFn(companyGet);
  const set = useServerFn(companySet);
  const q = useQuery({ queryKey: ["company"], queryFn: () => get() });
  const [f, setF] = useState<any>(null);
  useEffect(() => {
    if (q.data && !f) setF(q.data.company ?? { name: "CODFAX AI COMPANY", doc: "", address: "", signer: "", signerRole: "Responsável", email: "", city: "São Paulo/SP" });
  }, [q.data, f]);
  const m = useMutation({ mutationFn: () => set({ data: f }), onSuccess: () => toast.success("Dados salvos"), onError: err });
  if (!f) return <Loader2 className="size-5 animate-spin" />;
  const k = (key: string, label: string, ph = "") => (
    <Field label={label}><input className={inp} placeholder={ph} value={f[key] ?? ""} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></Field>
  );
  return (
    <section className={card}>
      <h3 className="font-semibold">Dados da empresa (vão em todo contrato)</h3>
      {k("name", "Razão social")}
      {k("doc", "CNPJ (ou CPF)", "00.000.000/0001-00")}
      {k("address", "Endereço completo")}
      {k("signer", "Quem assina pela empresa")}
      {k("signerRole", "Cargo")}
      {k("email", "E-mail")}
      {k("city", "Foro (cidade/UF)")}
      <button className={btnP} disabled={m.isPending} onClick={() => m.mutate()}>Salvar</button>
    </section>
  );
}

function ContractModel() {
  const get = useServerFn(contractModelGet);
  const set = useServerFn(contractModelSet);
  const approve = useServerFn(contractModelApprove);
  const q = useQuery({ queryKey: ["contract-model"], queryFn: () => get() });
  const [clauses, setClauses] = useState<string | null>(null);
  const [lawyer, setLawyer] = useState({ name: "", oab: "" });
  const d: any = q.data;
  useEffect(() => {
    if (d && clauses === null) setClauses(d.clauses ?? "");
  }, [d, clauses]);
  const saveM = useMutation({ mutationFn: () => set({ data: { clauses: clauses ?? "" } }), onSuccess: () => (toast.success("Modelo salvo"), q.refetch()), onError: err });
  const apM = useMutation({ mutationFn: (revoke?: boolean) => approve({ data: { lawyer: lawyer.name || "—", oab: lawyer.oab, sha: d.sha, revoke } }), onSuccess: () => q.refetch(), onError: err });
  if (!d) return <Loader2 className="size-5 animate-spin" />;
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([d.template], { type: "text/plain;charset=utf-8" }));
    a.download = "modelo-de-contrato.txt";
    a.click();
  };
  return (
    <section className={card}>
      <h3 className="font-semibold">Modelo do contrato</h3>
      {d.approved ? (
        <p className="rounded-lg bg-emerald-500/15 p-2 text-sm text-emerald-300">✅ Aprovado por {d.approval.lawyer}{d.approval.oab ? ` (OAB ${d.approval.oab})` : ""} em {new Date(d.approval.at).toLocaleDateString("pt-BR")}. Os contratos novos já saem com link de assinatura.</p>
      ) : (
        <p className="rounded-lg bg-amber-500/15 p-2 text-sm text-amber-300">{d.stale ? "O modelo mudou depois da aprovação: precisa aprovar de novo." : "Ainda não aprovado. Enquanto isso, os contratos ficam em rascunho, sem link."} Mande o modelo para o advogado revisar.</p>
      )}
      <details className="rounded-lg bg-black/30 p-2">
        <summary className="cursor-pointer text-sm">Ver o modelo completo</summary>
        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap text-xs">{d.template}</pre>
      </details>
      <button className={btnG} onClick={download}><FileDown className="size-4" /> Baixar para o advogado</button>
      <Field label="Cláusulas adicionais (o que o advogado pedir para incluir)"><textarea className={inp} rows={5} value={clauses ?? ""} onChange={(e) => setClauses(e.target.value)} /></Field>
      <button className={btnG} disabled={saveM.isPending || clauses === d.clauses} onClick={() => saveM.mutate()}>Salvar cláusulas</button>
      {d.approved ? (
        <button className={btnG} onClick={() => confirm("Tirar a aprovação? Os contratos novos voltam a ficar em rascunho.") && apM.mutate(true)}>Tirar aprovação</button>
      ) : (
        <div className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
          <input className={inp} placeholder="Nome do advogado" value={lawyer.name} onChange={(e) => setLawyer({ ...lawyer, name: e.target.value })} />
          <input className={inp} placeholder="OAB (opcional)" value={lawyer.oab} onChange={(e) => setLawyer({ ...lawyer, oab: e.target.value })} />
          <button className={btnP} disabled={lawyer.name.trim().length < 3 || apM.isPending || clauses !== d.clauses} onClick={() => apM.mutate(false)}>Aprovado pelo advogado</button>
        </div>
      )}
    </section>
  );
}
