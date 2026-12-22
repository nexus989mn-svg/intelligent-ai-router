// Biblioteca: o que a Nexus estudou (arquivos, projetos e skills) e o quanto ela já aprendeu com o uso.
import { useRef, useState } from "react";
import { LearnedComponents, Learned, References } from "./BuildPanel";
import { MediaRefsPanel } from "./MediaRefsPanel";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BrainCircuit, FileUp, GraduationCap, Loader2, Trash2 } from "lucide-react";
import { knowledgeAdd, knowledgeDelete, knowledgeList, knowledgeStudyAll } from "@/lib/nexus/knowledge.functions";
import { myAccess } from "@/lib/nexus/members.functions";

const toB64 = (f: File) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(f);
  });

export function KnowledgePanel() {
  const list = useServerFn(knowledgeList);
  const add = useServerFn(knowledgeAdd);
  const del = useServerFn(knowledgeDelete);
  const study = useServerFn(knowledgeStudyAll);
  const q = useQuery({ queryKey: ["nexus-knowledge"], queryFn: () => list() });
  // V42: membro com Biblioteca liberada só consulta (incluir, apagar e estudos são do admin)
  const accessFn = useServerFn(myAccess);
  const access = useQuery({ queryKey: ["my-access"], queryFn: () => accessFn(), staleTime: 60_000 });
  const isAdmin = Boolean(access.data?.isAdmin);
  const fileRef = useRef<HTMLInputElement>(null);
  const d = q.data as any;

  const addM = useMutation({
    mutationFn: async (files: File[]) => {
      let chunks = 0;
      let skipped = 0;
      for (const f of files) {
        if (f.size > 10 * 1024 * 1024) throw new Error(`${f.name} passa de 10 MB`);
        const r: any = await add({ data: { name: f.name, mime: f.type, base64: await toB64(f) } });
        chunks += r.chunks;
        skipped += r.skipped;
      }
      return { chunks, skipped };
    },
    onSuccess: (r) => {
      toast.success(`Estudado: ${r.chunks} trecho(s)${r.skipped ? `. ${r.skipped} arquivo(s) com chave ou senha ficaram de fora.` : ""}`);
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const studyM = useMutation({
    mutationFn: () => study(),
    onSuccess: (r: any) => {
      toast.success(`Estudou ${r.skills} skill(s) e ${r.pairs} resposta(s) antigas`);
      q.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const delM = useMutation({
    mutationFn: (x: { source: string; ref: string }) => del({ data: x }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e.message),
  });

  // arquivos de um ZIP aparecem juntos, com o nome do ZIP
  const docs = ((d?.docs ?? []) as any[]).reduce((acc: any[], x) => {
    const zip = x.source === "upload" && /\.zip\//i.test(x.ref) ? x.ref.slice(0, x.ref.toLowerCase().indexOf(".zip/") + 4) : null;
    const key = zip ?? `${x.source}:${x.ref}`;
    const found = acc.find((a) => a.key === key);
    if (found) found.chunks += x.chunks;
    else acc.push({ key, source: x.source, ref: zip ?? x.ref, title: zip ?? x.title, chunks: x.chunks });
    return acc;
  }, []);

  return (
    <div className="space-y-4">
      <div className="nx-glass space-y-3 p-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <BrainCircuit className="size-5 text-primary" /> Biblioteca da Nexus
        </h2>
        <p className="text-sm text-muted-foreground">
          Tudo aqui a Nexus consulta antes de responder. Ela também aprende sozinha com o chat: resposta que você
          segue ou marca com 👍 vira exemplo; resposta refeita ou com 👎 perde ponto.
        </p>
        {d && !d.ready ? (
          <p className="rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300">
            Falta rodar o SQL do V16 no Lovable ({d.error}).
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".zip,.pdf,.docx,.txt,.md,.csv,.json,.html,.js,.ts,.tsx,.py,.sql"
            className="hidden"
            onChange={(e) => {
              const fs = [...(e.target.files ?? [])];
              if (fs.length) addM.mutate(fs);
              if (fileRef.current) fileRef.current.value = "";
            }}
          />
          {isAdmin ? (<>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={addM.isPending}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {addM.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <FileUp className="size-3.5" />}
            Enviar arquivos ou ZIP de projeto
          </button>
          <button
            onClick={() => studyM.mutate()}
            disabled={studyM.isPending}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs disabled:opacity-50"
          >
            {studyM.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <GraduationCap className="size-3.5" />}
            Estudar skills e conversas
          </button>
          </>) : <p className="text-xs text-muted-foreground">Consulta: a Nexus usa esta Biblioteca nas suas conversas.</p>}
        </div>
        {d?.ready ? (
          <p className="text-xs text-muted-foreground">
            Aprendizado: {d.examples.total} resposta(s) guardada(s), {d.examples.good} aprovada(s).
          </p>
        ) : null}
      </div>
      {!docs.length ? <p className="text-sm text-muted-foreground">Nada estudado ainda.</p> : null}
      <div className="grid gap-2 md:grid-cols-2">
        {docs.map((x) => (
          <div key={x.key} className="nx-glass flex items-center justify-between gap-2 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm">{x.title}</p>
              <p className="text-[11px] text-muted-foreground">
                {x.source === "skill" ? "skill" : "arquivo"} · {x.chunks} trecho(s)
              </p>
            </div>
            {isAdmin ? (
              <button
                onClick={() => delM.mutate({ source: x.source, ref: x.ref })}
                aria-label={`Esquecer ${x.title}`}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {isAdmin ? <StudiesSection /> : null}
    </div>
  );
}

/** Estudos que a Nexus usa para criar (código, imagem, vídeo, 3D) e as lições aprendidas. */
function StudiesSection() {
  const [tab, setTab] = useState<"codigo" | "image" | "video" | "3d" | "licoes">("codigo");
  return (
    <div className="nx-glass space-y-3 p-4">
      <h2 className="font-display text-lg font-semibold">Estudos</h2>
      <p className="text-xs text-muted-foreground">
        O que a Nexus aprendeu com as suas referências e projetos aprovados. Ela estuda a técnica e o estilo, nunca copia. Para criar, use o chat (+ → Criar site ou
        sistema) e anexe as referências lá.
      </p>
      <div className="flex flex-wrap gap-1 text-xs">
        {(
          [
            ["codigo", "Código"],
            ["image", "Imagem"],
            ["video", "Vídeo"],
            ["3d", "3D"],
            ["licoes", "Lições"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`rounded-lg px-2.5 py-1 ${tab === id ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "codigo" ? (
        <div className="space-y-4">
          <References />
          <LearnedComponents />
        </div>
      ) : tab === "licoes" ? <Learned /> : <MediaRefsPanel target={tab} />}
    </div>
  );
}
