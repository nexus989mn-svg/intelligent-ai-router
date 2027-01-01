// Nexus 3D — foto → modelo 3D → textura da foto, com visualização e exportação em vários formatos.
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Box,
  Upload,
  Loader2,
  Paintbrush,
  Download,
  Package,
  RotateCcw,
  Trash2,
  Send,
  Bot,
  FolderOpen,
  SlidersHorizontal,
  Eye,
  Cpu,
  CheckCircle2,
  Clock,
  XCircle,
  ImageIcon,
  RotateCw,
  Save,
  UserRound,
  Bone,
} from "lucide-react";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import { zip as zipAsync } from "fflate";

// Compacta fora da thread principal (antes o ZIP travava a tela ao compactar).
function zipInWorker(entries: Record<string, Uint8Array>): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    zipAsync(entries, { level: 0 }, (err, out) => (err ? reject(err) : resolve(out))),
  );
}
import { Button } from "@/components/ui/button";
import {
  mesh3dGenerate,
  mesh3dEnqueue,
  mesh3dStatus,
  mesh3dList,
  mesh3dDelete,
  mesh3dAssistant,
  mesh3dPrepare,
  mesh3dSavePreview,
  mesh3dReview,
  mesh3dEngines,
  mesh3dSavePainted,
  mesh3dViews,
} from "@/lib/nexus/mesh3d.functions";
import { bakeMultiView, type View as BakeView, type ViewSide } from "@/lib/nexus/mesh3d/multiview-bake";
import { unwrapCharts } from "@/lib/nexus/mesh3d/unwrap";
import { CharacterCreator } from "@/components/nexus/CharacterCreator";
import { characterSave } from "@/lib/nexus/character.functions";
import { CLIP_PT } from "@/lib/nexus/mesh3d/rig-three";
import {
  guessSide,
  objectBoxInImage,
  projectUV,
  SIDE_LABEL,
  type PaintSide,
} from "@/lib/nexus/mesh3d/photo-paint";
import { useQuery, useQueryClient } from "@tanstack/react-query";

type Stage = "idle" | "prepare" | "shape" | "texture";
// fresh = número da tentativa de um modelo recém-gerado (passa pelo revisor); hasPreview = já tem prévia 3D salva.
type Model = {
  id?: string;
  bytes: Uint8Array;
  name: string;
  textured: boolean;
  info: string;
  fresh?: number;
  hasPreview?: boolean;
  // V61: personagem com esqueleto e movimentos
  animado?: boolean;
  photo?: { mime: string; base64: string } | null;
  parentId?: string;
};
type Review = { score: number; faithful: boolean; issues: string[] };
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
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const FACE_BUDGET = 180_000;

// Deixa malhas enormes (1M+ faces) leves para abrir no celular sem travar.
async function lighten(obj: any, budget = FACE_BUDGET): Promise<{ before: number; after: number }> {
  const FACE_BUDGET = budget;
  const THREE = await import("three");
  const { MeshoptSimplifier } = await import("meshoptimizer");
  await MeshoptSimplifier.ready;
  const meshes: any[] = [];
  obj.traverse((c: any) => {
    if (c.isMesh && c.geometry?.attributes?.position) meshes.push(c);
  });
  const faces = (g: any) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const before = meshes.reduce((n, m) => n + faces(m.geometry), 0);
  if (before <= FACE_BUDGET) return { before, after: before };
  let after = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.attributes.position;
    const positions = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      positions[i * 3] = pos.getX(i);
      positions[i * 3 + 1] = pos.getY(i);
      positions[i * 3 + 2] = pos.getZ(i);
    }
    const textured = !!(m.material?.map && g.attributes.uv);
    let indices: Uint32Array;
    if (g.index) indices = new Uint32Array(g.index.array);
    else if (textured) indices = Uint32Array.from({ length: pos.count }, (_, i) => i);
    else indices = MeshoptSimplifier.generatePositionRemap(positions, 3);
    const target = Math.max(300, Math.floor((faces(g) / before) * FACE_BUDGET) * 3);
    // Com textura, preserva as costuras do mapa (LockBorder) para a imagem não escorregar.
    const [simp] = MeshoptSimplifier.simplify(
      indices,
      positions,
      3,
      target,
      0.02,
      textured ? ["LockBorder"] : [],
    );
    const map = new Int32Array(pos.count).fill(-1);
    let n = 0;
    for (let i = 0; i < simp.length; i++) {
      const v = simp[i]!;
      if (map[v] === -1) map[v] = n++;
    }
    const ng = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries<any>(g.attributes)) {
      const size = attr.itemSize,
        out = new Float32Array(n * size);
      for (let v = 0; v < pos.count; v++) {
        const k = map[v]!;
        if (k < 0) continue;
        for (let c = 0; c < size; c++) out[k * size + c] = attr.getComponent(v, c);
      }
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
      obj.traverse((c: any) => {
        if (c.isMesh)
          c.material = new THREE.MeshStandardMaterial({
            color: 0xdddddd,
            roughness: 0.7,
            side: THREE.DoubleSide,
          });
      });
      return obj;
    }
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const g = await new GLTFLoader().loadAsync(url);
    g.scene.traverse((c: any) => {
      if (c.isMesh && c.material) c.material.side = THREE.DoubleSide;
    });
    // V61: movimentos que vierem no arquivo (personagem com esqueleto)
    g.scene.userData.clips = g.animations ?? [];
    return g.scene;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function exportAs(obj: any, fmt: Fmt, base: string): Promise<{ name: string; data: Blob }[]> {
  if (fmt === "glb" || fmt === "gltf") {
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const res = await new GLTFExporter().parseAsync(obj, { binary: fmt === "glb" });
    return [
      {
        name: `${base}.${fmt}`,
        data:
          fmt === "glb"
            ? new Blob([res as ArrayBuffer], { type: "model/gltf-binary" })
            : new Blob([JSON.stringify(res)], { type: "model/gltf+json" }),
      },
    ];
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
    return [
      { name: `${base}.stl`, data: new Blob([dv.buffer as ArrayBuffer], { type: "model/stl" }) },
    ];
  }
  if (fmt === "ply") {
    const { PLYExporter } = await import("three/examples/jsm/exporters/PLYExporter.js");
    const buf = await new Promise<ArrayBuffer>((r) =>
      new PLYExporter().parse(obj, (d: any) => r(d), { binary: true }),
    );
    return [{ name: `${base}.ply`, data: new Blob([buf], { type: "application/octet-stream" }) }];
  }
  const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
  const u8 = await new USDZExporter().parseAsync(obj);
  return [
    {
      name: `${base}.usdz`,
      data: new Blob([u8 as Uint8Array<ArrayBuffer>], { type: "model/vnd.usdz+zip" }),
    },
  ];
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
    const pos = g.attributes.position,
      uv = g.attributes.uv;
    const lines: string[] = new Array(pos.count * (uv ? 2 : 1));
    let k = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      lines[k++] = `v ${v.x.toFixed(5)} ${v.y.toFixed(5)} ${v.z.toFixed(5)}`;
    }
    if (uv)
      for (let i = 0; i < uv.count; i++)
        lines[k++] = `vt ${uv.getX(i).toFixed(5)} ${uv.getY(i).toFixed(5)}`;
    parts.push(lines.join("\n"));
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const f: string[] = new Array(n / 3);
    for (let i = 0, j = 0; i < n; i += 3, j++) {
      const a = (idx ? idx.getX(i) : i) + 1 + vOff,
        b = (idx ? idx.getX(i + 1) : i + 1) + 1 + vOff,
        c = (idx ? idx.getX(i + 2) : i + 2) + 1 + vOff;
      f[j] = uv ? `f ${a}/${a} ${b}/${b} ${c}/${c}` : `f ${a} ${b} ${c}`;
    }
    parts.push(f.join("\n"));
    vOff += pos.count;
  });
  return parts.join("\n") + "\n";
}

async function textureBlob(obj: any): Promise<Blob | null> {
  let img: any = null;
  obj.traverse((c: any) => {
    if (!img && c.isMesh && c.material?.map?.image) img = c.material.map.image;
  });
  if (!img) return null;
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return new Promise((r) => c.toBlob((b) => r(b), "image/png"));
}

async function blobToU8(b: Blob) {
  return new Uint8Array(await b.arrayBuffer());
}
function bytesToB64(u8: Uint8Array) {
  let bin = "";
  for (let i = 0; i < u8.length; i += 0x8000)
    bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Cópia leve (≈15 mil faces, textura 512) para a aba Modelos girar em 3D e para o revisor.
async function makePreview(obj: any): Promise<{ copy: any; glb: Uint8Array }> {
  const THREE = await import("three");
  const copy = obj.clone(true);
  copy.traverse((c: any) => {
    if (!c.isMesh) return;
    c.geometry = c.geometry.clone();
    const mat = c.material?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0xdddddd });
    for (const k of ["normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"])
      if (k in mat) mat[k] = null;
    const img = c.material?.map?.image;
    if (img?.width) {
      const sc = Math.min(1, 512 / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.width * sc));
      cv.height = Math.max(1, Math.round(img.height * sc));
      cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
      const t = new THREE.CanvasTexture(cv);
      t.flipY = c.material.map.flipY;
      t.colorSpace = c.material.map.colorSpace;
      mat.map = t;
    }
    c.material = mat;
  });
  await lighten(copy, 15_000);
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const res = await new GLTFExporter().parseAsync(copy, { binary: true });
  return { copy, glb: new Uint8Array(res as ArrayBuffer) };
}

// Textura pela foto (sem GPU): projeta a foto do objeto sobre o modelo, no próprio aparelho.
async function paintWithPhoto(
  model: Model,
  photoUrl: string,
  side?: PaintSide,
): Promise<{ glb: Uint8Array; side: PaintSide }> {
  const THREE = await import("three");
  const res = await fetch(photoUrl);
  if (!res.ok) throw new Error(`foto ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const scale = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * scale));
  cv.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const imgBox = objectBoxInImage(
    ctx.getImageData(0, 0, cv.width, cv.height).data,
    cv.width,
    cv.height,
  );
  const obj = await loadObject(model);
  await lighten(obj);
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj);
  const box = {
    min: b.min.toArray() as [number, number, number],
    max: b.max.toArray() as [number, number, number],
  };
  const photoAspect = (imgBox.w * cv.width) / Math.max(1, imgBox.h * cv.height);
  const useSide = side ?? guessSide(box, photoAspect);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.85,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const v = new THREE.Vector3();
  obj.traverse((c: any) => {
    if (!c.isMesh || !c.geometry?.attributes?.position) return;
    const pos = c.geometry.attributes.position;
    const world = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(c.matrixWorld);
      world[i * 3] = v.x;
      world[i * 3 + 1] = v.y;
      world[i * 3 + 2] = v.z;
    }
    c.geometry.setAttribute(
      "uv",
      new THREE.BufferAttribute(projectUV(world, box, useSide, imgBox), 2),
    );
    c.material = mat;
  });
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const out = await new GLTFExporter().parseAsync(obj, { binary: true });
  return { glb: new Uint8Array(out as ArrayBuffer), side: useSide };
}

// V59.9 — textura de várias vistas (sem GPU): frente = foto real; costas e laterais = vistas geradas grátis.
async function imageView(src: string | Blob, side: ViewSide, weight: number): Promise<BakeView> {
  const blob = typeof src === "string" ? await (await fetch(src)).blob() : src;
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1536 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * scale));
  cv.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const rgba = ctx.getImageData(0, 0, cv.width, cv.height).data;
  return { side, rgba: rgba as unknown as Uint8ClampedArray, w: cv.width, h: cv.height, box: objectBoxInImage(rgba as unknown as Uint8ClampedArray, cv.width, cv.height), weight };
}

async function paintMultiView(model: Model, frontUrl: string, extra: { side: 1 | 2 | 3; mime: string; base64: string }[]) {
  const THREE = await import("three");
  const { mergeGeometries } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
  const obj = await loadObject(model);
  await lighten(obj);
  obj.updateMatrixWorld(true);
  // junta todas as partes num só objeto, no espaço do mundo (a pintura vê o objeto inteiro)
  const geos: any[] = [];
  obj.traverse((c: any) => {
    if (!c.isMesh || !c.geometry?.attributes?.position) return;
    const g = c.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k);
    g.applyMatrix4(c.matrixWorld);
    geos.push(g.index ? g : g);
  });
  if (!geos.length) throw new Error("modelo sem malha");
  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  const views: BakeView[] = [await imageView(frontUrl, 0, 1.6)];
  for (const v of extra) {
    const bin = atob(v.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    views.push(await imageView(new Blob([bytes], { type: v.mime }), v.side, 1));
  }
  // V61 — cada parte (cabelo, rosto, roupa) ganha seu pedaço da textura: nada pinta por cima de nada
  const U = unwrapCharts(merged.attributes.position.array as Float32Array, merged.index ? Uint32Array.from(merged.index.array as ArrayLike<number>) : null, { size: 2048, padding: 4 });
  const out = bakeMultiView({ positions: U.positions, indices: U.indices, views, uvs: U.uvs, size: 2048 });
  const cv = document.createElement("canvas");
  cv.width = out.aw;
  cv.height = out.ah;
  cv.getContext("2d")!.putImageData(new ImageData(out.atlas as any, out.aw, out.ah), 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(out.positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(out.normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(out.uvs, 2));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0 }));
  const group = new THREE.Group();
  group.add(mesh);
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const glb = await new GLTFExporter().parseAsync(group, { binary: true });
  return { glb: new Uint8Array(glb as ArrayBuffer), coverage: out.coverage, used: views.length };
}

// 4 vistas (frente, direita, costas, esquerda) numa imagem 2×2 para o agente revisor.
async function renderViews(obj: any): Promise<string> {
  const THREE = await import("three");
  const S = 384;
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(S, S);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf0f0f0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.4));
  const dl = new THREE.DirectionalLight(0xffffff, 1.4);
  dl.position.set(3, 5, 4);
  scene.add(dl);
  const o = obj.clone(true);
  const box = new THREE.Box3().setFromObject(o);
  o.position.sub(box.getCenter(new THREE.Vector3()));
  scene.add(o);
  const d = (box.getSize(new THREE.Vector3()).length() || 1) * 1.3;
  const cam = new THREE.PerspectiveCamera(40, 1, d / 100, d * 100);
  const out = document.createElement("canvas");
  out.width = S * 2;
  out.height = S * 2;
  const ctx = out.getContext("2d")!;
  [0, 90, 180, 270].forEach((deg, i) => {
    const a = (deg * Math.PI) / 180;
    cam.position.set(Math.sin(a) * d, d * 0.25, Math.cos(a) * d);
    cam.lookAt(0, 0, 0);
    r.render(scene, cam);
    ctx.drawImage(r.domElement, (i % 2) * S, Math.floor(i / 2) * S);
  });
  r.dispose();
  r.forceContextLoss();
  return out.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
}

// Fila de criação de prévias para modelos antigos: um por vez, para não pesar o celular.
let previewChain: Promise<unknown> = Promise.resolve();

function ModelThumb({
  id,
  previewUrl,
  url,
  fileName,
  onSave,
}: {
  id: string;
  previewUrl: string;
  url: string;
  fileName: string;
  onSave: (id: string, glb: Uint8Array) => Promise<unknown>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState<"wait" | "ok" | "fail">("wait");
  useEffect(() => {
    if (!el.current) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), {
      rootMargin: "100px",
    });
    io.observe(el.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !el.current) return;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      let obj: any;
      if (previewUrl) {
        const res = await fetch(previewUrl);
        if (!res.ok) throw new Error(String(res.status));
        obj = await loadObject({
          bytes: new Uint8Array(await res.arrayBuffer()),
          name: "preview.glb",
          textured: true,
          info: "",
        });
      } else {
        obj = await (previewChain = previewChain
          .catch(() => {})
          .then(async () => {
            if (disposed) return null;
            const res = await fetch(url);
            if (!res.ok) throw new Error(String(res.status));
            const full = await loadObject({
              bytes: new Uint8Array(await res.arrayBuffer()),
              name: fileName,
              textured: true,
              info: "",
            });
            const p = await makePreview(full);
            onSave(id, p.glb).catch(() => {});
            return p.copy;
          }));
      }
      if (disposed || !obj || !el.current) return;
      const host = el.current;
      const W = host.clientWidth || 200;
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      r.setSize(W, W);
      host.querySelector("canvas")?.remove();
      host.appendChild(r.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
      const dl = new THREE.DirectionalLight(0xffffff, 1.4);
      dl.position.set(3, 5, 4);
      scene.add(dl);
      const box = new THREE.Box3().setFromObject(obj);
      obj.position.sub(box.getCenter(new THREE.Vector3()));
      const pivot = new THREE.Group();
      pivot.add(obj);
      scene.add(pivot);
      const d = (box.getSize(new THREE.Vector3()).length() || 1) * 1.25;
      const cam = new THREE.PerspectiveCamera(40, 1, d / 100, d * 100);
      cam.position.set(0, d * 0.3, d);
      cam.lookAt(0, 0, 0);
      setState("ok");
      let raf = 0;
      const loop = () => {
        pivot.rotation.y += 0.01;
        r.render(scene, cam);
        raf = requestAnimationFrame(loop);
      };
      loop();
      cleanup = () => {
        cancelAnimationFrame(raf);
        r.dispose();
        r.forceContextLoss();
        r.domElement.remove();
      };
    })().catch(() => {
      if (!disposed) setState("fail");
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [visible, previewUrl, url]);
  return (
    <div
      ref={el}
      className="relative aspect-square w-full overflow-hidden rounded-md bg-muted/30 [&>canvas]:h-full! [&>canvas]:w-full!"
    >
      {state !== "ok" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
          {state === "wait" ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" /> Preparando prévia 3D…
            </>
          ) : (
            <>
              <Box className="h-5 w-5" /> Prévia 3D indisponível
            </>
          )}
        </div>
      )}
    </div>
  );
}

type View = "criar" | "personagem" | "ver" | "modelos";
const STAGE_TEXT: Record<Stage, string> = {
  idle: "",
  prepare: "Analisando a foto e preparando o objeto",
  shape: "Gerando o modelo 3D com textura (≈1–3 min)",
  texture: "Aplicando a textura da foto (≈1–3 min)",
};

export function Mesh3DPanel() {
  const [tab, setTab] = useState<View>("criar");
  const [model, setModel] = useState<Model | null>(null);
  const [incoming, setIncoming] = useState<{ file: File; n: number } | null>(null);
  return (
    <div className="space-y-4">
      <div className="nx-glass flex flex-wrap items-center gap-4 p-4">
        <NexoMascot size={56} state="idle" />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
            <Box className="h-5 w-5 text-primary" /> Gerador 3D
          </h2>
          <p className="text-sm text-muted-foreground">
            Foto → modelo 3D com textura (TRELLIS.2 + Hunyuan3D). Se a GPU estiver ocupada, a fila
            espera e tenta de novo sozinha.
          </p>
        </div>
      </div>
      <div className="sticky top-0 z-10 grid grid-cols-4 gap-1 rounded-xl border border-border bg-card/90 p-1 backdrop-blur md:max-w-lg">
        {(
          [
            ["criar", "Criar", Box],
            ["personagem", "Personagem", UserRound],
            ["ver", "Visualizador", Eye],
            ["modelos", "Meus modelos", FolderOpen],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs sm:text-sm ${tab === id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>
      <Generator model={model} setModel={setModel} view={tab} setView={setTab} incoming={incoming} />
      {tab === "modelos" && (
        <SavedModels
          onOpen={(m) => {
            setModel(m);
            setTab("ver");
          }}
        />
      )}
      {tab === "personagem" && (
        <CharacterCreator
          onFiel={(f) => setIncoming({ file: f, n: Date.now() })}
          onReady={(c) => {
            setModel({ bytes: c.bytes, name: c.name, textured: true, info: c.info, animado: true, photo: c.photo, fresh: 0 });
            setTab("ver");
          }}
        />
      )}
      {tab === "criar" && <EnginesCard />}
    </div>
  );
}

function EnginesCard() {
  const fn = useServerFn(mesh3dEngines);
  const q = useQuery({ queryKey: ["mesh3d-engines"], queryFn: () => fn() });
  const d: any = q.data;
  return (
    <div className="nx-glass p-4 text-xs">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Cpu className="h-4 w-4 text-primary" /> Motores 3D
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div>
          <p className="nx-eyebrow">Motores ativos</p>
          <ul className="mt-1.5 space-y-1">
            {(d?.free ?? ["TRELLIS.2", "Hunyuan3D"]).map((e: string) => (
              <li key={e} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[oklch(0.78_0.16_145)]" />
                {e}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-muted-foreground">
            Chaves Hugging Face cadastradas:{" "}
            <strong className="text-foreground">{d?.hfKeys ?? "…"}</strong>. Cada chave tem sua cota
            diária de GPU — quanto mais chaves, menos espera.
          </p>
        </div>
        <div>
          <p className="nx-eyebrow">Motores extras (opcional)</p>
          <ul className="mt-1.5 space-y-1">
            {(["meshy", "tripo"] as const).map((e) => {
              const active = d?.extra?.active === e;
              return (
                <li key={e} className="flex items-center gap-1.5">
                  {active ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[oklch(0.78_0.16_145)]" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  {e === "meshy" ? "Meshy" : "Tripo"} ·{" "}
                  {active
                    ? "ligado (reserva)"
                    : d?.extra?.keys?.[e]
                      ? "chave configurada, desligado"
                      : "desligado"}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-muted-foreground">
            Para ligar: nos Secrets do Lovable crie{" "}
            <code className="text-primary">MESH3D_EXTRA_ENGINE</code> = <code>meshy</code> ou{" "}
            <code>tripo</code> e a chave (<code>MESHY_API_KEY</code> ou <code>TRIPO_API_KEY</code>).
            Ele só entra quando os motores ativos falham.
          </p>
        </div>
      </div>
    </div>
  );
}

function SavedModels({ onOpen }: { onOpen: (m: Model) => void }) {
  const list = useServerFn(mesh3dList);
  const del = useServerFn(mesh3dDelete);
  const savePreview = useServerFn(mesh3dSavePreview);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mesh3d-list"], queryFn: () => list() });
  const onSave = (id: string, glb: Uint8Array) =>
    savePreview({ data: { id, glbBase64: bytesToB64(glb) } });
  const [opening, setOpening] = useState<string | null>(null);
  if (q.isLoading)
    return (
      <p className="text-sm text-muted-foreground">
        <Loader2 className="inline h-4 w-4 animate-spin" /> Carregando…
      </p>
    );
  if (q.error)
    return <p className="text-sm text-destructive">Erro: {String((q.error as any).message)}</p>;
  const rows = q.data ?? [];
  if (!rows.length)
    return <p className="text-sm text-muted-foreground">Nenhum modelo gerado ainda.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {rows.map((r: any) => (
        <div key={r.id} className="space-y-2 nx-glass p-3">
          <ModelThumb
            id={r.id}
            previewUrl={r.previewUrl}
            url={r.url}
            fileName={r.file_name}
            onSave={onSave}
          />
          <p className="text-sm font-medium">{r.name}</p>
          <p className="text-xs text-muted-foreground">
            {r.textured ? "Com textura" : "Sem textura"} · {r.engine} ·{" "}
            {r.faces?.toLocaleString("pt-BR") ?? "?"} faces ·{" "}
            {new Date(r.created_at).toLocaleString("pt-BR")}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={opening === r.id}
              onClick={async () => {
                setOpening(r.id);
                try {
                  const res = await fetch(r.url);
                  if (!res.ok) throw new Error(`HTTP ${res.status}`);
                  onOpen({
                    id: r.id,
                    bytes: new Uint8Array(await res.arrayBuffer()),
                    name: r.file_name,
                    textured: r.textured,
                    info: `${r.engine} · ${r.faces?.toLocaleString("pt-BR") ?? "?"} faces${r.settings?.review ? ` · revisão ${r.settings.review.score}/10` : ""}`,
                    hasPreview: !!r.previewUrl,
                  });
                } catch (e: any) {
                  toast.error(`Não abriu: ${e.message}`);
                } finally {
                  setOpening(null);
                }
              }}
            >
              {opening === r.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderOpen className="h-4 w-4" />
              )}{" "}
              Abrir
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Apagar modelo"
              onClick={async () => {
                await del({ data: { id: r.id } });
                qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Generator({
  model,
  setModel,
  view,
  setView,
  incoming,
}: {
  model: Model | null;
  setModel: (m: Model | null) => void;
  view: View;
  setView: (v: View) => void;
  // V61.2: foto vinda da aba Personagem (cópia fiel): começa sozinho
  incoming?: { file: File; n: number } | null;
}) {
  const gen = useServerFn(mesh3dGenerate);
  const enqueue = useServerFn(mesh3dEnqueue);
  const status = useServerFn(mesh3dStatus);
  const ask = useServerFn(mesh3dAssistant);
  const prepare = useServerFn(mesh3dPrepare);
  const views = useServerFn(mesh3dViews);
  const savePreview = useServerFn(mesh3dSavePreview);
  const reviewFn = useServerFn(mesh3dReview);
  const savePainted = useServerFn(mesh3dSavePainted);
  const qc = useQueryClient();
  // Rascunho da textura pela foto: mostra antes de salvar, com opção de girar o lado da foto.
  const [paint, setPaint] = useState<{ from: Model; side: PaintSide; glb: Uint8Array } | null>(
    null,
  );
  const [painting, setPainting] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [prepNotes, setPrepNotes] = useState<string[]>([]);
  const prepRef = useRef<{ imagePath: string; enginePath: string; label: string; kind?: "character" | "creature" | "object"; must?: string[]; style?: string } | null>(null);
  const firstRef = useRef<{ model: Model; review: Review } | null>(null);
  // Quando a cota de GPU apertou na última hora, o revisor não gera de novo sozinho:
  // a cota que sobrou fica para a textura.
  const quotaTightRef = useRef(0);
  const processed = useRef(new Set<string>());
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [busyFmt, setBusyFmt] = useState<string | null>(null);
  const [zipStep, setZipStep] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [settings, setSettings] = useState<Settings>({
    steps: 40,
    octree: 384,
    removeBackground: true,
  });
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [lightInfo, setLightInfo] = useState<string | null>(null);
  // Fila com espera: quando a GPU gratuita está ocupada, espera e tenta de novo sozinha.
  const [queueInfo, setQueueInfo] = useState<{
    attempt: number;
    max: number;
    waitLeft: number;
    reason: string;
  } | null>(null);
  const cancelRef = useRef(false);
  const mount = useRef<HTMLDivElement>(null);
  const mixerRef = useRef<{ mixer: any; clips: any[] } | null>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [clipSel, setClipSel] = useState("");
  const [rigging, setRigging] = useState(false);
  const saveChar = useServerFn(characterSave);
  function playClip(name: string) {
    const m = mixerRef.current;
    if (!m) return;
    const c = m.clips.find((x: any) => x.name === name);
    if (!c) return;
    m.mixer.stopAllAction();
    m.mixer.clipAction(c).reset().play();
    setClipSel(name);
  }
  async function rigCurrent() {
    if (!model) return;
    setRigging(true);
    try {
      toast.message("Montando o esqueleto e transferindo os movimentos de captura real…");
      const { rigAndAnimate } = await import("@/lib/nexus/mesh3d/rig-three");
      const obj = await loadObject(model);
      const r = await rigAndAnimate(obj);
      if (r.notes.length) toast.message(r.notes.join(" · "));
      setModel({ ...model, id: undefined, parentId: model.id ?? model.parentId, bytes: r.glb, name: `${model.name.replace(/\.(glb|obj)$/i, "")} (com esqueleto)`, textured: true, animado: true, info: `esqueleto automático · ${r.clips} movimentos de captura real · funciona melhor com personagem de braços abertos (pose T)`, fresh: 0 });
    } catch (e: any) {
      toast.error(`Não deu para montar o esqueleto: ${String(e?.message ?? e).slice(0, 160)}`);
    } finally {
      setRigging(false);
    }
  }
  async function saveAnimated() {
    if (!model?.animado || model.id) return;
    setRigging(true);
    try {
      const r = await saveChar({ data: { name: model.name.slice(0, 120), glbBase64: bytesToB64(model.bytes), engine: model.parentId ? "esqueleto-movimentos" : "personagem-partes", parentId: model.parentId ?? null, photo: model.photo ?? null, info: { info: model.info } } });
      setModel({ ...model, id: r.id });
      await qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
      toast.success("Personagem salvo em Meus modelos.");
    } catch (e: any) {
      toast.error(`Não deu para salvar: ${String(e?.message ?? e).slice(0, 160)}`);
    } finally {
      setRigging(false);
    }
  }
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
      const animated = (obj.userData?.clips?.length ?? 0) > 0;
      setOpening(animated ? "Preparando os movimentos…" : "Deixando o modelo leve para o celular…");
      await new Promise((r) => setTimeout(r, 30));
      // personagem com esqueleto não é simplificado (a simplificação quebraria a pele)
      const lw = animated ? { before: 0, after: 0 } : await lighten(obj);
      setOpening(null);
      if (lw.after < lw.before)
        setLightInfo(
          `${lw.before.toLocaleString("pt-BR")} → ${lw.after.toLocaleString("pt-BR")} faces (versão leve)`,
        );
      else setLightInfo(null);
      if (disposed || !mount.current) return;
      objRef.current = obj;
      const el = mount.current;
      const w = el.clientWidth,
        h = el.clientHeight;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h);
      el.innerHTML = "";
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
      const dl = new THREE.DirectionalLight(0xffffff, 1.6);
      dl.position.set(3, 5, 4);
      scene.add(dl);
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3()).length() || 1;
      obj.position.sub(box.getCenter(new THREE.Vector3()));
      scene.add(obj);
      const cam = new THREE.PerspectiveCamera(40, w / h, size / 100, size * 100);
      cam.position.set(0, size * 0.3, size * 1.6);
      const ctl = new OrbitControls(cam, renderer.domElement);
      ctl.enableDamping = true;
      ctl.autoRotate = !animated;
      ctl.autoRotateSpeed = 1.2;
      // V61: toca os movimentos do personagem
      const clipsAll: any[] = obj.userData?.clips ?? [];
      const mixer = clipsAll.length ? new THREE.AnimationMixer(obj) : null;
      mixerRef.current = mixer ? { mixer, clips: clipsAll } : null;
      setClips(clipsAll.map((c: any) => c.name));
      if (mixer) {
        const first = clipsAll.find((c: any) => c.name === "Idle") ?? clipsAll[0];
        mixer.clipAction(first).play();
        setClipSel(first.name);
      }
      const clock = new THREE.Clock();
      let raf = 0;
      const loop = () => {
        mixer?.update(clock.getDelta());
        ctl.update();
        renderer.render(scene, cam);
        raf = requestAnimationFrame(loop);
      };
      loop();
      // V61.3: barreira de modelo achatado (uma folha, um plano): gera de novo sozinha; no fim fica com o mais encorpado
      {
        const d = box.getSize(new THREE.Vector3()).toArray().sort((x, y) => x - y);
        const thick = d[2]! > 0 ? d[0]! / d[2]! : 1;
        if (model.fresh && model.id && !animated && !processed.current.has(model.id)) {
          const best = bestRef.current;
          if (!best || thick > best.thick) bestRef.current = { thick, model: { ...model, fresh: 0 } };
          if (thick < 0.06 && model.fresh < 5) {
            processed.current.add(model.id);
            toast.message(`Saiu achatado (${Math.round(thick * 100)}% de espessura). Gerando de novo sozinha (tentativa ${model.fresh + 1} de 5)…`);
            void run("shape", settings, model.fresh + 1);
          } else if (thick < 0.06 && bestRef.current && bestRef.current.model.id !== model.id) {
            toast.message("Fiquei com a tentativa mais encorpada de todas.");
            const b = bestRef.current.model;
            bestRef.current = null;
            setModel(b);
          } else if (thick >= 0.06) bestRef.current = null;
          if (thick >= 0.06 || model.fresh >= 5) {
            toast.success(model.textured ? "Modelo 3D com textura pronto e salvo." : "Modelo 3D pronto e salvo (sem textura — toque em Aplicar textura).");
            if (prepRef.current?.kind === "character")
              toast.message("É um personagem: toque em “Esqueleto + movimentos” para ele andar, correr e atacar.");
          }
        }
      }
      if (model.id && !animated && !processed.current.has(model.id)) {
        processed.current.add(model.id);
        postProcess(model, obj).catch((e) => console.warn("[3d-post]", e?.message ?? e));
      }
      const onResize = () => {
        const W = el.clientWidth,
          H = el.clientHeight;
        renderer.setSize(W, H);
        cam.aspect = W / H;
        cam.updateProjectionMatrix();
      };
      window.addEventListener("resize", onResize);
      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        ctl.dispose();
        renderer.dispose();
      };
    })().catch((e) => {
      setOpening(null);
      toast.error(`Falha ao abrir o modelo: ${e?.message ?? e}`);
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [model, view]);

  function pick(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type))
      return toast.error("Envie uma foto PNG, JPG ou WEBP.");
    if (f.size > 10 * 1024 * 1024) return toast.error("Foto acima de 10 MB.");
    setFile(f);
    setModel(null);
    objRef.current = null;
    prepRef.current = null;
    firstRef.current = null;
    setReview(null);
    setPrepNotes([]);
    setPreview(URL.createObjectURL(f));
  }

  // V61.2: foto vinda da aba Personagem (cópia fiel): carrega e começa sozinho
  const pendingFiel = useRef(false);
  const bestRef = useRef<{ thick: number; model: Model } | null>(null);
  useEffect(() => {
    if (!incoming) return;
    pendingFiel.current = true;
    pick(incoming.file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.n]);
  useEffect(() => {
    if (!pendingFiel.current || !file || file !== incoming?.file || stage !== "idle") return;
    pendingFiel.current = false;
    void run("shape");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  // Revisor: salva a prévia 3D leve e compara 4 vistas com a foto; se ficar deformado, gera de novo (no máx. 2 tentativas).
  async function postProcess(m: Model, obj: any) {
    if (!m.id) return;
    const needPreview = !m.hasPreview;
    if (!needPreview && !m.fresh) return;
    const { copy, glb } = await makePreview(obj);
    if (needPreview)
      savePreview({ data: { id: m.id, glbBase64: bytesToB64(glb) } })
        .then(() => qc.invalidateQueries({ queryKey: ["mesh3d-list"] }))
        .catch(() => {});
    if (!m.fresh) return;
    setReviewing(true);
    try {
      const r = await reviewFn({ data: { id: m.id, viewsBase64: await renderViews(copy) } });
      if (!r.ok) return;
      const rv: Review = { score: r.score, faithful: r.faithful, issues: r.issues };
      setReview(rv);
      const quotaTight = Date.now() - quotaTightRef.current < 60 * 60_000;
      if (m.fresh === 1 && !rv.faithful && file && (quotaTight || rv.score >= 6)) {
        toast.message(
          quotaTight
            ? `Revisor deu ${rv.score}/10. A cota de GPU está no fim, então não gerei de novo para guardar a cota da textura.`
            : `Revisor deu ${rv.score}/10: só detalhes pequenos, mantive este para não gastar cota.`,
        );
      } else if (m.fresh === 1 && !rv.faithful && file) {
        firstRef.current = {
          model: {
            id: m.id,
            bytes: m.bytes,
            name: m.name,
            textured: m.textured,
            info: m.info,
            hasPreview: true,
          },
          review: rv,
        };
        toast.message(`Revisor deu ${rv.score}/10 — gerando de novo para corrigir.`);
        void run("shape", settings, 2);
      } else if (m.fresh === 2 && firstRef.current) {
        const first = firstRef.current;
        firstRef.current = null;
        if (first.review.score > rv.score) {
          toast.message("A primeira versão ficou mais fiel; ela foi mantida.");
          setModel(first.model);
          setReview(first.review);
        }
      }
    } finally {
      setReviewing(false);
    }
  }

  function photoUrlFor(id?: string) {
    const rows = (qc.getQueryData(["mesh3d-list"]) as any[] | undefined) ?? [];
    const r = rows.find((x) => x.id === id);
    return (r?.engineUrl || r?.imageUrl || "") as string;
  }

  async function paintPhoto(side?: PaintSide) {
    const from = paint?.from ?? model;
    if (!from?.id) return toast.error("Abra um modelo salvo primeiro.");
    let url = photoUrlFor(from.id);
    if (!url) {
      await qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
      await qc.refetchQueries({ queryKey: ["mesh3d-list"] });
      url = photoUrlFor(from.id);
    }
    if (!url) return toast.error("Não achei a foto deste modelo.");
    setPainting(true);
    try {
      // V59.9: primeiro a textura de várias vistas (cada lado com a foto daquele lado); se as vistas grátis
      // não vierem, cai na pintura simples pela foto da frente
      if (side === undefined) {
        try {
          toast.message("Gerando as vistas de costas e laterais (IA grátis) para pintar cada lado com a cor certa…");
          const v = await views({ data: { modelId: from.id } });
          if (v.views.length) {
            const m = await paintMultiView(from, url, v.views);
            setPaint({ from, side: 0, glb: m.glb });
            setModel({ ...from, id: undefined, bytes: m.glb, name: "textura-vistas.glb", textured: true, info: `textura de ${m.used} vistas · ${Math.round(m.coverage * 100)}% pintado direto pelas fotos (rascunho)`, fresh: 0 });
            return;
          }
          toast.message(`Sem vistas grátis agora (${(v.errors[0] ?? "fila cheia").slice(0, 80)}); pinto pela foto da frente.`);
        } catch (e: any) {
          toast.message(`Vistas grátis indisponíveis (${String(e?.message ?? e).slice(0, 80)}); pinto pela foto da frente.`);
        }
      }
      const r = await paintWithPhoto(from, url, side);
      setPaint({ from, side: r.side, glb: r.glb });
      setModel({
        ...from,
        id: undefined,
        bytes: r.glb,
        name: "textura-foto.glb",
        textured: true,
        info: `textura pela foto · foto aplicada pela ${SIDE_LABEL[r.side]} (rascunho)`,
        fresh: 0,
      });
    } catch (e: any) {
      toast.error(`Não deu para pintar: ${String(e?.message ?? e).slice(0, 160)}`);
    } finally {
      setPainting(false);
    }
  }

  async function savePaint() {
    if (!paint?.from.id) return;
    setPainting(true);
    try {
      const r = await savePainted({
        data: { fromId: paint.from.id, glbBase64: bytesToB64(paint.glb) },
      });
      setModel({
        id: r.id,
        bytes: paint.glb,
        name: r.fileName,
        textured: true,
        info: `textura pela foto · ${SIDE_LABEL[paint.side]}`,
        fresh: 0,
      });
      setPaint(null);
      qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
      toast.success("Modelo com a textura da foto salvo (o original continua salvo também).");
    } catch (e: any) {
      toast.error(`Não salvou: ${String(e?.message ?? e).slice(0, 160)}`);
    } finally {
      setPainting(false);
    }
  }

  async function run(mode: "shape" | "texture", s: Settings = settings, attempt = 1) {
    if (mode === "shape" && !file) return toast.error("Envie uma foto primeiro.");
    if (mode === "texture" && !model?.id) return toast.error("Gere o modelo primeiro.");
    setView("ver");
    if (attempt === 1) setReview(null);
    try {
      const payload: any = {
        mode,
        steps: s.steps,
        octree: s.octree,
        removeBackground: s.removeBackground,
      };
      if (mode === "texture") {
        setStage("texture");
        payload.fromModelId = model!.id;
      } else {
        payload.name = file!.name.replace(/\.[^.]+$/, "").slice(0, 100) || "modelo";
        let prep = prepRef.current;
        if (!prep) {
          setStage("prepare");
          const b64 = await fileToBase64(file!);
          const mime = file!.type === "image/jpg" ? "image/jpeg" : file!.type;
          try {
            const p = await prepare({ data: { imageBase64: b64, mime } });
            prep = { imagePath: p.imagePath, enginePath: p.enginePath, label: p.label, kind: p.kind, must: p.must, style: p.style };
            prepRef.current = prep;
            setPrepNotes(p.notes);
          } catch {
            payload.imageBase64 = b64;
            payload.mime = mime;
            setPrepNotes(["Análise da foto indisponível; usando a foto original"]);
          }
        }
        if (prep) {
          payload.imagePath = prep.imagePath;
          payload.enginePath = prep.enginePath;
          payload.label = prep.label;
          if (prep.kind) payload.kind = prep.kind;
          if (prep.must?.length) payload.must = prep.must;
          if (prep.style) payload.style = prep.style;
        }
        payload.seed = attempt > 1 ? Math.floor(Math.random() * 1_000_000) : 0;
        setStage("shape");
      }
      // V92: SHAPE roda no runner do GitHub — o agente segura a fila do TRELLIS.2 e o pedido sobrevive
      // a você sair da tela (se sair, o modelo aparece depois em "Meus modelos"). A textura segue inline.
      if (mode === "shape") {
        setStage("shape");
        const { jobId } = await enqueue({ data: payload });
        for (let i = 0; i < 360; i++) {
          if (cancelRef.current) throw new Error("Cancelado.");
          await new Promise((res) => setTimeout(res, 5000));
          let st: any = null;
          try {
            st = await status({ data: { jobId } });
          } catch {
            continue;
          }
          if (st.status === "failed") throw new Error(st.error || "A geração 3D falhou.");
          if (st.status === "succeeded" && st.url) {
            const res = await fetch(st.url);
            if (!res.ok) throw new Error(`download ${res.status}`);
            setQueueInfo(null);
            setModel({
              id: st.id,
              bytes: new Uint8Array(await res.arrayBuffer()),
              name: st.fileName,
              textured: st.textured,
              info: `${st.engine ?? "trellis-2"} · ${st.faces?.toLocaleString("pt-BR") ?? "?"} faces`,
              fresh: attempt,
            });
            qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
            return;
          }
          setQueueInfo({ attempt: 1, max: 1, waitLeft: 0, reason: st.stage || "na fila do TRELLIS.2" });
        }
        throw new Error("O 3D demorou demais. A cota grátis do TRELLIS.2 pode estar cheia — tente de novo mais tarde.");
      }
      const MAX_TRIES = 4;
      let r: any = null;
      cancelRef.current = false;
      for (let tryNo = 1; tryNo <= MAX_TRIES; tryNo++) {
        r = await gen({ data: payload });
        if (!r.ok && (r.quota || /quota|runs limit|cota/i.test(String(r.error ?? ""))))
          quotaTightRef.current = Date.now();
        if (r.ok || !r.retryable || tryNo === MAX_TRIES || cancelRef.current) break;
        const waitS = Math.min(240, 45 * tryNo);
        for (let left = waitS; left > 0; left--) {
          if (cancelRef.current) break;
          setQueueInfo({
            attempt: tryNo + 1,
            max: MAX_TRIES,
            waitLeft: left,
            reason: /quota|runs limit|cota/i.test(r.error)
              ? "cota de GPU ocupada"
              : "motor ocupado",
          });
          await new Promise((res) => setTimeout(res, 1000));
        }
        setQueueInfo(null);
        if (cancelRef.current) break;
      }
      setQueueInfo(null);
      if (cancelRef.current) throw new Error("Cancelado.");
      if (!r.ok) {
        if (mode === "texture" && r.photoPaintable) {
          toast.message(
            "Sem GPU grátis para a textura agora. Aplicando a textura pela foto (feita no aparelho)…",
          );
          setStage("idle");
          await paintPhoto();
          return;
        }
        // Aviso de cota em português primeiro; os detalhes técnicos ficam nos Logs.
        throw new Error(r.quota ? String(r.error).split(" Detalhes:")[0] : r.error);
      }
      const res = await fetch(r.url);
      if (!res.ok) throw new Error(`download ${res.status}`);
      setModel({
        id: r.id,
        bytes: new Uint8Array(await res.arrayBuffer()),
        name: r.fileName,
        textured: r.textured,
        info: `${r.model} · ${r.faces?.toLocaleString("pt-BR") ?? "?"} faces · ${r.seconds}s${attempt > 1 ? ` · tentativa ${attempt}` : ""}`,
        fresh: mode === "shape" ? attempt : 0,
      });
      qc.invalidateQueries({ queryKey: ["mesh3d-list"] });
      // o "pronto" de modelo novo só sai depois da conferência de volume (no visualizador)
      if (mode === "shape") return;
      toast.success(
        r.textured
          ? "Modelo 3D com textura gerado e salvo."
          : "Modelo 3D gerado e salvo (sem textura — toque em Aplicar textura).",
      );
    } catch (e: any) {
      const m = String(e?.message ?? e);
      const wait = m.match(/Try again in ([\d:]+)/)?.[1];
      toast.error(
        /quota|runs limit/i.test(m)
          ? `A cota de GPU do dia acabou${wait ? ` (libera em ${wait})` : ""}. Tente mais tarde.`
          : `Falhou: ${m.slice(0, 200)}`,
      );
    } finally {
      setStage("idle");
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || thinking) return;
    const msgs = [...chat, { role: "user" as const, content: text }];
    setChat(msgs);
    setInput("");
    setThinking(true);
    try {
      const state = `${file ? "foto enviada" : "sem foto"}; ${model ? (model.textured ? "modelo com textura aberto" : "modelo sem textura aberto") : "sem modelo"}`;
      const r = await ask({ data: { messages: msgs.slice(-20), settings, state } });
      if (!r.ok) throw new Error(r.error);
      const next = { ...settings, ...r.settings };
      const changed = Object.keys(r.settings).length > 0;
      setSettings(next);
      setChat([
        ...msgs,
        {
          role: "assistant",
          content:
            r.text +
            (changed
              ? `\n\n✓ Ajustes: detalhe ${next.steps}, resolução ${next.octree}, remover fundo ${next.removeBackground ? "sim" : "não"}`
              : ""),
        },
      ]);
      if (r.action) run(r.action, next);
    } catch (e: any) {
      setChat([
        ...msgs,
        {
          role: "assistant",
          content: `Não consegui responder agora (${String(e?.message ?? e).slice(0, 120)}).`,
        },
      ]);
    } finally {
      setThinking(false);
    }
  }

  const base =
    (model?.name.replace(/\.[^.]+$/, "") || file?.name.replace(/\.[^.]+$/, "") || "modelo").replace(
      /[^\w-]+/g,
      "_",
    ) + (model?.textured ? "_texturizado" : "");

  async function download(fmt: Fmt) {
    if (!objRef.current) return;
    setBusyFmt(fmt);
    try {
      const files = await exportAs(objRef.current, fmt, base);
      if (files.length === 1) downloadBlob(files[0].data, files[0].name);
      else {
        const entries: Record<string, Uint8Array> = {};
        for (const f of files) entries[f.name] = await blobToU8(f.data);
        downloadBlob(
          new Blob([(await zipInWorker(entries)) as Uint8Array<ArrayBuffer>], {
            type: "application/zip",
          }),
          `${base}_${fmt}.zip`,
        );
      }
    } catch (e: any) {
      toast.error(`Exportação falhou: ${e?.message ?? e}`);
    } finally {
      setBusyFmt(null);
    }
  }

  async function downloadZip() {
    if (!objRef.current || !model) return;
    setBusyFmt("zip");
    try {
      const entries: Record<string, Uint8Array> = { [`original/${model.name}`]: model.bytes };
      for (const f of FORMATS) {
        setZipStep(f.label);
        await new Promise((r) => setTimeout(r, 16));
        try {
          for (const out of await exportAs(objRef.current, f.id, base))
            entries[`${f.id}/${out.name}`] = await blobToU8(out.data);
        } catch (e: any) {
          console.warn("[3d-zip] fail", f.id, e?.message);
        }
      }
      setZipStep("compactando");
      await new Promise((r) => setTimeout(r, 30));
      downloadBlob(
        new Blob([(await zipInWorker(entries)) as Uint8Array<ArrayBuffer>], {
          type: "application/zip",
        }),
        `${base}_todos_formatos.zip`,
      );
    } catch (e: any) {
      toast.error(`ZIP falhou: ${e?.message ?? e}`);
    } finally {
      setBusyFmt(null);
      setZipStep(null);
    }
  }

  return (
    <div className={view === "modelos" ? "hidden" : "space-y-4"}>
      <div
        className={
          view === "criar" ? "grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : "hidden"
        }
      >
        <div className="space-y-3 nx-glass p-4">
          <ol
            className="flex items-center gap-2 text-[11px] text-muted-foreground"
            aria-label="Etapas"
          >
            {[
              ["Foto", !!file],
              ["Gerar 3D", !!model],
              ["Baixar", !!model],
            ].map(([label, done], i) => (
              <li key={String(label)} className="flex items-center gap-1.5">
                <span
                  className={`grid size-5 place-items-center rounded-full border text-[10px] ${done ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
                >
                  {i + 1}
                </span>
                {label}
                {i < 2 ? <span className="mx-1 h-px w-4 bg-border" /> : null}
              </li>
            ))}
          </ol>
          <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-border bg-muted/30 text-sm text-muted-foreground hover:border-primary">
            {preview ? (
              <img src={preview} alt="Foto enviada" className="h-full w-full object-contain" />
            ) : (
              <>
                <Upload className="mb-2 h-6 w-6" />
                Toque para enviar a foto
              </>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => pick(e.target.files?.[0])}
              aria-label="Enviar foto"
            />
          </label>
          <Button
            className="w-full"
            disabled={!file || stage !== "idle"}
            onClick={() => run("shape")}
          >
            {stage === "shape" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Box className="h-4 w-4" />
            )}{" "}
            Gerar modelo 3D
          </Button>
          {stage !== "idle" && (
            <p className="text-xs text-muted-foreground">
              {STAGE_TEXT[stage]} · {elapsed}s
            </p>
          )}
          {queueInfo && (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 p-2 text-xs">
              <Clock className="h-4 w-4 shrink-0 text-[var(--color-warning)]" />
              <span className="flex-1">
                Fila: {queueInfo.reason}. Tentativa {queueInfo.attempt}/{queueInfo.max} em{" "}
                {queueInfo.waitLeft}s.
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="rounded border border-border px-2 py-0.5"
              >
                Cancelar
              </button>
            </div>
          )}
          <details className="text-xs">
            <summary className="flex cursor-pointer items-center gap-1 text-muted-foreground">
              <SlidersHorizontal className="h-3 w-3" /> Qualidade
            </summary>
            <div className="mt-2 space-y-2">
              <label className="flex items-center justify-between gap-2">
                Detalhe (passos)
                <input
                  type="number"
                  min={10}
                  max={50}
                  value={settings.steps}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      steps: Math.min(50, Math.max(10, Number(e.target.value) || 30)),
                    })
                  }
                  className="w-16 rounded border border-border bg-background px-1"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                Resolução da malha
                <select
                  value={settings.octree}
                  onChange={(e) => setSettings({ ...settings, octree: Number(e.target.value) })}
                  className="rounded border border-border bg-background px-1"
                >
                  <option value={196}>Rápida (196)</option>
                  <option value={256}>Média (256)</option>
                  <option value={384}>Completa (384)</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                Ignorar o fundo da foto (feito pelo motor)
                <input
                  type="checkbox"
                  checked={settings.removeBackground}
                  onChange={(e) => setSettings({ ...settings, removeBackground: e.target.checked })}
                />
              </label>
            </div>
          </details>
          <label className="block cursor-pointer text-center text-xs text-primary underline">
            Ou abrir um modelo .glb/.obj para converter
            <input
              type="file"
              accept=".glb,.obj"
              className="hidden"
              aria-label="Abrir modelo"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setModel({
                  bytes: new Uint8Array(await f.arrayBuffer()),
                  name: f.name,
                  textured: /\.glb$/i.test(f.name),
                  info: f.name,
                });
              }}
            />
          </label>
        </div>

        <div className="flex h-[360px] flex-col nx-glass p-3 lg:h-auto lg:min-h-[420px]">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">
            <Bot className="h-4 w-4 text-primary" /> Assistente 3D
          </p>
          <div className="flex-1 space-y-2 overflow-y-auto text-sm">
            {!chat.length && (
              <p className="text-xs text-muted-foreground">
                Peça ajustes: "o modelo veio incompleto", "mais detalhe", "gera de novo", "aplica a
                textura".
              </p>
            )}
            {chat.map((m, i) => (
              <p
                key={i}
                className={
                  m.role === "user"
                    ? "ml-6 whitespace-pre-wrap rounded-lg bg-primary px-2 py-1 text-primary-foreground"
                    : "mr-4 whitespace-pre-wrap"
                }
              >
                {m.content}
              </p>
            ))}
            {thinking && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Fale com a assistente…"
              aria-label="Mensagem para a assistente"
              className="flex-1 rounded-md border border-border bg-background px-2 text-sm"
            />
            <Button
              type="submit"
              size="icon"
              disabled={thinking || !input.trim()}
              aria-label="Enviar"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </div>

      <div className={view === "ver" ? "space-y-3 nx-glass p-3" : "hidden"}>
        <div className="relative h-[62vh] min-h-[360px] w-full overflow-hidden rounded-lg bg-[radial-gradient(ellipse_at_center,oklch(0.22_0.01_250),oklch(0.12_0.004_250))] lg:h-[70vh]">
          <div ref={mount} className="absolute inset-0" />
          {stage !== "idle" && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 text-sm">
              {preview && (
                <img
                  src={preview}
                  alt="Foto enviada"
                  className="h-40 w-40 rounded-md object-contain"
                />
              )}
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p>
                {queueInfo
                  ? `Na fila: tentativa ${queueInfo.attempt}/${queueInfo.max} em ${queueInfo.waitLeft}s`
                  : `${STAGE_TEXT[stage]} · ${elapsed}s`}
              </p>
              {queueInfo ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                  className="rounded border border-border px-3 py-1 text-xs"
                >
                  Cancelar
                </button>
              ) : null}
              <ol className="flex gap-3 text-xs text-muted-foreground">
                <li className={stage === "prepare" ? "font-semibold text-primary" : ""}>
                  1. Analisando a foto
                </li>
                <li
                  className={
                    stage === "shape" || stage === "texture" ? "font-semibold text-primary" : ""
                  }
                >
                  2. Gerando 3D
                </li>
                <li>3. Revisão</li>
              </ol>
            </div>
          )}
          {opening && stage === "idle" && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 text-sm">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p>{opening}</p>
            </div>
          )}
          {!model && stage === "idle" && (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
              Nenhum modelo aberto. Crie um na aba Criar ou abra um em Modelos.
            </div>
          )}
        </div>
        {model && (
          <>
            <p className="text-xs text-muted-foreground">
              {model.textured ? "Com textura" : "Sem textura"} · {model.info}
              {lightInfo ? ` · ${lightInfo}` : ""}
            </p>
            {prepNotes.length > 0 && model.fresh !== undefined && (
              <p className="text-xs text-muted-foreground">{prepNotes.join(" · ")}</p>
            )}
            {(reviewing || review) && (
              <div
                className={`rounded-lg border p-2 text-xs ${review && !review.faithful ? "border-destructive/50 bg-destructive/10" : "border-primary/40 bg-primary/10"}`}
              >
                {reviewing ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3 w-3 animate-spin" /> Revisor comparando o modelo com a
                    foto…
                  </span>
                ) : (
                  review && (
                    <>
                      <p className="font-medium">
                        Revisão: {review.score}/10{" "}
                        {review.faithful ? "· fiel à foto" : "· com diferenças"}
                      </p>
                      {review.issues.length > 0 && (
                        <p className="text-muted-foreground">{review.issues.join(" · ")}</p>
                      )}
                    </>
                  )
                )}
              </div>
            )}
            {paint && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 p-3">
                <p className="flex-1 text-sm">
                  Textura pela foto (rascunho): a foto foi aplicada pela{" "}
                  <b>{SIDE_LABEL[paint.side]}</b>. A frente fica fiel; lados e costas ficam
                  aproximados.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={painting}
                  onClick={() => paintPhoto(((paint.side + 1) % 4) as PaintSide)}
                >
                  <RotateCw className="h-4 w-4" /> Girar foto
                </Button>
                <Button size="sm" disabled={painting} onClick={savePaint}>
                  {painting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}{" "}
                  Salvar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={painting}
                  onClick={() => {
                    setModel(paint.from);
                    setPaint(null);
                  }}
                >
                  Descartar
                </Button>
              </div>
            )}
            {!model.textured && model.id && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3">
                {preview && (
                  <img src={preview} alt="Foto usada" className="h-12 w-12 rounded object-cover" />
                )}
                <p className="flex-1 text-sm">
                  Aplicar a textura usando a mesma foto deste modelo.
                </p>
                <Button disabled={stage !== "idle"} onClick={() => run("texture")}>
                  {stage === "texture" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Paintbrush className="h-4 w-4" />
                  )}{" "}
                  Aplicar textura
                </Button>
                <Button
                  variant="outline"
                  disabled={stage !== "idle" || painting}
                  onClick={() => paintPhoto()}
                  title="Projeta a foto no modelo, no próprio aparelho. Não usa GPU nem cota."
                >
                  {painting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImageIcon className="h-4 w-4" />
                  )}{" "}
                  Textura pela foto (sem GPU)
                </Button>
              </div>
            )}
            {clips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 p-3">
                <Bone className="h-4 w-4 text-primary" />
                <span className="text-sm">Movimento:</span>
                <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={clipSel} onChange={(e) => playClip(e.target.value)}>
                  {clips.map((c) => (
                    <option key={c} value={c}>{CLIP_PT[c] ?? c}</option>
                  ))}
                </select>
                <span className="text-xs text-muted-foreground">{clips.length} movimentos de captura real</span>
                {model.animado && !model.id && (
                  <Button size="sm" disabled={rigging} onClick={saveAnimated}>
                    {rigging ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar personagem
                  </Button>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {model.id && !model.animado && (
                <Button size="sm" variant="outline" disabled={painting} onClick={() => paintPhoto()} title="Pinta de novo com a foto da frente e as vistas de lado e costas geradas grátis; cada parte ganha seu espaço na textura">
                  {painting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paintbrush className="h-4 w-4" />} Repintar textura
                </Button>
              )}
              {!model.animado && (
                <Button size="sm" variant="secondary" onClick={rigCurrent} disabled={rigging} title="Monta um esqueleto humano padrão no modelo e coloca 43 movimentos de captura real">
                  {rigging ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bone className="h-4 w-4" />} Esqueleto + movimentos
                </Button>
              )}
              <Button size="sm" onClick={downloadZip} disabled={!!busyFmt}>
                {busyFmt === "zip" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Package className="h-4 w-4" />
                )}{" "}
                {zipStep ? `ZIP: ${zipStep}…` : "ZIP com todos"}
              </Button>
              {FORMATS.map((f) => (
                <Button
                  key={f.id}
                  size="sm"
                  variant="outline"
                  onClick={() => download(f.id)}
                  disabled={!!busyFmt}
                >
                  {busyFmt === f.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}{" "}
                  {f.label}
                </Button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setModel(null);
                  objRef.current = null;
                }}
              >
                <RotateCcw className="h-4 w-4" /> Limpar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              STL é o formato da impressora 3D. FBX não tem conversor no navegador: abra o GLB no
              Blender e exporte em FBX.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
