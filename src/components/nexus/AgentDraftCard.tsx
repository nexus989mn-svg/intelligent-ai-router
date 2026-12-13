// Cartão de um agente montado pela Nexus: revisar, aprovar skills novas e salvar.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { agentsCreate } from "@/lib/nexus/agents.functions";

export function AgentDraftCard({ draft, onTalk }: { draft: any; onTalk?: (slug: string) => void }) {
  const create = useServerFn(agentsCreate);
  const qc = useQueryClient();
  const a = draft.agent;
  const proposals: any[] = draft.proposals ?? [];
  const [approved, setApproved] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedSlug, setSavedSlug] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    try {
      const r: any = await create({ data: { agent: a, proposals, approvedSkills: approved } });
      setSavedSlug(r.slug);
      qc.invalidateQueries({ queryKey: ["nexus-agents"] });
      qc.invalidateQueries({ queryKey: ["nexus-skills"] });
      toast.success(`Agente ${a.name} salvo`);
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao salvar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-border bg-background/40">
      <div
        className="flex items-start gap-3 p-3"
        style={{ borderLeft: `3px solid ${a.color ?? "#FFD23F"}` }}
      >
        <div
          className="grid size-10 shrink-0 place-items-center rounded-lg"
          style={{ background: `${a.color ?? "#FFD23F"}22` }}
        >
          <Bot className="size-5" style={{ color: a.color ?? "#FFD23F" }} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{a.name}</p>
          <p className="text-xs text-muted-foreground">
            {a.role} · nicho: {a.niche}
          </p>
          <p className="mt-1 text-sm">{a.description}</p>
          <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
            {(a.tools ?? []).map((t: string) => (
              <span key={t} className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">
                {t === "web"
                  ? "navega na web"
                  : t === "image"
                    ? "cria imagens"
                    : t === "voice"
                      ? "voz"
                      : "vídeo"}
              </span>
            ))}
            {draft.review?.score ? (
              <span className="rounded border border-border px-1.5 py-0.5 text-muted-foreground">
                autoteste {draft.review.score}/10
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between border-t border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
      >
        Ver detalhes, regras e testes{" "}
        {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
      </button>
      {open ? (
        <div className="space-y-3 border-t border-border p-3 text-xs">
          <Section title="Objetivos" items={a.goals} />
          <Section title="Regras" items={a.rules} />
          {a.workflow?.length ? (
            <Section title="Como conduz a conversa" items={a.workflow} numbered />
          ) : null}
          {a.knowledge?.length ? (
            <Section title="Conhecimento do nicho" items={a.knowledge} />
          ) : null}
          <div>
            <p className="nx-eyebrow">Primeira mensagem</p>
            <p className="mt-1 italic">“{a.greeting}”</p>
          </div>
          {draft.tests?.length ? (
            <div>
              <p className="nx-eyebrow">Autoteste</p>
              {draft.tests.map((t: any, i: number) => (
                <div key={i} className="mt-2 rounded-md border border-border p-2">
                  <p className="font-medium">Cliente: {t.question}</p>
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                    {t.answer.slice(0, 600)}
                  </p>
                </div>
              ))}
              {draft.review?.issues?.length ? (
                <p className="mt-2 text-[var(--color-warning)]">
                  Ajustado após o teste: {draft.review.issues.join(" · ")}
                </p>
              ) : null}
            </div>
          ) : null}
          {draft.sources?.length ? (
            <div>
              <p className="nx-eyebrow">Pesquisa usada</p>
              <ul className="mt-1 space-y-0.5">
                {draft.sources.map((s: any) => (
                  <li key={s.url}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <ExternalLink className="size-3" /> {s.title.slice(0, 80)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {proposals.length ? (
        <div className="border-t border-border p-3 text-xs">
          <p className="nx-eyebrow">Skills novas para este agente</p>
          <p className="mt-1 text-muted-foreground">
            Marque as que aprova. As não marcadas ficam salvas, porém desligadas, na aba Skills.
          </p>
          {proposals.map((p) => {
            const on = approved.includes(p.slug);
            return (
              <label
                key={p.slug}
                className="mt-2 flex cursor-pointer items-start gap-2 rounded-md border border-border p-2"
              >
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={on}
                  disabled={!!savedSlug}
                  onChange={(e) =>
                    setApproved((x) =>
                      e.target.checked ? [...x, p.slug] : x.filter((s) => s !== p.slug),
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="font-medium">{p.name}</span>{" "}
                  <span className="text-muted-foreground">
                    · {p.origin === "web" ? "encontrada na internet" : "escrita pela Nexus"}
                  </span>
                  <span className="mt-0.5 block text-muted-foreground">
                    {p.description || p.instructions.slice(0, 140)}
                  </span>
                  {p.source ? (
                    <a
                      href={p.source}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary hover:underline"
                    >
                      fonte
                    </a>
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border p-3">
        {savedSlug ? (
          <>
            <span className="mr-auto inline-flex items-center gap-1 text-xs text-[oklch(0.8_0.15_145)]">
              <Check className="size-3.5" /> Salvo
            </span>
            {onTalk ? (
              <button
                onClick={() => onTalk(savedSlug)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                <MessageSquare className="size-3.5" /> Conversar com {a.name}
              </button>
            ) : null}
          </>
        ) : (
          <button
            disabled={saving}
            onClick={save}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Check className="size-3.5" />
            )}{" "}
            Salvar agente
          </button>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  items,
  numbered = false,
}: {
  title: string;
  items: string[];
  numbered?: boolean;
}) {
  const List = numbered ? "ol" : "ul";
  return (
    <div>
      <p className="nx-eyebrow">{title}</p>
      <List className={`mt-1 space-y-0.5 pl-4 ${numbered ? "list-decimal" : "list-disc"}`}>
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </List>
    </div>
  );
}
