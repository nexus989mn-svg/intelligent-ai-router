// V61 — Criador de personagem por partes (peças VRoid CC0, uso comercial liberado).
// A foto só é lida (character.functions.ts); o personagem é MONTADO com peças prontas: corpo/roupa de um modelo,
// cabelo de outro, cores trocadas para as da foto, esqueleto do VRoid e movimentos de captura real.
import { retargetClips, VROID_BONES, exportAnimated } from "./rig-three";

export type Peca = { id: string; arquivo: string; nome: string; genero: "feminino" | "masculino";
  cabelo: { comprimento: "curto" | "medio" | "longo"; estilos: string[] }; roupa: string[] };

// Catálogo inicial (5 modelos VRoid CC0; o pacote completo com masculinos entra quando for baixado)
export const CATALOGO: Peca[] = [
  { id: "d", arquivo: "/vroid/avatarsample_d.glb", nome: "Colegial (franja)", genero: "feminino", cabelo: { comprimento: "curto", estilos: ["liso", "franja"] }, roupa: ["escolar", "casual"] },
  { id: "e", arquivo: "/vroid/avatarsample_e.glb", nome: "Camponesa", genero: "feminino", cabelo: { comprimento: "curto", estilos: ["coque", "cacheado"] }, roupa: ["vestido", "fantasia", "casual"] },
  { id: "f", arquivo: "/vroid/avatarsample_f.glb", nome: "Guerreira tech", genero: "feminino", cabelo: { comprimento: "curto", estilos: ["espetado", "cacheado"] }, roupa: ["armadura", "fantasia"] },
  { id: "g", arquivo: "/vroid/avatarsample_g.glb", nome: "Princesa", genero: "feminino", cabelo: { comprimento: "longo", estilos: ["rabo"] }, roupa: ["vestido", "manto", "fantasia"] },
  { id: "s", arquivo: "/vroid/sendagaya_shino.glb", nome: "Colegial (longo)", genero: "feminino", cabelo: { comprimento: "longo", estilos: ["liso", "franja"] }, roupa: ["escolar", "casual"] },
];

export type Escolha = { corpo: string; cabelo: string; corCabelo?: string; corRoupa?: string; corOlhos?: string; avisos: string[] };

/** Escolhe corpo (pela roupa) e cabelo (pelo comprimento e estilo) mais parecidos com o que a IA leu na foto. */
export function escolherPecas(look: { genero: string; cabelo: { cor: string; comprimento: string; estilo: string }; olhos: string; roupa: { tipo: string; cor: string } }): Escolha {
  const avisos: string[] = [];
  let lista = CATALOGO.filter((p) => p.genero === look.genero);
  if (!lista.length) { avisos.push("ainda não há peças masculinas no catálogo: usei um corpo feminino"); lista = CATALOGO; }
  const corpo = [...lista].sort((a, b) => Number(b.roupa.includes(look.roupa.tipo)) - Number(a.roupa.includes(look.roupa.tipo)))[0]!;
  const nota = (p: Peca) => (p.cabelo.comprimento === look.cabelo.comprimento ? 2 : look.cabelo.comprimento === "medio" ? 1 : 0) + (p.cabelo.estilos.includes(look.cabelo.estilo) ? 2 : 0);
  const cabelo = [...CATALOGO].sort((a, b) => nota(b) - nota(a))[0]!;
  return { corpo: corpo.id, cabelo: cabelo.id, corCabelo: look.cabelo.cor, corRoupa: look.roupa.cor, corOlhos: look.olhos, avisos };
}

// ---- cor: troca o tom para o da cor pedida, mantendo luz e sombra da textura ----
export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const f = (p: number, q: number, t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)];
}
/** Recolore pixels RGBA para a cor-alvo: tom e saturação da cor pedida, claridade da textura reescalada para a do alvo. */
export function recolorPixels(rgba: Uint8ClampedArray, hex: string): void {
  const [ht, st, lt] = hexToHsl(hex);
  let sum = 0, n = 0;
  for (let i = 0; i < rgba.length; i += 4) { if (rgba[i + 3]! < 16) continue; sum += (Math.max(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!) + Math.min(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)) / 510; n++; }
  const lavg = n ? sum / n : 0.5;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! < 16) continue;
    const l = (Math.max(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!) + Math.min(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)) / 510;
    // sombra e brilho da textura viram variações em volta da claridade da cor pedida
    const l2 = Math.min(0.97, Math.max(0.02, lt + (l - lavg) * (lt < 0.25 || lt > 0.8 ? 0.6 : 0.9)));
    const [r, g, b] = hsl2rgb(ht, st, l2);
    rgba[i] = r * 255; rgba[i + 1] = g * 255; rgba[i + 2] = b * 255;
  }
}

async function recolorMaterial(mat: any, hex: string) {
  const THREE = await import("three");
  const tex = mat?.map;
  const img = tex?.image;
  if (!img) { if (mat?.color) mat.color.set(hex); return; }
  const cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, cv.width, cv.height);
  recolorPixels(d.data, hex);
  ctx.putImageData(d, 0, 0);
  const nt = new THREE.CanvasTexture(cv);
  nt.colorSpace = THREE.SRGBColorSpace; nt.flipY = tex.flipY; nt.wrapS = tex.wrapS; nt.wrapT = tex.wrapT;
  mat.map = nt; if (mat.color) mat.color.set(0xffffff); mat.needsUpdate = true;
}

const matsOf = (m: any): any[] => (Array.isArray(m.material) ? m.material : [m.material]);
const nameHas = (mat: any, ...k: string[]) => k.some((x) => String(mat?.name ?? "").includes(x));

async function load(url: string) {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  return (await new GLTFLoader().loadAsync(url)).scene;
}

/** Monta o personagem: corpo/roupa de um modelo + cabelo de outro + cores; devolve o grupo pronto. */
export async function montarPersonagem(e: Escolha): Promise<{ group: any; bones: any[]; facing: 1 | -1 }> {
  const THREE = await import("three");
  const corpo = CATALOGO.find((p) => p.id === e.corpo)!, cab = CATALOGO.find((p) => p.id === e.cabelo)!;
  const scene = await load(corpo.arquivo);
  scene.updateMatrixWorld(true);
  const skinned: any[] = []; scene.traverse((o: any) => { if (o.isSkinnedMesh) skinned.push(o); });
  const body = skinned.find((m) => m.name.startsWith("Body")) ?? skinned[0];
  const bones: any[] = body.skeleton.bones;
  const byName: Record<string, any> = {}; scene.traverse((o: any) => { if (o.isBone) byName[o.name] = o; });
  if (cab.id !== corpo.id) {
    // some com o cabelo do corpo (inclusive o de trás, que o VRoid guarda dentro do corpo)
    for (const m of skinned) if (m.name.startsWith("Hair")) m.visible = false;
    const inv = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    if (Array.isArray(body.material)) body.material = body.material.map((mt: any) => (nameHas(mt, "HairBack") ? inv : mt));
    // traz o cabelo do doador: as juntas do cabelo vão para a cabeça do corpo; a malha usa o esqueleto do corpo
    const doador = await load(cab.arquivo);
    doador.updateMatrixWorld(true);
    const dSk: any[] = []; doador.traverse((o: any) => { if (o.isSkinnedMesh) dSk.push(o); });
    const dHead = (() => { let h: any; doador.traverse((o: any) => { if (o.name === "J_Bip_C_Head") h = o; }); return h; })();
    const tHead = byName["J_Bip_C_Head"];
    for (const j of [...(dHead?.children ?? [])]) if (!String(j.name).startsWith("J_")) tHead.add(j);
    const pegar = (m: any, filtro: (mt: any) => boolean) => {
      const novos = m.skeleton.bones.map((b: any) => byName[b.name] ?? b);
      const sk = new THREE.Skeleton(novos, m.skeleton.boneInverses);
      const mats = matsOf(m).map((mt: any) => (filtro(mt) ? mt : inv));
      const nm = new THREE.SkinnedMesh(m.geometry, Array.isArray(m.material) ? mats : mats[0]);
      nm.name = "Hair_" + cab.id; nm.frustumCulled = false;
      scene.add(nm); nm.bind(sk, m.bindMatrix);
      return nm;
    };
    for (const m of dSk) {
      if (m.name.startsWith("Hair")) pegar(m, () => true);
      else if (m.name.startsWith("Body") && matsOf(m).some((mt) => nameHas(mt, "HairBack"))) pegar(m, (mt) => nameHas(mt, "HairBack"));
    }
  }
  scene.updateMatrixWorld(true);
  // cores
  const feitos = new Set<any>();
  const pinta = async (mt: any, hex?: string) => { if (!hex || feitos.has(mt)) return; feitos.add(mt); await recolorMaterial(mt, hex); };
  const todos: any[] = []; scene.traverse((o: any) => { if (o.isSkinnedMesh && o.visible) todos.push(o); });
  for (const m of todos) for (const mt of matsOf(m)) {
    if (nameHas(mt, "HAIR", "Hair")) await pinta(mt, e.corCabelo);
    else if (nameHas(mt, "Tops", "Bottoms", "Onepiece", "_CLOTH") && !nameHas(mt, "Shoes", "Accessory")) await pinta(mt, e.corRoupa);
    else if (nameHas(mt, "EyeIris")) await pinta(mt, e.corOlhos);
  }
  const lf = byName["J_Bip_L_Foot"]?.getWorldPosition(new THREE.Vector3()), lt = byName["J_Bip_L_ToeBase"]?.getWorldPosition(new THREE.Vector3());
  const facing: 1 | -1 = lf && lt && lt.z < lf.z ? -1 : 1;
  const group = new THREE.Group(); group.name = "personagem"; group.add(scene);
  // sempre de frente para a câmera (+Z)
  if (facing < 0) scene.rotation.y = Math.PI;
  return { group, bones, facing };
}

/** Foto lida → personagem montado + todos os movimentos → GLB. */
export async function criarPersonagem(e: Escolha): Promise<{ glb: Uint8Array; clips: number; group: any; anims: any[] }> {
  const m = await montarPersonagem(e);
  const anims = await retargetClips({ bones: m.bones, map: VROID_BONES, facing: m.facing, armsDown: true });
  const glb = await exportAnimated(m.group, anims);
  return { glb, clips: anims.length, group: m.group, anims };
}
