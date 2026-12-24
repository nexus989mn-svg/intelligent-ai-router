// V61 — Esqueleto + movimentos de captura real para modelos 3D (roda no navegador, com three.js).
// 1) rigModel: modelo humanoide em pose T → esqueleto padrão encaixado sozinho + pesos (autorig.ts)
// 2) retargetClips: movimentos da Universal Animation Library (Quaternius, CC0) transferidos para QUALQUER
//    esqueleto humanoide (o que a Nexus monta ou o do VRoid), pela rotação de cada osso em relação à pose T.
// 3) exportAnimated: GLB com malha, esqueleto e todas as animações (serve para site, jogo e app).

import { fitSkeleton, skinWeights, facingOf, type RigBone } from "./autorig";

export const ANIM_URL = "/anim/movimentos-ual.glb";

// nome no padrão humanoide → nome na biblioteca de movimentos (o three tira o "." dos nomes)
export const UAL_BONES: Record<string, string> = {
  Hips: "DEF-hips", Spine: "DEF-spine001", Chest: "DEF-spine002", UpperChest: "DEF-spine003", Neck: "DEF-neck", Head: "DEF-head",
  LeftShoulder: "DEF-shoulderL", LeftUpperArm: "DEF-upper_armL", LeftLowerArm: "DEF-forearmL", LeftHand: "DEF-handL",
  RightShoulder: "DEF-shoulderR", RightUpperArm: "DEF-upper_armR", RightLowerArm: "DEF-forearmR", RightHand: "DEF-handR",
  LeftUpperLeg: "DEF-thighL", LeftLowerLeg: "DEF-shinL", LeftFoot: "DEF-footL", LeftToes: "DEF-toeL",
  RightUpperLeg: "DEF-thighR", RightLowerLeg: "DEF-shinR", RightFoot: "DEF-footR", RightToes: "DEF-toeR",
};
// mesmo padrão nos modelos VRoid
export const VROID_BONES: Record<string, string> = {
  Hips: "J_Bip_C_Hips", Spine: "J_Bip_C_Spine", Chest: "J_Bip_C_Chest", UpperChest: "J_Bip_C_UpperChest", Neck: "J_Bip_C_Neck", Head: "J_Bip_C_Head",
  LeftShoulder: "J_Bip_L_Shoulder", LeftUpperArm: "J_Bip_L_UpperArm", LeftLowerArm: "J_Bip_L_LowerArm", LeftHand: "J_Bip_L_Hand",
  RightShoulder: "J_Bip_R_Shoulder", RightUpperArm: "J_Bip_R_UpperArm", RightLowerArm: "J_Bip_R_LowerArm", RightHand: "J_Bip_R_Hand",
  LeftUpperLeg: "J_Bip_L_UpperLeg", LeftLowerLeg: "J_Bip_L_LowerLeg", LeftFoot: "J_Bip_L_Foot", LeftToes: "J_Bip_L_ToeBase",
  RightUpperLeg: "J_Bip_R_UpperLeg", RightLowerLeg: "J_Bip_R_LowerLeg", RightFoot: "J_Bip_R_Foot", RightToes: "J_Bip_R_ToeBase",
};

// nomes em português para o seletor de movimentos
export const CLIP_PT: Record<string, string> = {
  Idle: "Parado", Walk: "Andando", Walk_Formal: "Andando (formal)", Jog_Fwd: "Trotando", Sprint: "Correndo", Jump_Start: "Pulo (impulso)", Jump: "Pulo (no ar)",
  Jump_Land: "Pulo (aterrissa)", Sword_Idle: "Espada: guarda", Sword_Attack: "Espada: ataque", Punch_Jab: "Soco: jab", Punch_Cross: "Soco: direto", Punch_Enter: "Soco: guarda",
  Spell_Simple_Enter: "Magia: preparar", Spell_Simple_Idle: "Magia: concentrar", Spell_Simple_Shoot: "Magia: lançar", Spell_Simple_Exit: "Magia: soltar", Roll: "Rolando",
  Sitting_Enter: "Sentando", Sitting_Idle: "Sentado", Sitting_Talking: "Sentado conversando", Sitting_Exit: "Levantando", Idle_Talking: "Conversando", Dance: "Dançando",
  Hit_Chest: "Golpe no peito", Hit_Head: "Golpe na cabeça", Death01: "Morte", Crouch_Idle: "Agachado", Crouch_Fwd: "Agachado andando", Swim_Idle: "Nadando parado",
  Swim_Fwd: "Nadando", Interact: "Interagir", PickUp_Table: "Pegar objeto", Push: "Empurrar", Fixing_Kneeling: "Consertando ajoelhado", Driving: "Dirigindo",
  Idle_Torch: "Parado com tocha", Pistol_Idle: "Pistola: guarda", Pistol_Shoot: "Pistola: tiro", Pistol_Reload: "Pistola: recarregar", Pistol_Aim_Neutral: "Pistola: mirar",
  Pistol_Aim_Up: "Pistola: mirar alto", Pistol_Aim_Down: "Pistola: mirar baixo",
};

export type MotionLib = { scene: any; clips: any[] };
let libPromise: Promise<MotionLib> | null = null;
export function loadMotionLib(url = ANIM_URL): Promise<MotionLib> {
  libPromise ??= (async () => {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const g = await new GLTFLoader().loadAsync(url);
    return { scene: g.scene, clips: g.animations };
  })();
  return libPromise;
}

type Target = {
  bones: any[]; // THREE.Bone em ordem de pai para filho
  map: Record<string, string>; // humanoide → nome do osso no alvo
  facing: 1 | -1; // para onde o alvo olha no mundo
  armsDown?: boolean; // braços do alvo em repouso abaixados (corrige para pose T)
};

/** Transfere os movimentos da biblioteca para o esqueleto alvo. Devolve clipes do three. */
export async function retargetClips(target: Target, opts: { names?: string[]; fps?: number } = {}): Promise<any[]> {
  const THREE = await import("three");
  const lib = await loadMotionLib();
  const fps = opts.fps ?? 30;
  const src = lib.scene.clone(true);
  src.updateMatrixWorld(true);
  const sb: Record<string, any> = {};
  src.traverse((o: any) => { if (o.isBone || o.type === "Bone" || o.name?.startsWith("DEF-")) sb[o.name] = o; });
  const mixer = new THREE.AnimationMixer(src);
  const tpose = lib.clips.find((c: any) => c.name === "A_TPose");
  const q = () => new THREE.Quaternion();
  const srcQ = (name: string) => sb[name]!.getWorldQuaternion(q());
  // pose T da biblioteca
  if (tpose) { const a = mixer.clipAction(tpose); a.play(); mixer.setTime(0); src.updateMatrixWorld(true); }
  const srcT: Record<string, any> = {};
  for (const h in UAL_BONES) if (sb[UAL_BONES[h]!]) srcT[h] = srcQ(UAL_BONES[h]!);
  const srcHipT = sb[UAL_BONES.Hips!]!.getWorldPosition(new THREE.Vector3());
  mixer.stopAllAction();
  // repouso do alvo (mundo), referência em pose T
  const depth = (b: any) => { let d = 0; for (let p = b.parent; p; p = p.parent) d++; return d; };
  const tb = [...target.bones].sort((a, b) => depth(a) - depth(b));
  const byName: Record<string, any> = {}; for (const b of tb) byName[b.name] = b;
  const human: Record<string, string> = {}; for (const h in target.map) if (byName[target.map[h]!]) human[target.map[h]!] = h;
  const root = tb[0].parent ?? tb[0];
  root.updateMatrixWorld(true);
  const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), target.facing < 0 ? Math.PI : 0);
  const Ri = R.clone().invert();
  const restW = tb.map((b) => b.getWorldQuaternion(q()));
  const restL = tb.map((b) => b.quaternion.clone());
  const restLP = tb.map((b) => b.position.clone());
  const ref: any[] = restW.map((w) => Ri.clone().multiply(w));
  if (target.armsDown !== false) {
    for (const lado of ["Left", "Right"]) {
      const ua = byName[target.map[`${lado}UpperArm`]!], la = byName[target.map[`${lado}LowerArm`]!];
      if (!ua || !la) continue;
      const d = la.getWorldPosition(new THREE.Vector3()).sub(ua.getWorldPosition(new THREE.Vector3())).applyQuaternion(Ri).normalize();
      const fix = new THREE.Quaternion().setFromUnitVectors(d, new THREE.Vector3(lado === "Left" ? 1 : -1, 0, 0));
      for (const s of ["UpperArm", "LowerArm", "Hand"]) { const i = tb.indexOf(byName[target.map[`${lado}${s}`]!]); if (i >= 0) ref[i] = fix.clone().multiply(ref[i]); }
    }
  }
  const hipsB = byName[target.map.Hips!];
  const hipsI = tb.indexOf(hipsB);
  const hipRestW = hipsB.getWorldPosition(new THREE.Vector3());
  const footY = Math.min(...tb.map((b) => b.getWorldPosition(new THREE.Vector3()).y));
  const esc = (hipRestW.y - footY) / Math.max(1e-6, srcHipT.y);
  const hipParentInv = hipsB.parent ? hipsB.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  const parentIdx = tb.map((b) => tb.indexOf(b.parent));
  const parentRestW = tb.map((b) => (b.parent ? b.parent.getWorldQuaternion(q()) : q()));
  const out: any[] = [];
  for (const clip of lib.clips) {
    if (clip.name === "A_TPose" || clip.name.endsWith("_RM")) continue;
    if (opts.names && !opts.names.includes(clip.name)) continue;
    const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(frames);
    const qv = tb.map(() => new Float32Array(frames * 4));
    const pv = new Float32Array(frames * 3);
    const act = mixer.clipAction(clip); act.reset(); act.play();
    for (let f = 0; f < frames; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t;
      mixer.setTime(t);
      src.updateMatrixWorld(true);
      const glob: any[] = [];
      for (let i = 0; i < tb.length; i++) {
        const h = human[tb[i].name];
        const pg = parentIdx[i]! >= 0 ? glob[parentIdx[i]!] : parentRestW[i];
        let g: any;
        if (h && srcT[h]) {
          const delta = srcQ(UAL_BONES[h]!).multiply(srcT[h].clone().invert());
          g = R.clone().multiply(delta).multiply(ref[i]);
        } else g = pg.clone().multiply(restL[i]);
        glob[i] = g;
        const loc = pg.clone().invert().multiply(g);
        qv[i]!.set([loc.x, loc.y, loc.z, loc.w], f * 4);
      }
      const hp = sb[UAL_BONES.Hips!]!.getWorldPosition(new THREE.Vector3()).sub(srcHipT).multiplyScalar(esc).applyQuaternion(R);
      const lp = hipRestW.clone().add(hp).applyMatrix4(hipParentInv);
      pv.set([lp.x, lp.y, lp.z], f * 3);
    }
    act.stop();
    const tracks: any[] = [];
    tb.forEach((b, i) => { if (human[b.name]) tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, qv[i]!)); });
    if (hipsI >= 0) tracks.push(new THREE.VectorKeyframeTrack(`${hipsB.name}.position`, times, pv));
    out.push(new THREE.AnimationClip(String(clip.name).replace(/_Loop$/, ""), clip.duration, tracks));
  }
  // devolve o alvo ao repouso
  tb.forEach((b, i) => { b.quaternion.copy(restL[i]); b.position.copy(restLP[i]); });
  return out;
}

/** Modelo humanoide qualquer (pose T/A) → grupo com esqueleto padrão, pesos e malhas com pele. */
export async function rigModel(obj: any): Promise<{ group: any; bones: any[]; notes: string[]; facing: 1 | -1 }> {
  const THREE = await import("three");
  obj.updateMatrixWorld(true);
  const parts: { geo: any; mat: any }[] = [];
  obj.traverse((c: any) => {
    if (!c.isMesh || !c.geometry?.attributes?.position) return;
    const g = c.geometry.clone();
    g.applyMatrix4(c.matrixWorld);
    parts.push({ geo: g, mat: c.material });
  });
  if (!parts.length) throw new Error("modelo sem malha");
  // tudo junto para encaixar o esqueleto; pés no chão, centro em x/z
  const all = new Float32Array(parts.reduce((s, p) => s + p.geo.attributes.position.count * 3, 0));
  let o = 0; for (const p of parts) { all.set(p.geo.attributes.position.array, o); o += p.geo.attributes.position.count * 3; }
  const facing = facingOf(all);
  if (facing < 0) { const m = new THREE.Matrix4().makeRotationY(Math.PI); for (const p of parts) p.geo.applyMatrix4(m); o = 0; for (const p of parts) { all.set(p.geo.attributes.position.array, o); o += p.geo.attributes.position.count * 3; } }
  const fit = fitSkeleton(all);
  const bones: any[] = fit.bones.map((b: RigBone) => { const bone = new THREE.Bone(); bone.name = b.name; return bone; });
  fit.bones.forEach((b: RigBone, i: number) => {
    const ph = b.parent >= 0 ? fit.bones[b.parent]!.head : [0, 0, 0];
    bones[i].position.set(b.head[0] - ph[0]!, b.head[1] - ph[1]!, b.head[2] - ph[2]!);
    if (b.parent >= 0) bones[b.parent].add(bones[i]);
  });
  const group = new THREE.Group();
  group.name = "personagem";
  group.add(bones[0]);
  group.updateMatrixWorld(true);
  // repouso calculado DEPOIS de montar a hierarquia (senão a malha estica)
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();
  for (const p of parts) {
    const w = skinWeights(p.geo.attributes.position.array as Float32Array, fit.bones, fit.H);
    p.geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(w.joints, 4));
    p.geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(w.weights, 4));
    const sm = new THREE.SkinnedMesh(p.geo, p.mat);
    sm.frustumCulled = false;
    group.add(sm);
    sm.bind(skeleton, new THREE.Matrix4());
  }
  return { group, bones, notes: fit.notes, facing };
}

export async function exportAnimated(group: any, clips: any[]): Promise<Uint8Array> {
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const glb = await new GLTFExporter().parseAsync(group, { binary: true, animations: clips });
  return new Uint8Array(glb as ArrayBuffer);
}

/** Atalho do painel: modelo → personagem com esqueleto e todos os movimentos (GLB). */
export async function rigAndAnimate(obj: any): Promise<{ glb: Uint8Array; clips: number; notes: string[] }> {
  const r = await rigModel(obj);
  const clips = await retargetClips({ bones: r.bones, map: Object.fromEntries(Object.keys(UAL_BONES).map((k) => [k, k])), facing: 1, armsDown: true });
  const glb = await exportAnimated(r.group, clips);
  return { glb, clips: clips.length, notes: r.notes };
}
