import { describe, it, expect } from "vitest";
import { autoRig, facingOf, skinWeights } from "./autorig";
import { escolherPecas, recolorPixels, hexToHsl } from "./character-parts";

// boneco em pose T feito de pontos: pernas, tronco, braços abertos, cabeça, pés para a frente (+Z)
function boneco(): Float32Array {
  const p: number[] = [];
  const seg = (a: number[], b: number[], n = 40) => { for (let i = 0; i <= n; i++) { const t = i / n; p.push(a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t); } };
  for (const x of [-0.08, 0.08]) { seg([x, 0.05, 0], [x, 0.85, 0]); seg([x, 0, 0], [x, 0, 0.12], 10); }
  for (let x = -0.12; x <= 0.12; x += 0.02) seg([x, 0.85, 0.05], [x, 1.3, 0.05], 30);
  seg([-0.8, 1.3, 0], [0.8, 1.3, 0], 120);
  for (let a = 0; a < 6.3; a += 0.2) seg([Math.cos(a) * 0.1, 1.4, Math.sin(a) * 0.1], [Math.cos(a) * 0.1, 1.62, Math.sin(a) * 0.1], 10);
  return new Float32Array(p);
}

describe("autoRig (V61)", () => {
  it("encaixa o esqueleto humano padrão no lugar certo", () => {
    const r = autoRig(boneco());
    const b = (n: string) => r.bones.find((x) => x.name === n)!;
    expect(r.bones.length).toBe(22);
    expect(b("LeftHand").head[0]).toBeGreaterThan(0.6); // mão esquerda no lado +X
    expect(b("RightHand").head[0]).toBeLessThan(-0.6);
    expect(Math.abs(b("LeftUpperArm").head[1] - 1.3)).toBeLessThan(0.05); // braço na altura dos braços
    expect(b("Head").head[1]).toBeGreaterThan(1.3);
    expect(b("LeftFoot").head[1]).toBeLessThan(0.15);
  });
  it("vértice da mão segue a mão; vértice do pé segue a perna", () => {
    const pos = new Float32Array([0.78, 1.3, 0, 0.08, 0.02, 0.08]);
    const fit = autoRig(boneco());
    const w = skinWeights(pos, fit.bones, fit.height);
    const nome = (v: number) => fit.bones[w.joints[v * 4]!]!.name;
    expect(nome(0)).toMatch(/LeftHand|LeftLowerArm/);
    expect(nome(1)).toMatch(/LeftFoot|LeftToes|LeftLowerLeg/);
  });
  it("sabe para onde o personagem olha pela ponta do pé", () => {
    const p = boneco();
    expect(facingOf(p)).toBe(1);
    const q = p.map((v, i) => (i % 3 === 2 ? -v : i % 3 === 0 ? -v : v));
    expect(facingOf(new Float32Array(q))).toBe(-1);
  });
});

describe("criador por partes (V61)", () => {
  it("escolhe roupa e cabelo pelo que a foto mostra", () => {
    const e = escolherPecas({ genero: "feminino", cabelo: { cor: "#ff00aa", comprimento: "longo", estilo: "rabo" }, olhos: "#00ff00", roupa: { tipo: "armadura", cor: "#ff0000" } });
    expect(e.corpo).toBe("f");
    expect(e.cabelo).toBe("g");
    const m = escolherPecas({ genero: "masculino", cabelo: { cor: "#000000", comprimento: "curto", estilo: "liso" }, olhos: "#000000", roupa: { tipo: "escolar", cor: "#000000" } });
    expect(m.avisos.join(" ")).toMatch(/masculin/);
  });
  it("recolore para o tom pedido (rosa sai rosa, não azul)", () => {
    const px = new Uint8ClampedArray([120, 80, 40, 255, 90, 60, 30, 255, 160, 110, 60, 255]);
    recolorPixels(px, "#ff5aa8");
    const [h] = hexToHsl("#" + [px[0]!, px[1]!, px[2]!].map((v) => v.toString(16).padStart(2, "0")).join(""));
    const [ht] = hexToHsl("#ff5aa8");
    expect(Math.abs(h - ht)).toBeLessThan(0.03);
    expect(px[0]!).toBeGreaterThan(px[2]!); // rosa: mais vermelho que azul
  });
});
