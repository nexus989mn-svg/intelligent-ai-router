// Aba Skills: pacotes de instruções que a Nexus ativa sozinha quando o pedido combina.
import { useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BookOpenCheck, Download, FileUp, FlaskConical, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { SEED_SKILL_SLUGS } from "@/lib/nexus/skills-seed-slugs";
import { scanSkill } from "@/lib/nexus/skill-scan";
import {
  skillsDelete,
  skillsInstallDefaults,
  skillsList,
  skillsPreview,
  skillsSave,
  skillsToggle,
} from "@/lib/nexus/chat.functions";
import { skillsImportUrl, skillsWebSearch, skillsWriteAI } from "@/lib/nexus/agents.functions";
import { SkillBindingEditor, useSkillBindings } from "./SkillBindingEditor";
import { Globe, Link2, Loader2, Sparkles } from "lucide-react";
import { CODFAX_AGENTS, CODFAX_ALL, codfaxScope } from "@/lib/nexus/codfax-agents";

type Skill = {
  id?: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  triggers: string[];
  instructions: string;
  applies_to: string[];
  enabled: boolean;
  origin?: string;
  uses?: number;
};

const EMPTY: Skill = {
  slug: "",
  name: "",
  description: "",
  category: "geral",
  triggers: [],
  instructions: "",
  applies_to: ["chat"],
  enabled: true,
};

/** Nome legível de um escopo ("codfax:sdr" vira "Rafael"). */
function scopeLabel(a: string) {
  if (a === CODFAX_ALL) return "Todos os agentes CODFAX";
  if (a.startsWith("codfax:")) return CODFAX_AGENTS.find((g) => codfaxScope(g.slug) === a)?.name ?? a;
  return a;
}

const SCOPES: { id: string; label: string; hint: string }[] = [
  { id: "chat", label: "Chat da Nexus", hint: "ativa no chat do painel" },
  { id: "api", label: "API (opcional)", hint: 'só quando o app envia nexus_skills: "auto"' },
  { id: "designer", label: "Designer", hint: "orienta o Design Studio" },
];

function slugify(v: string) {
  return v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Lê um SKILL.md (frontmatter name/description + corpo). */
function parseSkillMd(text: string): Partial<Skill> {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  const fm = m?.[1] ?? "";
  const body = (m?.[2] ?? text).trim();
  const get = (k: string) =>
    new RegExp(`^${k}:\\s*(.*)$`, "m")
      .exec(fm)?.[1]
      ?.trim()
      .replace(/^["']|["']$/g, "") ?? "";
  const name = get("name");
  return {
    name: name || "Skill importada",
    slug: slugify(name || "skill-importada"),
    description: get("description").slice(0, 400),
    instructions: body,
  };
}

export function SkillsPanel() {
  const list = useServerFn(skillsList);
  const save = useServerFn(skillsSave);
  const toggle = useServerFn(skillsToggle);
  const remove = useServerFn(skillsDelete);
  const preview = useServerFn(skillsPreview);
  const installDefaults = useServerFn(skillsInstallDefaults);
  const q = useQuery({ queryKey: ["nexus-skills"], queryFn: () => list() });
  const [editing, setEditing] = useState<Skill | null>(null);
  const [binding, setBinding] = useState<Skill | null>(null);
  const bindings = useSkillBindings();
  const [filter, setFilter] = useState("");
  const [probe, setProbe] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = (q.data?.rows ?? []) as Skill[];
  const groups = useMemo(() => {
    const f = filter.toLowerCase();
    const filtered = rows.filter(
      (s) => !f || `${s.name} ${s.description} ${s.triggers.join(" ")}`.toLowerCase().includes(f),
    );
    const map = new Map<string, Skill[]>();
    for (const s of filtered) map.set(s.category, [...(map.get(s.category) ?? []), s]);
    return [...map.entries()];
  }, [rows, filter]);

  const toggleM = useMutation({
    mutationFn: (s: Skill) => toggle({ data: { id: s.id!, enabled: !s.enabled } }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e.message),
  });
  const delM = useMutation({
    mutationFn: (s: Skill) => remove({ data: { id: s.id! } }),
    onSuccess: () => {
      toast.success("Skill removida");
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const probeM = useMutation({ mutationFn: (text: string) => preview({ data: { text } }) });
  const missing = q.isSuccess
    ? SEED_SKILL_SLUGS.filter((slug) => !rows.some((r) => r.slug === slug)).length
    : 0;
  const installM = useMutation({
    mutationFn: () => installDefaults(),
    onSuccess: (r: any) => {
      toast.success(`${r.installed} skill(s) instalada(s)`);
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const downloadSkillsZip = async () => {
    if (!rows.length) {
      toast.message("Não há skills salvas para baixar");
      return;
    }
    try {
      const zip = new JSZip();
      for (const skill of rows) {
        const yaml = (value: string) => JSON.stringify(value ?? "");
        const frontmatter = [
          "---",
          `name: ${yaml(skill.name)}`,
          `description: ${yaml(skill.description)}`,
          `slug: ${yaml(skill.slug)}`,
          `category: ${yaml(skill.category)}`,
          `triggers: [${(skill.triggers ?? []).map(yaml).join(", ")}]`,
          `applies_to: [${(skill.applies_to ?? []).map(yaml).join(", ")}]`,
          `enabled: ${skill.enabled ? "true" : "false"}`,
          "---",
          "",
          skill.instructions ?? "",
          "",
        ].join("\n");
        zip.folder(skill.slug || "skill-sem-nome")?.file("SKILL.md", frontmatter);
      }
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `nexus-skills-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(`${rows.length} skill(s) exportada(s) em ZIP`);
    } catch (e: any) {
      toast.error(e?.message ?? "Não foi possível gerar o ZIP");
    }
  };

  return (
    <div className="space-y-4">
      <div className="nx-glass p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <BookOpenCheck className="size-5 text-primary" /> Superpoderes da Nexus
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Cada skill é um pacote de instruções. A Nexus escolhe até 2 por pedido, pelos
              gatilhos. Skills só acrescentam conhecimento — nada do que ela já faz é removido.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".md,.txt"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const parsed = parseSkillMd(await f.text());
                setEditing({ ...EMPTY, ...parsed, triggers: [] } as Skill);
                if (fileRef.current) fileRef.current.value = "";
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs hover:bg-accent/10"
            >
              <FileUp className="size-3.5" /> Importar SKILL.md
            </button>
            <button
              onClick={downloadSkillsZip}
              disabled={q.isLoading || rows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs hover:bg-accent/10 disabled:opacity-50"
              title="Baixar todas as skills salvas em arquivos SKILL.md dentro de um ZIP"
            >
              <Download className="size-3.5" /> Baixar skills ZIP
            </button>
            <button
              onClick={() => setEditing({ ...EMPTY })}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"
            >
              <Plus className="size-3.5" /> Nova skill
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
          <label className="flex items-center gap-2 rounded-md bg-input/60 px-3">
            <FlaskConical className="size-4 text-primary" />
            <span className="sr-only">Testar pedido</span>
            <input
              value={probe}
              onChange={(e) => setProbe(e.target.value)}
              placeholder="Teste: digite um pedido e veja quais skills ativam"
              className="h-10 flex-1 bg-transparent text-sm outline-none"
              onKeyDown={(e) => e.key === "Enter" && probe.trim() && probeM.mutate(probe)}
            />
          </label>
          <button
            disabled={!probe.trim()}
            onClick={() => probeM.mutate(probe)}
            className="rounded-md border border-border px-4 text-sm disabled:opacity-50"
          >
            Testar
          </button>
        </div>
        {probeM.data ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Ativaria:{" "}
            {(probeM.data as any).picked.length ? (
              <span className="text-[var(--color-cyan)]">
                {(probeM.data as any).picked.join(", ")}
              </span>
            ) : (
              "nenhuma (resposta geral da Nexus)"
            )}
          </p>
        ) : null}
      </div>

      <SkillFinder onOpen={(p) => setEditing({ ...EMPTY, ...p, enabled: false } as Skill)} />

      <label className="flex items-center gap-2 rounded-md border border-border px-3">
        <Search className="size-4 text-muted-foreground" />
        <span className="sr-only">Filtrar skills</span>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrar skills"
          className="h-9 flex-1 bg-transparent text-sm outline-none"
        />
      </label>

      {missing > 0 ? (
        <div className="nx-glass flex flex-wrap items-center justify-between gap-3 border border-primary/30 p-4">
          <p className="text-sm">
            Faltam <b>{missing}</b> skill(s) que vêm com a Nexus (sites, ERP, copy, n8n, designer…).
            As que você já tem não mudam.
          </p>
          <button
            onClick={() => installM.mutate()}
            disabled={installM.isPending}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {installM.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            Instalar skills
          </button>
        </div>
      ) : null}

      {q.data?.error ? (
        <p className="text-sm text-destructive">
          {q.data.error} — a migração do banco desta versão já foi aplicada no Lovable?
        </p>
      ) : null}

      {groups.map(([cat, items]) => (
        <section key={cat}>
          <p className="nx-eyebrow mb-2">{cat}</p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((s) => (
              <article
                key={s.slug}
                className={`nx-glass flex flex-col p-4 ${s.enabled ? "" : "opacity-60"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">{s.name}</h3>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {s.slug} · {s.origin === "usuario" ? "sua" : "Nexus"} · {s.uses ?? 0} usos
                    </p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={s.enabled}
                    aria-label={s.enabled ? `Desativar ${s.name}` : `Ativar ${s.name}`}
                    onClick={() => toggleM.mutate(s)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition ${s.enabled ? "bg-primary" : "bg-border"}`}
                  >
                    <span
                      className={`absolute top-0.5 size-4 rounded-full bg-background transition ${s.enabled ? "left-[18px]" : "left-0.5"}`}
                    />
                  </button>
                </div>
                <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">
                  {s.description || s.instructions.slice(0, 160)}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {s.applies_to.map((a) => (
                    <span
                      key={a}
                      className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary"
                    >
                      {scopeLabel(a)}
                    </span>
                  ))}
                  {s.triggers.slice(0, 4).map((t) => (
                    <span
                      key={t}
                      className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {t}
                    </span>
                  ))}
                </div>
                {(() => {
                  const b = bindings.map.get(s.slug);
                  if (!b) return null;
                  return (
                    <p className="mt-2 text-[10.5px] text-muted-foreground">
                      {b.model_id ? (
                        <>
                          Modelo:{" "}
                          <span className="text-primary">
                            {b.provider_slug} · {b.model_id}
                          </span>
                        </>
                      ) : b.specialty ? (
                        <>Especialidade: {b.specialty}</>
                      ) : null}
                      {b.tools?.length ? ` · ferramentas: ${b.tools.join(", ")}` : ""}
                    </p>
                  );
                })()}
                <div className="mt-auto flex justify-end gap-1 pt-3">
                  <button
                    onClick={() => setBinding(s)}
                    className="mr-auto rounded-md border border-white/10 px-2 py-1 text-[11px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
                  >
                    Modelo e ferramentas
                  </button>
                  <button
                    onClick={() => setEditing(s)}
                    aria-label={`Editar ${s.name}`}
                    className="grid size-8 place-items-center rounded-md hover:bg-accent/10"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    onClick={() => window.confirm(`Apagar a skill "${s.name}"?`) && delM.mutate(s)}
                    aria-label={`Apagar ${s.name}`}
                    className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      <div className="nx-glass p-4 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">Usar skills pela API (opcional)</p>
        <p className="mt-1">
          Os apps que já usam a Nexus continuam exatamente iguais. Para um app usar skills, envie{" "}
          <code className="text-primary">"nexus_skills": "auto"</code> no corpo do{" "}
          <code>/v1/chat/completions</code> ou <code>/v1/messages</code> (ou o cabeçalho{" "}
          <code>x-nexus-skills: auto</code>). Só skills marcadas com "API" entram.
        </p>
      </div>

      {binding ? (
        <SkillBindingEditor
          skill={binding}
          current={bindings.map.get(binding.slug) ?? null}
          onClose={() => setBinding(null)}
        />
      ) : null}

      {editing ? (
        <SkillEditor
          skill={editing}
          onClose={() => setEditing(null)}
          onSave={async (s) => {
            try {
              await save({ data: s as any });
              toast.success("Skill salva");
              setEditing(null);
              q.refetch();
            } catch (e: any) {
              toast.error(e?.message ?? "Falha ao salvar");
            }
          }}
        />
      ) : null}
    </div>
  );
}

function SkillEditor({
  skill,
  onClose,
  onSave,
}: {
  skill: Skill;
  onClose: () => void;
  onSave: (s: Skill) => void;
}) {
  const [s, setS] = useState<Skill>(skill);
  const [triggers, setTriggers] = useState(skill.triggers.join(", "));
  // checagem de segurança local (regras no estilo do SkillSpector), refeita a cada edição
  const scan = useMemo(() => scanSkill(`${s.description}\n${s.instructions}`), [s.description, s.instructions]);
  const [aceito, setAceito] = useState(false);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3"
      role="dialog"
      aria-label="Editar skill"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-display font-semibold">{skill.id ? "Editar skill" : "Nova skill"}</h2>
          <button onClick={onClose} aria-label="Fechar">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-muted-foreground">Nome</span>
              <input
                value={s.name}
                onChange={(e) =>
                  setS({
                    ...s,
                    name: e.target.value,
                    slug: s.id ? s.slug : slugify(e.target.value),
                  })
                }
                className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">Identificador</span>
              <input
                value={s.slug}
                onChange={(e) => setS({ ...s, slug: slugify(e.target.value) })}
                className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">Categoria</span>
              <input
                value={s.category}
                onChange={(e) => setS({ ...s, category: e.target.value })}
                className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted-foreground">
                Gatilhos (separados por vírgula)
              </span>
              <input
                value={triggers}
                onChange={(e) => setTriggers(e.target.value)}
                placeholder="site, landing page, whatsapp"
                className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 outline-none"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs text-muted-foreground">Descrição curta</span>
            <input
              value={s.description}
              onChange={(e) => setS({ ...s, description: e.target.value })}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 outline-none"
            />
          </label>
          <fieldset>
            <legend className="text-xs text-muted-foreground">Onde ela atua</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {SCOPES.map((sc) => (
                <label key={sc.id} className="flex items-center gap-1.5 text-xs" title={sc.hint}>
                  <input
                    type="checkbox"
                    checked={s.applies_to.includes(sc.id)}
                    onChange={(e) =>
                      setS({
                        ...s,
                        applies_to: e.target.checked
                          ? [...s.applies_to, sc.id]
                          : s.applies_to.filter((a) => a !== sc.id),
                      })
                    }
                  />
                  {sc.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs text-muted-foreground">
              Agentes da CODFAX (recebem esta skill em toda chamada pela Nexus)
            </legend>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {[{ slug: "*", name: "Todos", role: "toda a equipe" }, ...CODFAX_AGENTS].map((g) => {
                const id = g.slug === "*" ? CODFAX_ALL : codfaxScope(g.slug);
                const on = s.applies_to.includes(id);
                return (
                  <button
                    type="button"
                    key={id}
                    title={g.role}
                    aria-pressed={on}
                    onClick={() =>
                      setS({
                        ...s,
                        applies_to: on ? s.applies_to.filter((a) => a !== id) : [...s.applies_to, id],
                      })
                    }
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${on ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="block">
            <span className="text-xs text-muted-foreground">
              Instruções (o que a Nexus deve seguir)
            </span>
            <textarea
              value={s.instructions}
              onChange={(e) => setS({ ...s, instructions: e.target.value })}
              rows={12}
              className="mt-1 w-full rounded-md bg-input/70 px-3 py-2 font-mono text-xs leading-relaxed outline-none"
            />
          </label>
          <div
            className={`rounded-md border px-3 py-2 text-xs ${scan.level === "seguro" ? "border-emerald-500/30 text-emerald-300" : scan.level === "atencao" ? "border-amber-500/40 text-amber-300" : "border-destructive/60 text-destructive"}`}
          >
            <p className="font-semibold">
              Checagem de segurança: {scan.level === "seguro" ? "segura" : scan.level === "atencao" ? "atenção" : "perigosa"} (risco {scan.score}/100)
            </p>
            {scan.findings.map((f) => (
              <p key={f.id} className="mt-1">
                • {f.label}: <span className="font-mono opacity-80">“{f.sample}”</span>
              </p>
            ))}
            {scan.level === "perigoso" ? (
              <label className="mt-2 flex items-center gap-2">
                <input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} />
                Conferi o texto e quero salvar mesmo assim
              </label>
            ) : null}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <button onClick={onClose} className="rounded-md border border-border px-4 py-2 text-sm">
            Cancelar
          </button>
          <button
            onClick={() =>
              onSave({
                ...s,
                triggers: triggers
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .slice(0, 30),
              })
            }
            disabled={
              !s.name ||
              !s.slug ||
              s.instructions.length < 10 ||
              !s.applies_to.length ||
              (scan.level === "perigoso" && !aceito)
            }
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Buscar skills públicas na internet, importar por link ou pedir para a Nexus escrever. */
function SkillFinder({ onOpen }: { onOpen: (p: Partial<Skill>) => void }) {
  const search = useServerFn(skillsWebSearch);
  const importUrl = useServerFn(skillsImportUrl);
  const write = useServerFn(skillsWriteAI);
  const [topic, setTopic] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<any[] | null>(null);

  const toSkill = (p: any): Partial<Skill> => ({
    slug: p.slug,
    name: p.name,
    description: p.description,
    instructions: p.instructions,
    triggers: p.triggers ?? [],
    category: p.origin === "web" ? "importadas" : "criadas pela nexus",
    applies_to: ["chat"],
  });

  const run = async (kind: "search" | "write" | "url", value: string) => {
    setBusy(kind);
    try {
      if (kind === "search") {
        const r: any = await search({ data: { topic: value } });
        setResults(r);
        if (!r.length)
          toast.message("Nenhuma skill pública encontrada. Peça para a Nexus escrever uma.");
      } else if (kind === "write") {
        onOpen(toSkill(await write({ data: { topic: value, research: true } })));
        toast.message("Skill escrita. Revise e salve (ela fica desligada até você ligar).");
      } else {
        onOpen(toSkill(await importUrl({ data: { url: value } })));
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Falhou");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="nx-glass p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Globe className="size-4 text-primary" /> Buscar ou criar skills
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        A Nexus procura SKILL.md públicos na internet. Se não achar, ela pesquisa o tema e escreve a
        skill. Tudo passa pela sua revisão antes de ligar.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Tema: ex. atendimento de clínica odontológica"
          aria-label="Tema da skill"
          className="h-10 w-full min-w-0 rounded-md bg-input/60 px-3 text-sm outline-none sm:w-auto sm:flex-1"
        />
        <button
          disabled={topic.trim().length < 2 || !!busy}
          onClick={() => run("search", topic)}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-xs disabled:opacity-50 sm:flex-none"
        >
          {busy === "search" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Search className="size-3.5" />
          )}{" "}
          Buscar na internet
        </button>
        <button
          disabled={topic.trim().length < 3 || !!busy}
          onClick={() => run("write", topic)}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50 sm:flex-none"
        >
          {busy === "write" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Sparkles className="size-3.5" />
          )}{" "}
          Nexus escreve
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Ou cole o link de um SKILL.md (GitHub)"
          aria-label="Link do SKILL.md"
          className="h-9 w-full min-w-0 rounded-md bg-input/60 px-3 text-xs outline-none sm:w-auto sm:flex-1"
        />
        <button
          disabled={!/^https?:\/\//.test(url) || !!busy}
          onClick={() => run("url", url)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 text-xs disabled:opacity-50"
        >
          {busy === "url" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Link2 className="size-3.5" />
          )}{" "}
          Importar
        </button>
      </div>
      {results?.length ? (
        <ul className="mt-3 space-y-2">
          {results.map((r) => (
            <li key={r.url} className="rounded-md border border-border p-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-muted-foreground">{r.description}</p>
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-[10px] text-primary hover:underline"
                  >
                    {r.url}
                  </a>
                </div>
                <button
                  disabled={!!busy}
                  onClick={() => run("url", r.url)}
                  className="shrink-0 rounded-md border border-primary/40 px-2 py-1 text-primary"
                >
                  Revisar
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
