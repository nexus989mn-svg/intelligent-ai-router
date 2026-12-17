// Aba Agentes: a Nexus cria especialistas para qualquer nicho; aqui você cria, edita e conversa.
import { useState } from "react";
import { aiCatalog } from "@/lib/nexus/ai.functions";
import { isFreeModel } from "@/lib/nexus/ai/capabilities";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, Loader2, MessageSquare, Pencil, Sparkles, Trash2, X } from "lucide-react";
import { AgentDraftCard } from "@/components/nexus/AgentDraftCard";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import {
  agentsDelete,
  agentsDraft,
  agentsList,
  agentsToggle,
  agentsUpdate,
} from "@/lib/nexus/agents.functions";

const IDEAS = [
  "Atendente de barbearia que agenda horários e apresenta serviços",
  "Consultor de vendas para loja de roupas femininas no Instagram",
  "Assistente de imobiliária que qualifica interessados em aluguel",
  "Personal trainer que monta treinos iniciais e tira dúvidas",
];

export function AgentsPanel() {
  const list = useServerFn(agentsList);
  const draftFn = useServerFn(agentsDraft);
  const toggle = useServerFn(agentsToggle);
  const remove = useServerFn(agentsDelete);
  const q = useQuery({ queryKey: ["nexus-agents"], queryFn: () => list() });
  const [request, setRequest] = useState("");
  const [research, setResearch] = useState(true);
  const [editing, setEditing] = useState<any | null>(null);

  const draft = useMutation({
    mutationFn: () => draftFn({ data: { request, research } }),
    onError: (e: any) => toast.error(e?.message ?? "Falha ao criar"),
  });
  const toggleM = useMutation({
    mutationFn: (a: any) => toggle({ data: { id: a.id, enabled: !a.enabled } }),
    onSuccess: () => q.refetch(),
  });
  const delM = useMutation({
    mutationFn: (a: any) => remove({ data: { id: a.id } }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e.message),
  });

  const rows = ((q.data as any)?.rows ?? []) as any[];

  return (
    <div className="space-y-4">
      <div className="nx-glass p-4">
        <div className="flex items-start gap-3">
          <NexoMascot size={48} state={draft.isPending ? "working" : "idle"} />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold">Criar um agente</h2>
            <p className="text-sm text-muted-foreground">
              Descreva o nicho e a função. A Nexus pesquisa o nicho na internet, monta o agente,
              escolhe ou cria as skills que faltam e testa com conversas simuladas antes de te
              mostrar.
            </p>
          </div>
        </div>
        <label htmlFor="agent-request" className="sr-only">
          Descrição do agente
        </label>
        <textarea
          id="agent-request"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          rows={3}
          placeholder="Ex.: agente de atendimento para pizzaria que tira pedidos e sugere combos"
          className="mt-3 w-full resize-none rounded-md bg-input/60 px-3 py-2 text-sm outline-none focus:bg-input"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {IDEAS.map((i) => (
            <button
              key={i}
              onClick={() => setRequest(i)}
              className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {i}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={research}
              onChange={(e) => setResearch(e.target.checked)}
            />{" "}
            Pesquisar o nicho na internet
          </label>
          <button
            disabled={request.trim().length < 4 || draft.isPending}
            onClick={() => draft.mutate()}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {draft.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            {draft.isPending ? "Montando e testando (1–2 min)…" : "Criar com a Nexus"}
          </button>
        </div>
        {draft.data ? (
          <AgentDraftCard
            draft={draft.data}
            onTalk={(slug) => {
              window.location.href = `/nexus?agent=${encodeURIComponent(slug)}`;
            }}
          />
        ) : null}
      </div>

      {(q.data as any)?.error ? (
        <p className="text-sm text-destructive">
          {(q.data as any).error} — a migração desta versão já foi aplicada?
        </p>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((a) => (
          <article
            key={a.id}
            className={`nx-glass flex flex-col p-4 ${a.enabled ? "" : "opacity-60"}`}
          >
            <div className="flex items-start gap-3">
              <div
                className="grid size-10 shrink-0 place-items-center rounded-lg"
                style={{ background: `${a.spec?.color ?? "#FFD23F"}22` }}
              >
                <Bot className="size-5" style={{ color: a.spec?.color ?? "#FFD23F" }} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-semibold">{a.name}</h3>
                <p className="truncate text-xs text-muted-foreground">
                  {a.niche} · {a.uses ?? 0} mensagens
                </p>
              </div>
              <button
                role="switch"
                aria-checked={a.enabled}
                aria-label={a.enabled ? `Desativar ${a.name}` : `Ativar ${a.name}`}
                onClick={() => toggleM.mutate(a)}
                className={`relative h-5 w-9 shrink-0 rounded-full transition ${a.enabled ? "bg-primary" : "bg-border"}`}
              >
                <span
                  className={`absolute top-0.5 size-4 rounded-full bg-background transition ${a.enabled ? "left-[18px]" : "left-0.5"}`}
                />
              </button>
            </div>
            <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">{a.spec?.description}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {(a.spec?.skills ?? []).map((s: string) => (
                <span
                  key={s}
                  className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                >
                  {s}
                </span>
              ))}
            </div>
            <div className="mt-auto flex items-center justify-end gap-1 pt-3">
              <a
                href={`/nexus?agent=${encodeURIComponent(a.slug)}`}
                className="mr-auto inline-flex items-center gap-1.5 rounded-md border border-primary/40 px-2.5 py-1.5 text-xs text-primary hover:bg-primary/10"
              >
                <MessageSquare className="size-3.5" /> Conversar
              </a>
              <button
                onClick={() => setEditing(a)}
                aria-label={`Editar ${a.name}`}
                className="grid size-8 place-items-center rounded-md hover:bg-accent/10"
              >
                <Pencil className="size-3.5" />
              </button>
              <button
                onClick={() => window.confirm(`Apagar o agente ${a.name}?`) && delM.mutate(a)}
                aria-label={`Apagar ${a.name}`}
                className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </article>
        ))}
        {!rows.length && !q.isLoading ? (
          <p className="text-sm text-muted-foreground">Nenhum agente criado ainda.</p>
        ) : null}
      </div>

      {editing ? (
        <AgentEditor
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            q.refetch();
          }}
        />
      ) : null}
    </div>
  );
}

function lines(v: string) {
  return v
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function AgentEditor({
  row,
  onClose,
  onSaved,
}: {
  row: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const update = useServerFn(agentsUpdate);
  const [a, setA] = useState<any>(row.spec);
  const [goals, setGoals] = useState((row.spec.goals ?? []).join("\n"));
  const [rules, setRules] = useState((row.spec.rules ?? []).join("\n"));
  const [knowledge, setKnowledge] = useState((row.spec.knowledge ?? []).join("\n"));
  const [skills, setSkills] = useState((row.spec.skills ?? []).join(", "));
  const [saving, setSaving] = useState(false);
  // Modelo fixo do agente: só modelos gratuitos de conversa do catálogo (IA → Modelos).
  const catalogFn = useServerFn(aiCatalog);
  const catalog = useQuery({ queryKey: ["ai-catalog"], queryFn: () => catalogFn({ data: {} }) });
  const modelOptions = ((catalog.data?.rows ?? []) as any[])
    .filter((m) => m.caps?.chat && isFreeModel(m.provider_slug, m.model_id, m.free))
    .sort(
      (x, y) =>
        x.provider_slug.localeCompare(y.provider_slug) || x.model_id.localeCompare(y.model_id),
    );
  const modelValue = a.model ? `${a.model.provider_slug}|${a.model.model_id}` : "";
  const toolsAll = [
    ["web", "Navegar na web"],
    ["image", "Criar imagens"],
    ["voice", "Voz"],
    ["video", "Vídeo"],
  ] as const;

  const save = async () => {
    setSaving(true);
    try {
      await update({
        data: {
          id: row.id,
          agent: {
            ...a,
            goals: lines(goals),
            rules: lines(rules),
            knowledge: lines(knowledge),
            skills: skills
              .split(",")
              .map((s: string) => s.trim())
              .filter(Boolean),
          },
        },
      });
      toast.success("Agente atualizado");
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao salvar");
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, key: string, multiline = false) => (
    <label className="block">
      <span className="text-xs text-muted-foreground">{label}</span>
      {multiline ? (
        <textarea
          value={a[key] ?? ""}
          onChange={(e) => setA({ ...a, [key]: e.target.value })}
          rows={2}
          className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
        />
      ) : (
        <input
          value={a[key] ?? ""}
          onChange={(e) => setA({ ...a, [key]: e.target.value })}
          className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
        />
      )}
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3"
      role="dialog"
      aria-label="Editar agente"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-display font-semibold">Editar {row.name}</h2>
          <button onClick={onClose} aria-label="Fechar">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            {field("Nome", "name")}
            {field("Nicho", "niche")}
          </div>
          {field("Função", "role")}
          {field("Descrição", "description", true)}
          {field("Personalidade / tom", "personality", true)}
          {field("Primeira mensagem", "greeting", true)}
          <label className="block">
            <span className="text-xs text-muted-foreground">Objetivos (um por linha)</span>
            <textarea
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              rows={4}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">Regras (uma por linha)</span>
            <textarea
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              rows={6}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">
              Conhecimento do nicho (um por linha)
            </span>
            <textarea
              value={knowledge}
              onChange={(e) => setKnowledge(e.target.value)}
              rows={4}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-sm outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">
              Skills (identificadores separados por vírgula)
            </span>
            <input
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 font-mono text-xs outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">Modelo deste agente</span>
            <select
              value={modelValue}
              onChange={(e) => {
                const v = e.target.value;
                const i = v.indexOf("|");
                setA({
                  ...a,
                  model: v ? { provider_slug: v.slice(0, i), model_id: v.slice(i + 1) } : null,
                });
              }}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 text-xs outline-none"
            >
              <option value="">Automático (especialidades e fila normal)</option>
              {modelOptions.map((m) => (
                <option
                  key={`${m.provider_slug}|${m.model_id}`}
                  value={`${m.provider_slug}|${m.model_id}`}
                >
                  {m.provider_slug} · {m.model_id}
                  {m.caps?.chat === "teste" ? " ✓" : ""}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[10.5px] text-muted-foreground">
              Se o modelo escolhido falhar, a Nexus usa a fila normal. Lista vem de Funções →
              Modelos e especialidades.
            </span>
          </label>
          <fieldset>
            <legend className="text-xs text-muted-foreground">Ferramentas</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {toolsAll.map(([id, label]) => (
                <label key={id} className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={(a.tools ?? []).includes(id)}
                    onChange={(e) =>
                      setA({
                        ...a,
                        tools: e.target.checked
                          ? [...(a.tools ?? []), id]
                          : (a.tools ?? []).filter((t: string) => t !== id),
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <button onClick={onClose} className="rounded-md border border-border px-4 py-2 text-sm">
            Cancelar
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
