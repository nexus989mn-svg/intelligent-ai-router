// V60.1 — Rig automático SEM IA e sem GPU para personagem humanoide em pose T (ou A).
// Lê o formato do corpo (pés, quadril, braços abertos, cabeça), encaixa um esqueleto humano PADRÃO
// (mesmos nomes do VRM/Godot/Mixamo: qualquer animação humanoide grátis serve) e calcula quanto cada
// osso mexe cada vértice (pesos), com regras para cabelo, saia e capa não seguirem braço/perna.
// Funções puras: rodam no navegador, no Node e na máquina do GitHub.

export type Vec3 = [number, number, number];
export type RigBone = { name: string; parent: number; head: Vec3; tail: Vec3 };
export type RigOutput = { bones: RigBone[]; joints: Uint16Array; weights: Float32Array; height: number; notes: string[] };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** distância do ponto p ao segmento ab */
export function segDist(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a), ap = sub(p, a);
  const t = Math.max(0, Math.min(1, dot(ap, ab) / (dot(ab, ab) || 1e-9)));
  const q = lerp(a, b, t);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };

/** Monta o esqueleto a partir do formato. O personagem olha para +Z, a esquerda dele é +X, pés em y mínimo. */
export function fitSkeleton(positions: Float32Array): { bones: RigBone[]; H: number; notes: string[] } {
  const n = positions.length / 3;
  const notes: string[] = [];
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < n; i++) { const x = positions[i * 3]!, y = positions[i * 3 + 1]!; minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
  const H = maxY - minY || 1;
  const Y = (f: number) => minY + H * f;
  // centro do corpo (x,z) pelo tronco
  const torso: number[][] = [];
  for (let i = 0; i < n; i++) { const y = positions[i * 3 + 1]!; if (y > Y(0.55) && y < Y(0.72)) torso.push([positions[i * 3]!, positions[i * 3 + 2]!]); }
  const cx = median(torso.map((p) => p[0]!));
  // altura dos braços: faixa onde o corpo é mais largo (braços abertos)
  const bins = 60, wide = new Array(bins).fill(0);
  for (let i = 0; i < n; i++) { const y = positions[i * 3 + 1]!, f = (y - minY) / H; if (f < 0.5 || f > 0.92) continue; const k = Math.min(bins - 1, Math.floor(f * bins)); wide[k] = Math.max(wide[k], Math.abs(positions[i * 3]! - cx)); }
  let armK = Math.floor(0.78 * bins); for (let k = 0; k < bins; k++) if (wide[k] > wide[armK]) armK = k;
  const armY = minY + ((armK + 0.5) / bins) * H;
  const reach = wide[armK];
  const tPose = reach > H * 0.3;
  if (!tPose) notes.push("braços não estão abertos: esqueleto com braços pela proporção padrão");
  // profundidade do tronco na altura do peito (para colocar a coluna dentro do corpo, não no cabelo)
  const chestZ = median(torso.filter((p) => Math.abs(p[0]! - cx) < H * 0.06).map((p) => p[1]!));
  // pernas: x médio de cada lado na faixa da canela, perto do centro
  const legL: number[] = [], legR: number[] = [], legZ: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3]! - cx, y = positions[i * 3 + 1]!, z = positions[i * 3 + 2]!;
    if (y < Y(0.08) || y > Y(0.26) || Math.abs(x) > H * 0.12 || Math.abs(z - chestZ) > H * 0.08) continue;
    (x > 0 ? legL : legR).push(x); legZ.push(z);
  }
  const lx = legL.length ? median(legL) : H * 0.055, rx = legR.length ? median(legR) : -H * 0.055;
  // centro da perna em profundidade: frente da canela menos o raio (cabelo/capa atrás não puxam)
  const legCenterZ = (lxx: number) => {
    let front = -Infinity, xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = positions[i * 3]! - cx, y = positions[i * 3 + 1]!, z = positions[i * 3 + 2]!;
      if (y < Y(0.12) || y > Y(0.2) || Math.abs(x - lxx) > H * 0.03) continue;
      if (z > front) front = z;
      xs.push(x);
    }
    if (!xs.length || !isFinite(front)) return chestZ;
    const half = (Math.max(...xs) - Math.min(...xs)) / 2;
    return front - Math.min(half, H * 0.035);
  };
  const lz = (legCenterZ(lx) + legCenterZ(rx)) / 2;
  // virilha: subindo pelo vão entre as pernas (só na profundidade da perna, a saia fica fora)
  let crotchF = 0.5;
  {
    const gapW = Math.max(H * 0.008, Math.min(Math.abs(lx), Math.abs(rx)) * 0.45);
    const occ = new Array(100).fill(false);
    for (let i = 0; i < n; i++) {
      const x = positions[i * 3]! - cx, y = positions[i * 3 + 1]!, z = positions[i * 3 + 2]!;
      if (Math.abs(x) > gapW || Math.abs(z - lz) > H * 0.02) continue;
      const f = (y - minY) / H; if (f < 0.25 || f > 0.7) continue;
      occ[Math.floor(f * 100)] = true;
    }
    for (let k = 26; k < 70; k++) if (occ[k] && occ[k + 1]) { crotchF = k / 100; break; }
    if (crotchF < 0.4 || crotchF > 0.6) { notes.push("virilha não encontrada: quadril pela proporção"); crotchF = 0.5; }
  }
  const hipF = crotchF + 0.035, ankleF = 0.06, kneeF = ankleF + (hipF - ankleF) * 0.535;
  const P = (x: number, f: number, z = lz): Vec3 => [cx + x, Y(f), z];
  const shY = (armY - minY) / H;
  const shX = H * 0.043;
  const handLen = H * 0.072;
  const armTip = tPose ? reach : H * 0.38;
  const wristX = armTip - handLen;
  const elbowX = shX + (wristX - shX) * 0.49;
  const armSide = (s: 1 | -1, pre: string, parentChest: number, list: RigBone[]) => {
    const sh = list.push({ name: pre + "Shoulder", parent: parentChest, head: P(s * H * 0.01, shY - 0.002), tail: P(s * shX, shY) }) - 1;
    const ua = list.push({ name: pre + "UpperArm", parent: sh, head: P(s * shX, shY), tail: P(s * elbowX, shY) }) - 1;
    const la = list.push({ name: pre + "LowerArm", parent: ua, head: P(s * elbowX, shY), tail: P(s * wristX, shY) }) - 1;
    list.push({ name: pre + "Hand", parent: la, head: P(s * wristX, shY), tail: P(s * armTip, shY) });
  };
  const legSide = (x: number, pre: string, list: RigBone[]) => {
    const ul = list.push({ name: pre + "UpperLeg", parent: 0, head: [cx + x, Y(hipF), lz], tail: [cx + x, Y(kneeF), lz] }) - 1;
    const ll = list.push({ name: pre + "LowerLeg", parent: ul, head: [cx + x, Y(kneeF), lz], tail: [cx + x, Y(ankleF), lz] }) - 1;
    const ft = list.push({ name: pre + "Foot", parent: ll, head: [cx + x, Y(ankleF), lz], tail: [cx + x, Y(0.012), lz + H * 0.05] }) - 1;
    list.push({ name: pre + "Toes", parent: ft, head: [cx + x, Y(0.012), lz + H * 0.05], tail: [cx + x, Y(0.006), lz + H * 0.08] });
  };
  const b: RigBone[] = [];
  const spF = hipF + 0.06, chF = spF + (shY - spF) * 0.2, ucF = spF + (shY - spF) * 0.5;
  b.push({ name: "Hips", parent: -1, head: P(0, hipF + 0.052), tail: P(0, spF) });
  b.push({ name: "Spine", parent: 0, head: P(0, spF), tail: P(0, chF) });
  b.push({ name: "Chest", parent: 1, head: P(0, chF), tail: P(0, ucF) });
  b.push({ name: "UpperChest", parent: 2, head: P(0, ucF), tail: P(0, shY - 0.01) });
  b.push({ name: "Neck", parent: 3, head: P(0, shY), tail: P(0, shY + 0.045) });
  b.push({ name: "Head", parent: 4, head: P(0, shY + 0.045), tail: P(0, 1.0) });
  armSide(1, "Left", 3, b);
  armSide(-1, "Right", 3, b);
  legSide(lx, "Left", b);
  legSide(rx, "Right", b);
  return { bones: b, H, notes };
}

/** Para onde o personagem olha: +1 = +Z, −1 = −Z (pela ponta do pé, que fica à frente do tornozelo). */
export function facingOf(positions: Float32Array): 1 | -1 {
  const n = positions.length / 3;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { const y = positions[i * 3 + 1]!; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const H = maxY - minY || 1;
  let sz = 0, sn = 0, lz = 0, ln = 0;
  for (let i = 0; i < n; i++) {
    const y = positions[i * 3 + 1]! - minY, z = positions[i * 3 + 2]!;
    if (y < H * 0.025) { sz += z; sn++; } else if (y > H * 0.1 && y < H * 0.22) { lz += z; ln++; }
  }
  if (!sn || !ln) return 1;
  return sz / sn >= lz / ln ? 1 : -1;
}

/** Pesos de um conjunto de vértices (pode ser só uma peça do modelo) para um esqueleto já encaixado. */
export function skinWeights(positions: Float32Array, bones: RigBone[], H: number): { joints: Uint16Array; weights: Float32Array } {
  const n = positions.length / 3;
  const idx = (name: string) => bones.findIndex((b) => b.name === name);
  const armBones = new Set(["UpperArm", "LowerArm", "Hand"].flatMap((s) => [idx("Left" + s), idx("Right" + s)]));
  const legBones = new Set(["UpperLeg", "LowerLeg", "Foot", "Toes"].flatMap((s) => [idx("Left" + s), idx("Right" + s)]));
  const hips = idx("Hips"), head = idx("Head");
  const armR = H * 0.06, legR = H * 0.075;
  const joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  const d = new Float32Array(bones.length);
  for (let i = 0; i < n; i++) {
    const p: Vec3 = [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    for (let k = 0; k < bones.length; k++) d[k] = segDist(p, bones[k]!.head, bones[k]!.tail);
    // braço/perna só pega o que está "dentro" dele (cabelo e saia não seguem o braço/perna)
    for (const k of armBones) if (d[k]! > armR) d[k] = Infinity;
    for (const k of legBones) if (d[k]! > legR) d[k] = Infinity;
    // cabelo comprido e capa abaixo do pescoço: tronco, não cabeça
    if (p[1] < bones[head]!.head[1] - H * 0.03 && d[head]! < Infinity) d[head] = d[head]! + H * 0.15;
    let best = 0; for (let k = 1; k < bones.length; k++) if (d[k]! < d[best]!) best = k;
    if (!isFinite(d[best]!)) { joints[i * 4] = hips; weights[i * 4] = 1; continue; }
    const dmin = d[best]!;
    const cand: [number, number][] = [];
    for (let k = 0; k < bones.length; k++) if (d[k]! < dmin + H * 0.04) cand.push([k, 1 / Math.pow(d[k]! + H * 0.01, 4)]);
    cand.sort((a, b) => b[1] - a[1]);
    const top = cand.slice(0, 4), sum = top.reduce((s, c) => s + c[1], 0);
    top.forEach(([k, w], j) => { joints[i * 4 + j] = k; weights[i * 4 + j] = w / sum; });
  }
  return { joints, weights };
}

/** Esqueleto + pesos para o modelo inteiro (personagem olhando para +Z, em pose T ou A). */
export function autoRig(positions: Float32Array): RigOutput {
  const { bones, H, notes } = fitSkeleton(positions);
  const { joints, weights } = skinWeights(positions, bones, H);
  return { bones, joints, weights, height: H, notes };
}
