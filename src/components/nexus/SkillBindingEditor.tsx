// Liga uma skill a especialidade, modelo GRATUITO e ferramentas (Funções → Skills).
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, CircleDashed, Loader2, X } from "lucide-react";
import { aiCatalog, skillBindingSave, skillBindingsList } from "@/lib/nexus/ai.functions";
import { isFreeModel } from "@/lib/nexus/ai/capabilities";
import { SPECIALTIES } from "@/lib/nexus/ai/specialties";

export function useSkillBindings() {
  const fn = useServerFn(skillBindingsList);
  const q = useQuery({ queryKey: ["skill-bindings"], queryFn: () => fn() });
  const map = useMemo(
    () => new Map(((q.data?.rows ?? []) as any[]).map((b) => [b.skill_slug, b])),
    [q.data],
  );
  return { map, error: q.data?.error ?? null };
}

const TOOLS = [
  ["web", "Pesquisar na web (liga sozinho quando a skill entra)"],
  ["image", "Criar imagem"],
  ["voice", "Narrar em voz"],
  ["video", "Criar vídeo"],
  ["agent", "Criar agente"],
] as const;

export function SkillBindingEditor({
  skill,
  current,
  onClose,
}: {
  skill: { slug: string; name: string };
  current: any | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const save = useServerFn(skillBindingSave);
  const catalogFn = useServerFn(aiCatalog);
  const catalog = useQuery({ queryKey: ["ai-catalog"], queryFn: () => catalogFn({ data: {} }) });
  const [specialty, setSpecialty] = useState<string>(current?.specialty ?? "");
  const [model, setModel] = useState<string>(
    current?.model_id ? `${current.provider_slug}|${current.model_id}` : "",
  );
  const [tools, setTools] = useState<string[]>(current?.tools ?? []);
  const [requirements, setRequirements] = useState<string>(current?.requirements ?? "");
  const [limitations, setLimitations] = useState<string>(current?.limitations ?? "");
  const textSpecs = SPECIALTIES.filter((s) => s.source === "texto" && s.id !== "stt");
  const rows = (catalog.data?.rows ?? []) as any[];
  const options = rows
    .filter((m) => m.caps?.chat && isFreeModel(m.provider_slug, m.model_id, m.free))
    .sort(
      (a, b) =>
        a.provider_slug.localeCompare(b.provider_slug) || a.model_id.localeCompare(b.model_id),
    );
  const chosen = rows.find((m) => `${m.provider_slug}|${m.model_id}` === model);
  const status = model
    ? chosen
      ? chosen.caps?.chat === "teste"
        ? { ok: true, text: "Pronta: modelo testado" }
        : { ok: true, text: "Pronta: modelo ainda sem teste" }
      : { ok: false, text: "Modelo não está mais no catálogo" }
    : specialty
      ? { ok: true, text: "Pronta: usa o modelo da especialidade" }
      : { ok: true, text: "Pronta: usa a fila normal" };

  const m = useMutation({
    mutationFn: () => {
      const i = model.indexOf("|");
      return save({
        data: {
          skill_slug: skill.slug,
          specialty: (specialty || null) as any,
          provider_slug: model ? model.slice(0, i) : null,
          model_id: model ? model.slice(i + 1) : null,
          tools: tools as any,
          requirements: requirements.trim() || null,
          limitations: limitations.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Skill ligada");
      qc.invalidateQueries({ queryKey: ["skill-bindings"] });
      onClose();
    },
    onError: (e: any) => toast.error(e?.message ?? "Não deu para salvar"),
  });

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-0 sm:place-items-center sm:p-4">
      <div className="nx-card max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-4 sm:rounded-b-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="nx-eyebrow">Modelo e ferramentas</p>
            <h3 className="font-semibold">{skill.name}</h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="grid size-8 place-items-center rounded-lg hover:bg-white/5"
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px]">
          {status.ok ? (
            <CheckCircle2 className="size-3.5 text-[oklch(0.8_0.16_150)]" />
          ) : (
            <CircleDashed className="size-3.5 text-[var(--color-warning)]" />
          )}
          {status.text}
        </p>
        <div className="mt-3 grid gap-3 text-xs">
          <label className="grid gap-1">
            <span className="text-muted-foreground">Especialidade (quando a skill entrar)</span>
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="rounded-lg border border-white/10 bg-black/30 px-2 py-2"
            >
              <option value="">— a do pedido —</option>
              {textSpecs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Modelo preferido</span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="rounded-lg border border-white/10 bg-black/30 px-2 py-2"
            >
              <option value="">— nenhum (usa a especialidade) —</option>
              {options.map((o) => (
                <option
                  key={`${o.provider_slug}|${o.model_id}`}
                  value={`${o.provider_slug}|${o.model_id}`}
                >
                  {o.provider_slug} · {o.model_id}
                  {o.caps?.chat === "teste" ? " ✓" : ""}
                </option>
              ))}
            </select>
            {!options.length && (
              <span className="text-[10.5px] text-muted-foreground">
                Catálogo vazio: atualize em Funções → Modelos e especialidades → Modelos.
              </span>
            )}
          </label>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-muted-foreground">Ferramentas associadas</legend>
            {TOOLS.map(([id, label]) => (
              <label key={id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={tools.includes(id)}
                  onChange={(e) =>
                    setTools((t) => (e.target.checked ? [...t, id] : t.filter((x) => x !== id)))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Requisitos</span>
            <input
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="Ex.: precisa do WhatsApp configurado"
              className="rounded-lg border border-white/10 bg-black/30 px-3 py-2"
            />
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Limitações</span>
            <input
              value={limitations}
              onChange={(e) => setLimitations(e.target.value)}
              placeholder="Ex.: não gera imagens com texto"
              className="rounded-lg border border-white/10 bg-black/30 px-3 py-2"
            />
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-white/10 px-3 py-2 text-xs">
            Cancelar
          </button>
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {m.isPending && <Loader2 className="size-3 animate-spin" />}
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
