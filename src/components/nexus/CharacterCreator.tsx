// V61 — "Personagem pela foto": a IA só lê a foto; o personagem é montado com peças prontas do VRoid (CC0),
// com as cores da foto, esqueleto e 43 movimentos de captura real. Nada é modelado pela IA, então não deforma.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Sparkles, Upload, UserRound, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { characterRead } from "@/lib/nexus/character.functions";
import { CATALOGO, escolherPecas, type Escolha } from "@/lib/nexus/mesh3d/character-parts";

export type CreatedCharacter = { bytes: Uint8Array; name: string; info: string; photo?: { mime: string; base64: string } | null };

function fileToB64(f: File): Promise<string> {
  return new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = err; r.readAsDataURL(f); });
}

export function CharacterCreator({ onReady, onFiel }: { onReady: (c: CreatedCharacter) => void; onFiel: (f: File) => void }) {
  const read = useServerFn(characterRead);
  const [foto, setFoto] = useState<{ file: File; url: string } | null>(null);
  const [esc, setEsc] = useState<Escolha>({ corpo: "d", cabelo: "d", corCabelo: "#2c3550", corRoupa: "#2a3354", corOlhos: "#7a4a30", avisos: [] });
  const [resumo, setResumo] = useState("");
  const [busy, setBusy] = useState<"" | "lendo" | "montando">("");
  const [recolor, setRecolor] = useState({ cabelo: true, roupa: true, olhos: true });

  async function lerFoto(f: File) {
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return toast.error("Envie uma foto PNG, JPG ou WEBP.");
    setFoto({ file: f, url: URL.createObjectURL(f) });
    setBusy("lendo");
    try {
      const r = await read({ data: { mime: f.type, base64: await fileToB64(f) } });
      if (!r.look) { toast.error(`Não consegui ler a foto agora (${r.errors.join(" · ").slice(0, 140)}). Escolha as peças e cores abaixo.`); return; }
      const e = escolherPecas(r.look);
      setEsc(e); setResumo(r.look.resumo);
      for (const a of e.avisos) toast.message(a);
      toast.success("Foto lida: peças e cores escolhidas. Ajuste se quiser e toque em Montar.");
    } catch (e: any) {
      toast.error(`Leitura da foto falhou: ${String(e?.message ?? e).slice(0, 140)}`);
    } finally { setBusy(""); }
  }

  async function montar() {
    setBusy("montando");
    try {
      const { criarPersonagem } = await import("@/lib/nexus/mesh3d/character-parts");
      const r = await criarPersonagem({ ...esc, corCabelo: recolor.cabelo ? esc.corCabelo : undefined, corRoupa: recolor.roupa ? esc.corRoupa : undefined, corOlhos: recolor.olhos ? esc.corOlhos : undefined });
      const corpo = CATALOGO.find((p) => p.id === esc.corpo)!, cab = CATALOGO.find((p) => p.id === esc.cabelo)!;
      onReady({
        bytes: r.glb,
        name: `Personagem — ${corpo.nome}${cab.id !== corpo.id ? ` + cabelo ${cab.nome}` : ""}`,
        info: `personagem por partes (VRoid CC0) · ${r.clips} movimentos de captura real · ${(r.glb.length / 1e6).toFixed(1)} MB`,
        photo: foto ? { mime: foto.file.type, base64: await fileToB64(foto.file) } : null,
      });
    } catch (e: any) {
      toast.error(`Não deu para montar: ${String(e?.message ?? e).slice(0, 160)}`);
    } finally { setBusy(""); }
  }

  const Sel = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <label className="grid gap-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
        {CATALOGO.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
    </label>
  );
  const Cor = ({ label, k, on }: { label: string; k: "corCabelo" | "corRoupa" | "corOlhos"; on: keyof typeof recolor }) => (
    <label className="flex items-center gap-2 text-xs">
      <input type="checkbox" checked={recolor[on]} onChange={(e) => setRecolor({ ...recolor, [on]: e.target.checked })} />
      <input type="color" value={esc[k] ?? "#888888"} onChange={(e) => setEsc({ ...esc, [k]: e.target.value })} className="h-7 w-9 rounded border border-border bg-transparent" />
      {label}
    </label>
  );

  return (
    <div className="space-y-4">
    <div className="space-y-3 nx-glass border border-primary/40 p-4">
      <h3 className="flex items-center gap-2 font-display text-lg font-semibold"><Wand2 className="h-5 w-5 text-primary" /> Cópia fiel da foto</h3>
      <p className="text-sm text-muted-foreground">
        Para qualquer foto, no estilo da própria foto: pessoa, personagem, monstro, animal ou objeto. A Nexus identifica o que é e o que não pode faltar
        (chifres, marcas, arma…). Personagem vira corpo inteiro em pose T. Ela gera o 3D, pinta com a foto, e o conferente compara com a foto e refaz o que ficou diferente.
        Personagem sai pronto para “Esqueleto + movimentos”.
      </p>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
        <Upload className="h-4 w-4" /> Enviar foto e copiar
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && onFiel(e.target.files[0])} />
      </label>
      <p className="text-[11px] text-muted-foreground">Pessoa real: só com foto sua ou de quem autorizou.</p>
    </div>
    <div className="space-y-3 nx-glass p-4">
      <div>
        <h3 className="flex items-center gap-2 font-display text-base font-semibold"><UserRound className="h-5 w-5 text-primary" /> Montar por peças (opcional, estilo anime)</h3>
        <p className="text-sm text-muted-foreground">
          Atalho rápido com peças prontas do VRoid (CC0): não copia a foto, só escolhe as peças mais parecidas e as cores. Já sai com esqueleto e 43 movimentos.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-primary/50 px-3 py-2 text-sm hover:bg-primary/10">
          {busy === "lendo" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {busy === "lendo" ? "Lendo a foto…" : "Enviar foto do personagem"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={!!busy} onChange={(e) => e.target.files?.[0] && lerFoto(e.target.files[0])} />
        </label>
        {foto && <img src={foto.url} alt="Foto enviada" className="h-14 w-14 rounded object-cover" />}
        {resumo && <p className="flex-1 text-xs text-muted-foreground"><Sparkles className="mr-1 inline h-3 w-3" />{resumo}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Sel label="Corpo e roupa" value={esc.corpo} onChange={(v) => setEsc({ ...esc, corpo: v })} />
        <Sel label="Cabelo" value={esc.cabelo} onChange={(v) => setEsc({ ...esc, cabelo: v })} />
      </div>
      <div className="flex flex-wrap gap-4">
        <Cor label="Cor do cabelo" k="corCabelo" on="cabelo" />
        <Cor label="Cor da roupa" k="corRoupa" on="roupa" />
        <Cor label="Cor dos olhos" k="corOlhos" on="olhos" />
      </div>
      <Button disabled={!!busy} onClick={montar}>
        {busy === "montando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Montar personagem
      </Button>
      <p className="text-[11px] text-muted-foreground">Catálogo atual: 5 corpos/roupas e 5 cabelos femininos.</p>
    </div>
    </div>
  );
}
