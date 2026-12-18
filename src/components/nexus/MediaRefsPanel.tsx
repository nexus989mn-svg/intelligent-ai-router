// Referências de imagem, vídeo e 3D: a Nexus estuda o estilo (luz, composição, câmera, materiais) e usa
// nas próximas gerações, sem copiar. Também mostra se um resultado ficou parecido demais com uma referência.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BookOpen, Loader2, ShieldCheck, Trash2, TriangleAlert, Upload } from "lucide-react";
import { mediaCopyCheck, mediaRefCreate, mediaRefList, mediaRefUpdate } from "@/lib/nexus/media-ref.functions";
import { dHash, grayOf, shrink } from "@/lib/nexus/media-ref";

type Target = "image" | "video" | "3d";
const LABEL: Record<Target, string> = { image: "imagem", video: "vídeo", "3d": "3D" };

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error(`não abri ${file.name}`));
    img.src = URL.createObjectURL(file);
  });
}
/** 4 quadros espalhados do vídeo. */
async function videoFrames(file: File) {
  const v = document.createElement("video");
  v.muted = true;
  v.src = URL.createObjectURL(file);
  await new Promise((ok, no) => {
    v.onloadeddata = ok;
    v.onerror = () => no(new Error(`não abri ${file.name}`));
  });
  const out: { data: string; hash: string }[] = [];
  for (const t of [0.1, 0.35, 0.6, 0.85]) {
    v.currentTime = v.duration * t;
    await new Promise((ok) => (v.onseeked = ok));
    out.push({ data: shrink(v as any), hash: dHash(grayOf(v)) });
  }
  return out;
}

export function MediaRefsPanel({ target, compact = false }: { target: Target; compact?: boolean }) {
  const qc = useQueryClient();
  const listFn = useServerFn(mediaRefList);
  const createFn = useServerFn(mediaRefCreate);
  const updateFn = useServerFn(mediaRefUpdate);
  const q = useQuery({ queryKey: ["media-refs", target], queryFn: () => listFn({ data: { target } }) });
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [show, setShow] = useState(!compact);
  const add = useMutation({
    mutationFn: async () => {
      const files = [...(fileRef.current?.files ?? [])].slice(0, 8);
      if (!files.length) throw new Error("Escolha os arquivos de referência.");
      const images: string[] = [];
      const hashes: string[] = [];
      for (const f of files) {
        if (f.type.startsWith("video/")) {
          for (const fr of await videoFrames(f)) {
            images.push(fr.data);
            hashes.push(fr.hash);
          }
        } else if (f.type.startsWith("image/")) {
          const img = await loadImage(f);
          images.push(shrink(img));
          hashes.push(dHash(grayOf(img)));
        }
      }
      if (!images.length) throw new Error("Use imagens (JPG, PNG, WebP) ou vídeos.");
      return createFn({ data: { name: (name.trim() || files[0]!.name).slice(0, 120), target, images: images.slice(0, 8), hashes } });
    },
    onSuccess: () => {
      toast.success("Estudado: as próximas gerações aprendem com esse estilo.");
      setName("");
      if (fileRef.current) fileRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["media-refs", target] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const upd = useMutation({
    mutationFn: (v: { id: string; active?: boolean; always?: boolean; remove?: boolean }) => updateFn({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["media-refs", target] }),
  });
  const refs = q.data?.refs ?? [];
  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3 text-xs">
      <button onClick={() => setShow(!show)} className="flex w-full items-center gap-2 text-left font-semibold">
        <BookOpen className="size-4 text-primary" /> Referências de {LABEL[target]} ({refs.length})
        <span className="ml-auto text-[10.5px] font-normal text-muted-foreground">{show ? "esconder" : "abrir"}</span>
      </button>
      {show && (
        <>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Suba {target === "video" ? "vídeos" : target === "3d" ? "fotos ou renders de modelos 3D" : "imagens"} de alta qualidade. A Nexus estuda o estilo
            ({target === "video" ? "câmera, ritmo, " : ""}
            {target === "3d" ? "proporção, detalhe, materiais, " : ""}luz, composição, cores) e usa nas próximas gerações, sem copiar o conteúdo.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={target === "video" ? "video/*,image/*" : "image/*"}
              className="min-w-0 flex-1 text-[11px]"
            />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (opcional)" className="w-36 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 outline-none" />
            <button
              onClick={() => add.mutate()}
              disabled={add.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50"
            >
              {add.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Estudar
            </button>
          </div>
          {refs.length > 0 && (
            <ul className="mt-2 space-y-1">
              {refs.map((r: any) => (
                <li key={r.id} className="rounded-lg border border-white/[0.07] p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>{r.name}</b>
                    {!r.active && <span className="text-[10px] text-muted-foreground">desativada</span>}
                    <label className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
                      <input type="checkbox" checked={r.always} onChange={(e) => upd.mutate({ id: r.id, always: e.target.checked })} />
                      usar sempre
                    </label>
                    <div className="ml-auto flex gap-2">
                      <button onClick={() => setOpen(open === r.id ? null : r.id)} className="text-primary">
                        {open === r.id ? "Esconder" : "Ver estudo"}
                      </button>
                      <button onClick={() => upd.mutate({ id: r.id, active: !r.active })} className="text-muted-foreground">
                        {r.active ? "Desativar" : "Ativar"}
                      </button>
                      <button onClick={() => upd.mutate({ id: r.id, remove: true })} aria-label={`Apagar ${r.name}`} className="text-destructive">
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  {open === r.id && (
                    <div className="mt-2 space-y-1 text-[10.5px]">
                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-black/40 p-2">{r.study}</pre>
                      <p>
                        <b>Estilo usado nas gerações:</b> {r.style || "—"}
                      </p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[10.5px] text-muted-foreground">
            Sem "usar sempre", o estilo entra quando o pedido combina com a referência. Use referências suas ou que você tem direito de usar.
          </p>
        </>
      )}
    </div>
  );
}

/** Confere se a imagem (ou o primeiro quadro do vídeo) ficou parecida demais com uma referência. */
export function CopyCheck({ url, kind }: { url: string; kind: "image" | "video" }) {
  const fn = useServerFn(mediaCopyCheck);
  const [res, setRes] = useState<{ name: string; distance: number; tooClose: boolean } | null | "erro">(null);
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        let src: CanvasImageSource;
        if (kind === "image") {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.src = url;
          await img.decode();
          src = img;
        } else {
          const v = document.createElement("video");
          v.crossOrigin = "anonymous";
          v.muted = true;
          v.src = url;
          await new Promise((ok, no) => {
            v.onloadeddata = ok;
            v.onerror = no;
          });
          v.currentTime = Math.min(1, v.duration / 2);
          await new Promise((ok) => (v.onseeked = ok));
          src = v;
        }
        const r = await fn({ data: { target: kind, hash: dHash(grayOf(src)) } });
        if (!dead) setRes(r.closest);
      } catch {
        if (!dead) setRes("erro");
      }
    })();
    return () => {
      dead = true;
    };
  }, [url, kind]);
  if (!res || res === "erro") return null;
  return res.tooClose ? (
    <p className="flex items-center gap-1.5 text-[11px] text-[var(--color-warning)]">
      <TriangleAlert className="size-3.5" /> Ficou parecida demais com a referência "{res.name}". Gere de novo ou mude o pedido.
    </p>
  ) : (
    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <ShieldCheck className="size-3.5" /> Original: diferente das referências.
    </p>
  );
}
