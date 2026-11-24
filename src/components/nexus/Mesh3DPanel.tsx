// Nexus 3D — foto → modelo 3D → textura da foto, com visualização e exportação em vários formatos.
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Box, Upload, Loader2, Paintbrush, Download, Package, RotateCcw, Trash2, Send, Bot, FolderOpen, SlidersHorizontal, Eye } from "lucide-react";
import { zipSync } from "fflate";
import { Button } from "@/components/ui/button";
import { mesh3dGenerate, mesh3dList, mesh3dDelete, mesh3dAssistant } from "@/lib/nexus/mesh3d.functions";
import { useQuery, useQueryClient } from "@tanstack/react-query";

type Stage = "idle" | "shape" | "texture";
type Model = { id?: string; bytes: Uint8Array; name: string; textured: boolean; info: string };
type Settings = { steps: number; octree: number; removeBackground: boolean };

const FORMATS = [
  { id: "glb", label: "GLB" },
  { id: "gltf", label: "GLTF" },
  { id: "obj", label: "OBJ + MTL" },
  { id: "stl", label: "STL (impressão)" },
  { id: "ply", label: "PLY" },
  { id: "usdz", label: "USDZ" },
] as const;
type Fmt = (typeof FORMATS)[number]["id"];

function fileToBase64(f: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = rej;
    r.readAsDataURL(f);
  });
}
function b64ToBytes(b: string) {
  const s = atob(b);
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const FACE_BUDGET = 180_000;

// Deixa malhas enormes (1M+ faces) leves para abrir no celular sem travar.
async function lighten(obj: any): Promise<{ before: number; after: number }> {
  const THREE = await import("three");
  const { MeshoptSimplifier } = await import("meshoptimizer");
  await MeshoptSimplifier.ready;
  const meshes: any[] = [];
  obj.traverse((c: any) => { if (c.isMesh && c.geometry?.attributes?.position) meshes.push(c); });
  const faces = (g: any) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const before = meshes.reduce((n, m) => n + faces(m.geometry), 0);
  if (before <= FACE_BUDGET) return { before, after: before };
  let after = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.attributes.position;
    const positions = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { positions[i * 3] = pos.getX(i); positions[i * 3 + 1] = pos.getY(i); positions[i * 3 + 2] = pos.getZ(i); }
    const textured = !!(m.material?.map && g.attributes.uv);
    let indices: Uint32Array;
    if (g.index) indices = new Uint32Array(g.index.array);
    else if (textured) indices = Uint32Array.from({ length: pos.count }, (_, i) => i);
    else indices = MeshoptSimplifier.generatePositionRemap(positions, 3);
    const target = Math.max(300, Math.floor((faces(g) / before) * FACE_BUDGET) * 3);
    // Com textura, preserva as costuras do mapa (LockBorder) para a imagem não escorregar.
    const [simp] = MeshoptSimplifier.simplify(indices, positions, 3, target, 0.02, textured ? ["LockBorder"] : []);
    const map = new Int32Array(pos.count).fill(-1);
    let n = 0;
    for (let i = 0; i < simp.length; i++) { const v = simp[i]!; if (map[v] === -1) map[v] = n++; }
    const ng = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries<any>(g.attributes)) {
      const size = attr.itemSize, out = new Float32Array(n * size);
      for (let v = 0; v < pos.count; v++) { const k = map[v]!; if (k < 0) continue; for (let c = 0; c < size; c++) out[k * size + c] = attr.getComponent(v, c); }
      ng.setAttribute(name, new THREE.BufferAttribute(out, size, attr.normalized));
    }
    const idx = new Uint32Array(simp.length);
    for (let i = 0; i < simp.length; i++) idx[i] = map[simp[i]!]!;
    ng.setIndex(new THREE.BufferAttribute(idx, 1));
    ng.computeVertexNormals();
    g.dispose();
    m.geometry = ng;
    after += idx.length / 3;
  }
  return { before, after };
}

async function loadObject(model: Model) {
  const THREE = await import("three");
  const blob = new Blob([model.bytes as Uint8Array<ArrayBuffer>]);
  const url = URL.createObjectURL(blob);
  try {
    if (/\.obj$/i.test(model.name)) {
      const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
      const obj = await new OBJLoader().loadAsync(url);
      obj.traverse((c: any) => { if (c.isMesh) c.material = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.7, side: THREE.DoubleSide }); });
      return obj;
    }
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const g = await new GLTFLoader().loadAsync(url);
    g.scene.traverse((c: any) => { if (c.isMesh && c.material) c.material.side = THREE.DoubleSide; });
    return g.scene;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function exportAs(obj: any, fmt: Fmt, base: string): Promise<{ name: string; data: Blob }[]> {
  if (fmt === "glb" || fmt === "gltf") {
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const res = await new GLTFExporter().parseAsync(obj, { binary: fmt === "glb" });
    return [{ name: `${base}.${fmt}`, data: fmt === "glb" ? new Blob([res as ArrayBuffer], { type: "model/gltf-binary" }) : new Blob([JSON.stringify(res)], { type: "model/gltf+json" }) }];
  }
  if (fmt === "obj") {
    let text = await fastObj(obj);
    const out: { name: string; data: Blob }[] = [];
    const tex = await textureBlob(obj);
    const mtl = tex
      ? `newmtl material0\nKa 1 1 1\nKd 1 1 1\nmap_Kd ${base}_texture.png\n`
      : `newmtl material0\nKd 0.85 0.85 0.85\n`;
    text = `mtllib ${base}.mtl\nusemtl material0\n` + text;
    out.push({ name: `${base}.obj`, data: new Blob([text], { type: "text/plain" }) });
    out.push({ name: `${base}.mtl`, data: new Blob([mtl], { type: "text/plain" }) });
    if (tex) out.push({ name: `${base}_texture.png`, data: tex });
    return out;
  }
  if (fmt === "stl") {
    const { STLExporter } = await import("three/examples/jsm/exporters/STLExporter.js");
    const dv = new STLExporter().parse(obj, { binary: true }) as DataView;
    return [{ name: `${base}.stl`, data: new Blob([dv.buffer as ArrayBuffer], { type: "model/stl" }) }];
  }
  if (fmt === "ply") {
    const { PLYExporter } = await import("three/examples/jsm/exporters/PLYExporter.js");
    const buf = await new Promise<ArrayBuffer>((r) => new PLYExporter().parse(obj, (d: any) => r(d), { binary: true }));
    return [{ name: `${base}.ply`, data: new Blob([buf], { type: "application/octet-stream" }) }];
  }
  const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
  const u8 = await new USDZExporter().parseAsync(obj);
  return [{ name: `${base}.usdz`, data: new Blob([u8 as Uint8Array<ArrayBuffer>], { type: "model/vnd.usdz+zip" }) }];
}

async function fastObj(obj: any): Promise<string> {
  const THREE = await import("three");
  obj.updateMatrixWorld(true);
  const parts: string[] = [];
  let vOff = 0;
  const v = new THREE.Vector3();
  obj.traverse((m: any) => {
    if (!m.isMesh) return;
    const g = m.geometry;
    const pos = g.attributes.position, uv = g.attributes.uv;
    const lines: string[] = new Array(pos.count * (uv ? 2 : 1));
    let k = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      lines[k++] = `v ${v.x.toFixed(5)} ${v.y.toFixed(5)} ${v.z.toFixed(5)}`;
    }
    if (uv) for (let i = 0; i < uv.count; i++) lines[k++] = `vt ${uv.getX(i).toFixed(5)} ${uv.getY(i).toFixed(5)}`;
    parts.push(lines.join("\n"));
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const f: string[] = new Array(n / 3);
    for (let i = 0, j = 0; i < n; i += 3, j++) {
      const a = (idx ? idx.getX(i) : i) + 1 + vOff, b = (idx ? idx.getX(i + 1) : i + 1) + 1 + vOff, c = (idx ? idx.getX(i + 2) : i + 2) + 1 + vOff;
      f[j] = uv ? `f ${a}/${a} ${b}/${b} ${c}/${c}` : `f ${a} ${b} ${c}`;
    }
    parts.push(f.join("\n"));
    vOff += pos.count;
  });
  return parts.join("\n") + "\n";
}

async function textureBlob(obj: any): Promise<Blob | null> {
  let img: any = null;
  obj.traverse((c: any) => { if (!img && c.isMesh && c.material?.map?.image) img = c.material.map.image; });
  if (!img) return null;
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return new Promise((r) => c.toBlob((b) => r(b), "image/png"));
}

async function blobToU8(b: Blob) { return new Uint8Array(await b.arrayBuffer()); }

type View = "criar" | "ver" | "modelos";

export function Mesh3DPanel() {
  const [tab, setTab] = useState<View>("criar");
  const [model, setModel] = useState<Model | null>(null);
  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold"><Box className="h-5 w-5 text-primary" /> Gerador 3D</h2>
        <p className="text-sm text-muted-foreground">Foto → modelo 3D → textura da mesma foto. Gratuito (TRELLIS.2 + Hunyuan3D via Hugging Face). Tudo fica salvo em "Modelos gerados".</p>
      </div>
      <div className="sticky top-0 z-10 grid grid-cols-3 gap-1 rounded-xl border border-border bg-card p-1">
        {([["criar", "Criar", Box], ["ver", "Visualizador", Eye], ["modelos", "Modelos", FolderOpen]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`flex flex-col items-center gap-0.5 rounded-lg py-2 text-xs ${tab === id ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>
      <Generator model={model} setModel={setModel} view={tab} setView={setTab} />
      {tab === "modelos" && <SavedModels onOpen={(m) => { setModel(m); setTab("ver"); }} />}
    </div>
  );
}

function SavedModels({ onOpen }: { onOpen: (m: Model) => void }) {
  const list = useServerFn(mesh3dList);
  const del = useServerFn(mesh3dDelete);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mesh3d-list"], queryFn: () => list() });
  const [opening, setOpening] = useState<string | null>(null);
  if (q.isLoading) return <p className="text-sm text-muted-foreground"><Loader2 className="inline h-4 w-4 animate-spin" /> Carregando…</p>;
  if (q.error) return <p className="text-sm text-destructive">Erro: {String((q.error as any).message)}</p>;
  const rows = q.data ?? [];
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nenhum modelo gerado ainda.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r: any) => (
        <div key={r.id} className="space-y-2 rounded-xl border border-border bg-card p-3">
          {r.imageUrl && <img src={r.imageUrl} alt={r.name} className="aspect-square w-full rounded-md bg-muted/30 object-contain" />}
          <p className="text-sm font-medium">{r.name}</p>
          <p className="text-xs text-muted-foreground">{r.textured ? "Com textura" : "Sem textura"} · {r.engine} · {r.faces?.toLocaleString("pt-BR") ?? "?"} faces · {new Date(r.created_at).toLocaleString("pt-BR")}</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={opening === r.id} onClick={async () => {
              setOpening(r.id);
              try {
      const res = await fetch(r.url); if (!res.ok) throw new Error(`HTTP ${res.status}`);
                onOpen({ id: r.id, bytes: new Uint8Array(await res.arrayBuffer()), name: r.file_name, textured: r.textured, info: `${r.engine} · ${r.faces?.toLocaleString("pt-BR") ?? "?"} faces` });
              } catch (e: any) { toast.error(`Não abriu: ${e.message}`); } finally { setOpening(null); }
            }}>{opening === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />} Abrir</Button>
            <Button size="sm" variant="ghost" aria-label="Apagar modelo" onClick={async () => { await del({ data: { id: r.id } }); qc.invalidateQueries({ queryKey: ["mesh3d-list"] }); }}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Generator({ model, setModel, view, setView }: { model: Model | null; setModel: (m: Model | null) => void; view: View; setView: (v: View) => void }) {
  const gen = useServerFn(mesh3dGenerate);
  const ask = useServerFn(mesh3dAssistant);
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [busyFmt, setBusyFmt] = useState<string | null>(null);
  const [zipStep, setZipStep] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [settings, setSettings] = useState<Settings>({ steps: 40, octree: 384, removeBackground: true });
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [lightInfo, setLightInfo] = useState<string | null>(null);
  const mount = useRef<HTMLDivElement>(null);
  const objRef = useRef<any>(null);

  useEffect(() => {
    if (stage === "idle") return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [stage]);

  useEffect(() => {
    if (!model || !mount.current || view !== "ver") return;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      setOpening("Abrindo o modelo…");
      const obj = await loadObject(model);
      if (disposed) return;
      setOpening("Deixando o modelo leve para o celular…");
      await new Promise((r) => setTimeout(r, 30));
      const lw = await lighten(obj);
      setOpening(null);
      if (lw.after < lw.before) setLightInfo(`${lw.before.toLocaleString("pt-BR")} → ${lw.after.toLocaleString("pt-BR")} faces (versão leve)`);
      else setLightInfo(null);
      if (disposed || !mount.current) return;
      objRef.current = obj;
      const el = mount.current;
      const w = el.clientWidth, h = el.clientHeight;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h);
      el.innerHTML = "";
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
      const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(3, 5, 4); scene.add(dl);
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3()).length() || 1;
      obj.position.sub(box.getCenter(new THREE.Vector3()));
      scene.add(obj);
      const cam = new THREE.PerspectiveCamera(40, w / h, size / 100, size * 100);
      cam.position.set(0, size * 0.3, size * 1.6);
      const ctl = new OrbitControls(cam, renderer.domElement);
      ctl.enableDamping = true; ctl.autoRotate = true; ctl.autoRotateSpeed = 1.2;
      let raf = 0;
      const loop = () => { ctl.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
      loop();
      const onResize = () => { const W = el.clientWidth, H = el.clientHeight; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); };
      window.addEventListener("resize", onResize);
      cleanup = () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); ctl.dispose(); renderer.dispose(); };
    })().catch((e) => { setOpening(null); toast.error(`Falha ao abrir o modelo: ${e?.message ?? e}`); });
    return () => { disposed = true; cleanup(); };
  }, [model, view]);

  function pick(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return toast.error("Envie uma foto PNG, JPG ou WEBP.");
    if (f.size > 10 * 1024 * 1024) return toast.error("Foto acima de 10 MB.");
    setFile(f); setModel(null); objRef.current = null;
    setPreview(URL.createObjectURL(f));
  }

  async function run(mode: "shape" | "texture", s: Settings = settings) {
    if (mode === "shape" && !file) return toast.error("Envie uma foto primeiro.");
    if (mode === "texture" && !model?.id) return toast.error("Gere o modelo primeiro.");
    setStage(mode);
    setView("ver");
    try {
      const payload: any = { mode, steps: s.steps, octree: s.octree, removeBackground: s.removeBackground };
      if (mode === "texture") payload.fromModelId = model!.id;
      else {
        payload.imageBase64 = await fileToBase64(file!);
        payload.mime = file!.type === "image/jpg" ? "image/jpeg" : file!.type;
        payload.name = file!.name.replace(/\.[^.]+$/, "").slice(0, 100) || "modelo";
      }
      const r = await gen({ data: payload });
      if (!r.ok) throw new Error(r.error);
      const res = await fetch(r.url);
      if (!res.ok) throw new Error(`download ${res.status}`);
      setModel({ id: r.id, bytes: new Uint8Array(await res.arrayBuffer()), name: r.fileName, textured: r.textured, info: `${r.model} · ${r.faces?.toLocaleString("pt-BR") ?? "?"} faces · ${r.seconds}s` });
      qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
      toast.success(r.textured ? "Modelo 3D com textura gerado e salvo." : "Modelo 3D gerado e salvo (sem textura — toque em Aplicar textura).");
    } catch (e: any) {
      const m = String(e?.message ?? e);
      const wait = m.match(/Try again in ([\d:]+)/)?.[1];
      toast.error(/quota|runs limit/i.test(m) ? `A cota gratuita de GPU do dia acabou${wait ? ` (libera em ${wait})` : ""}. Tente mais tarde.` : `Falhou: ${m.slice(0, 200)}`);
    } finally {
      setStage("idle");
    }
  }

  async function send() {
    const text = input.trim(); if (!text || thinking) return;
    const msgs = [...chat, { role: "user" as const, content: text }];
    setChat(msgs); setInput(""); setThinking(true);
    try {
      const state = `${file ? "foto enviada" : "sem foto"}; ${model ? (model.textured ? "modelo com textura aberto" : "modelo sem textura aberto") : "sem modelo"}`;
      const r = await ask({ data: { messages: msgs.slice(-20), settings, state } });
      if (!r.ok) throw new Error(r.error);
      const next = { ...settings, ...r.settings };
      const changed = Object.keys(r.settings).length > 0;
      setSettings(next);
      setChat([...msgs, { role: "assistant", content: r.text + (changed ? `\n\n✓ Ajustes: detalhe ${next.steps}, resolução ${next.octree}, remover fundo ${next.removeBackground ? "sim" : "não"}` : "") }]);
      if (r.action) run(r.action, next);
    } catch (e: any) {
      setChat([...msgs, { role: "assistant", content: `Não consegui responder agora (${String(e?.message ?? e).slice(0, 120)}).` }]);
    } finally { setThinking(false); }
  }

  const base = (model?.name.replace(/\.[^.]+$/, "") || file?.name.replace(/\.[^.]+$/, "") || "modelo").replace(/[^\w-]+/g, "_") + (model?.textured ? "_texturizado" : "");

  async function download(fmt: Fmt) {
    if (!objRef.current) return;
    setBusyFmt(fmt);
    try {
      const files = await exportAs(objRef.current, fmt, base);
      if (files.length === 1) downloadBlob(files[0].data, files[0].name);
      else {
        const entries: Record<string, Uint8Array> = {};
        for (const f of files) entries[f.name] = await blobToU8(f.data);
        downloadBlob(new Blob([zipSync(entries, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: "application/zip" }), `${base}_${fmt}.zip`);
      }
    } catch (e: any) { toast.error(`Exportação falhou: ${e?.message ?? e}`); }
    finally { setBusyFmt(null); }
  }

  async function downloadZip() {
    if (!objRef.current || !model) return;
    setBusyFmt("zip");
    try {
      const entries: Record<string, Uint8Array> = { [`original/${model.name}`]: model.bytes };
      for (const f of FORMATS) {
        setZipStep(f.label);
        try { for (const out of await exportAs(objRef.current, f.id, base)) entries[`${f.id}/${out.name}`] = await blobToU8(out.data); }
        catch (e: any) { console.warn("[3d-zip] fail", f.id, e?.message); }
      }
      setZipStep("compactando");
      await new Promise((r) => setTimeout(r, 30));
      downloadBlob(new Blob([zipSync(entries, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: "application/zip" }), `${base}_todos_formatos.zip`);
    } catch (e: any) { toast.error(`ZIP falhou: ${e?.message ?? e}`); }
    finally { setBusyFmt(null); setZipStep(null); }
  }

  return (
    <div className={view === "modelos" ? "hidden" : "space-y-4"}>
      <div className={view === "criar" ? "space-y-3" : "hidden"}>
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-border bg-muted/30 text-sm text-muted-foreground hover:border-primary">
            {preview ? <img src={preview} alt="Foto enviada" className="h-full w-full object-contain" /> : (<><Upload className="mb-2 h-6 w-6" />Toque para enviar a foto</>)}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} aria-label="Enviar foto" />
          </label>
          <Button className="w-full" disabled={!file || stage !== "idle"} onClick={() => run("shape")}>
            {stage === "shape" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Box className="h-4 w-4" />} Gerar modelo 3D
          </Button>
          {stage !== "idle" && <p className="text-xs text-muted-foreground">{stage === "shape" ? "Gerando o modelo 3D com textura (≈1–3 min)" : "Aplicando a textura da foto (≈1–3 min)"} · {elapsed}s</p>}
          <details className="text-xs">
            <summary className="flex cursor-pointer items-center gap-1 text-muted-foreground"><SlidersHorizontal className="h-3 w-3" /> Qualidade</summary>
            <div className="mt-2 space-y-2">
              <label className="flex items-center justify-between gap-2">Detalhe (passos)
                <input type="number" min={10} max={50} value={settings.steps} onChange={(e) => setSettings({ ...settings, steps: Math.min(50, Math.max(10, Number(e.target.value) || 30)) })} className="w-16 rounded border border-border bg-background px-1" /></label>
              <label className="flex items-center justify-between gap-2">Resolução da malha
                <select value={settings.octree} onChange={(e) => setSettings({ ...settings, octree: Number(e.target.value) })} className="rounded border border-border bg-background px-1">
                  <option value={196}>Rápida (196)</option><option value={256}>Média (256)</option><option value={384}>Completa (384)</option></select></label>
              <label className="flex items-center justify-between gap-2">Ignorar o fundo da foto (feito pelo motor)
                <input type="checkbox" checked={settings.removeBackground} onChange={(e) => setSettings({ ...settings, removeBackground: e.target.checked })} /></label>
            </div>
          </details>
          <label className="block cursor-pointer text-center text-xs text-primary underline">
            Ou abrir um modelo .glb/.obj para converter
            <input type="file" accept=".glb,.obj" className="hidden" aria-label="Abrir modelo" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              setModel({ bytes: new Uint8Array(await f.arrayBuffer()), name: f.name, textured: /\.glb$/i.test(f.name), info: f.name });
            }} />
          </label>
        </div>

        <div className="flex h-[360px] flex-col rounded-xl border border-border bg-card p-3">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Bot className="h-4 w-4 text-primary" /> Assistente 3D</p>
          <div className="flex-1 space-y-2 overflow-y-auto text-sm">
            {!chat.length && <p className="text-xs text-muted-foreground">Peça ajustes: "o modelo veio incompleto", "mais detalhe", "gera de novo", "aplica a textura".</p>}
            {chat.map((m, i) => (
              <p key={i} className={m.role === "user" ? "ml-6 whitespace-pre-wrap rounded-lg bg-primary px-2 py-1 text-primary-foreground" : "mr-4 whitespace-pre-wrap"}>{m.content}</p>
            ))}
            {thinking && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Fale com a assistente…" aria-label="Mensagem para a assistente" className="flex-1 rounded-md border border-border bg-background px-2 text-sm" />
            <Button type="submit" size="icon" disabled={thinking || !input.trim()} aria-label="Enviar"><Send className="h-4 w-4" /></Button>
          </form>
        </div>
      </div>

      <div className={view === "ver" ? "space-y-3 rounded-xl border border-border bg-card p-3" : "hidden"}>
        <div className="relative h-[62vh] min-h-[360px] w-full overflow-hidden rounded-lg bg-muted/30">
          <div ref={mount} className="absolute inset-0" />
          {stage !== "idle" && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 text-sm">
              {preview && <img src={preview} alt="Foto enviada" className="h-40 w-40 rounded-md object-contain" />}
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p>{stage === "shape" ? "Gerando o modelo 3D da foto" : "Pintando a textura da foto"} · {elapsed}s</p>
            </div>
          )}
          {opening && stage === "idle" && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 text-sm">
              <Loader2 className="h-6 w-6 animate-spin text-primary" /><p>{opening}</p>
            </div>
          )}
          {!model && stage === "idle" && <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">Nenhum modelo aberto. Crie um na aba Criar ou abra um em Modelos.</div>}
        </div>
        {model && (
          <>
            <p className="text-xs text-muted-foreground">{model.textured ? "Com textura" : "Sem textura"} · {model.info}{lightInfo ? ` · ${lightInfo}` : ""}</p>
            {!model.textured && model.id && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3">
                {preview && <img src={preview} alt="Foto usada" className="h-12 w-12 rounded object-cover" />}
                <p className="flex-1 text-sm">Aplicar a textura usando a mesma foto deste modelo.</p>
                <Button disabled={stage !== "idle"} onClick={() => run("texture")}>
                  {stage === "texture" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paintbrush className="h-4 w-4" />} Aplicar textura
                </Button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={downloadZip} disabled={!!busyFmt}>
                {busyFmt === "zip" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Package className="h-4 w-4" />} {zipStep ? `ZIP: ${zipStep}…` : "ZIP com todos"}
              </Button>
              {FORMATS.map((f) => (
                <Button key={f.id} size="sm" variant="outline" onClick={() => download(f.id)} disabled={!!busyFmt}>
                  {busyFmt === f.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} {f.label}
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={() => { setModel(null); objRef.current = null; }}><RotateCcw className="h-4 w-4" /> Limpar</Button>
            </div>
            <p className="text-xs text-muted-foreground">STL é o formato da impressora 3D. FBX não tem conversor gratuito no navegador: abra o GLB no Blender e exporte em FBX.</p>
          </>
        )}
      </div>
    </div>
  );
}
